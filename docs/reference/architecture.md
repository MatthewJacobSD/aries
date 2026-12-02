# Architecture

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        BROWSER / CLIENT                         │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                    Frontend (HTML/CSS/JS)                 │  │
│  │  • Marketing pages (index, about, feature pages)         │  │
│  │  • Dashboard (10 panes, role-based visibility)           │  │
│  │  • Auth pages (login, register, onboarding)              │  │
│  │  • Detail pages (creator, campaign, client, device, job)  │  │
│  │  • Payment pages (invoices, payouts)                     │  │
│  │  • Settings (profile, password, session)                 │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ HTTP-only cookie (aries_session)
                              │ credentials: "include"
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Backend (Python FastAPI)                      │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                     API Layer                             │  │
│  │  • Auth (8 endpoints) — login, register, logout, me      │  │
│  │  • Creators (6) — CRUD + stats                           │  │
│  │  • Campaigns (5) — CRUD with creator linking             │  │
│  │  • Tasks (3) — list, create, update                      │  │
│  │  • Clients (3) — list, create, get                       │  │
│  │  • Devices (6) — CRUD + status + logs                    │  │
│  │  • Automation (7) — CRUD + pause/resume/cancel + logs    │  │
│  │  • Payments (7) — revenue, payouts, invoices, webhook    │  │
│  │  • Integrations (6) — Fanvue, Telegram, disconnect       │  │
│  └───────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                   Service Layer                           │  │
│  │  • JWT authentication (python-jose)                      │  │
│  │  • Password hashing (bcrypt)                             │  │
│  │  • RBAC policies (admin, creator, buyer)                 │  │
│  │  • HTTP-only cookie session management                   │  │
│  └───────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                   Data Layer                              │  │
│  │  • SQLAlchemy ORM (async)                                │  │
│  │  • Supabase PostgreSQL (production) / SQLite (tests, dev)│  │
│  │  • 21 database tables                                    │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ WebSocket / REST
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Mobile Agent                                 │
│  ┌──────────────────┐    ┌──────────────────┐                  │
│  │   Android Agent   │    │   iOS Agent       │                  │
│  │   (Kotlin)        │    │   (Swift)         │                  │
│  │   • Screen capture│    │   • Screen capture│                  │
│  │   • Remote control│    │   • Remote control│                  │
│  │   • Device status │    │   • Device status │                  │
│  └──────────────────┘    └──────────────────┘                  │
└─────────────────────────────────────────────────────────────────┘
```

### Request Flow

```
1. User opens dashboard.html
2. browser.js calls GET /api/auth/me with credentials: "include"
3. Backend reads aries_session cookie → decodes JWT → returns user
4. If 401 → redirect to login.html
5. If 200 → load dashboard with role-based pane visibility
6. API calls use credentials: "include" for all requests
7. Logout calls POST /api/auth/logout → revokes the session server-side and clears the cookie
```

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | HTML5, CSS3, Vanilla JS | Dashboard UI, marketing pages, auth flows |
| **Backend** | Python 3.12, FastAPI | API server, WebSocket hub, business logic |
| **Database** | Supabase PostgreSQL (production, session pooler port 5432); SQLite for tests and optional local dev | Persistent data storage, including sign-in tokens, sessions and revocations (`auth_records`) |
| **Rate limits** | In memory, per process (Redis is not used) | Auth and upload rate limits; reset on restart |
| **Auth** | JWT (python-jose) + HTTP-only cookies | Stateless authentication, secure sessions |
| **Password Hashing** | bcrypt (passlib) | Secure password storage |
| **Payments** | Stripe (placeholder) | Creator payouts, invoices |
| **Device Control** | ADB (Android), libimobiledevice (iOS) | Phone farm management |
| **Containerization** | Docker, Docker Compose | Local development and the Render image |
| **Hosting** | Vercel (frontend), Render (backend, Frankfurt) | Production |

## Session Management

### HTTP-Only Cookie Flow

```
1. User submits login form
2. Frontend sends POST /api/auth/login with credentials: "include"
3. Backend validates credentials, creates JWT
4. Backend sets HTTP-only cookie: aries_session=<jwt>
5. Browser stores cookie (not accessible via JavaScript)
6. All subsequent requests include cookie automatically
7. Backend reads cookie, decodes JWT, returns user data
8. Logout revokes the session server-side and clears the cookie
```

### Cookie Settings

| Setting | Value | Purpose |
|---------|-------|---------|
| Name | `aries_session` | Cookie identifier |
| HttpOnly | `true` | Not accessible via JavaScript |
| Secure | `true` | Default; HTTPS only (use a local HTTPS proxy in development). Forced on if `SameSite=None` is ever configured |
| SameSite | `lax` | Sent on same-site requests and top-level navigations (so OAuth callbacks work), not on cross-site POSTs |
| Max-Age | 86400 | The cookie is stored up to 24 hours, but the token inside it expires after 60 minutes (`ACCESS_TOKEN_EXPIRE_MINUTES`), so the sign-in is valid for 60 minutes |

CSRF: besides `SameSite=Lax`, `CSRFOriginMiddleware` rejects `POST`/`PUT`/`PATCH`/`DELETE`
requests under `/api/` whose `Origin` (or, without it, `Referer`) is not an allowed
frontend origin (403 `csrf_origin`). Requests with neither header (non-browser
clients) pass.

OAuth starts also set a short-lived `aries_oauth_state` cookie scoped to
`/api/auth/oauth`. It binds the signed state value to the browser and is cleared
by the callback, so a state value cannot be replayed from another browser.
