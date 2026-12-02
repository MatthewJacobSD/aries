# Aries

**The operating workspace for creator agencies.**

Aries connects creator management, campaigns, tasks, client workspaces, and revenue in one operational workspace. Built for modern creator agencies that need clear visibility into their operations, financials, and relationships.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Design System](#design-system)
- [Data Models](#data-models)
- [API Endpoints](#api-endpoints)
- [Role-Based Access Control](#role-based-access-control)
- [Frontend Pages](#frontend-pages)
- [Mobile Agent](#mobile-agent)
- [Getting Started](#getting-started)
- [Development](#development)
- [Current Status](#current-status)

---

## Overview

Aries is a full-stack web application for managing creator agencies. It provides:

- **Creator Management** — Profiles, platform connections, revenue shares
- **Campaign Management** — Briefs, deliverables, approvals, completion tracking
- **Task Management** — Assignments, due dates, blockers, ownership
- **Client Workspaces** — Shared visibility, briefs, approvals, communication
- **Revenue Tracking** — Gross intake, fees, splits, payouts, reconciliation
- **Device Management** — Phone farm registration, monitoring, remote control
- **Automation** — Content scheduling, job management, execution logs
- **Integrations** — Fanvue, Telegram, Stripe (placeholders)
- **Role-Based Access** — Admin, Creator, Buyer roles with different permissions

---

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
│  │  • SQLite (development) / PostgreSQL (production)        │  │
│  │  • 10 database tables                                    │  │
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
7. Logout calls POST /api/auth/logout → clears cookie
```

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | HTML5, CSS3, Vanilla JS | Dashboard UI, marketing pages, auth flows |
| **Backend** | Python 3.12, FastAPI | API server, WebSocket hub, business logic |
| **Database** | SQLite (dev) / PostgreSQL (prod) | Persistent data storage |
| **Auth** | JWT (python-jose) + HTTP-only cookies | Stateless authentication, secure sessions |
| **Password Hashing** | bcrypt (passlib) | Secure password storage |
| **Payments** | Stripe (placeholder) | Creator payouts, invoices |
| **Device Control** | ADB (Android), libimobiledevice (iOS) | Phone farm management |
| **Containerization** | Docker, Docker Compose | Local development environment |

---

## Design System

### Themes

Aries supports **dark** and **light** themes. Dark remains the canonical/default style; light is opt-in. Guests can switch themes from the header theme toggle, while signed-in users can also choose in Settings. The choice persists through `js/core/theme.js` plus the user's preference record when signed in. Full token mapping and implementation rules are in [`THEME_SPEC.md`](docs/specs/THEME_SPEC.md).

### Color Palette

| Token | Value | Usage |
|-------|-------|-------|
| `--cream` | `#f4efe6` | Primary text |
| `--ink` | `#0c0b09` | Background |
| `--panel` | `#141311` | Card backgrounds |
| `--panel-soft` | `#181714` | Elevated surfaces |
| `--panel-raised` | `#1c1a17` | Hover states |
| `--line` | `rgba(244, 239, 230, 0.12)` | Borders |
| `--muted` | `rgba(244, 239, 230, 0.62)` | Secondary text |
| `--gold` | `#d6b36a` | Accent, highlights |
| `--gold-soft` | `rgba(214, 179, 106, 0.12)` | Gold backgrounds |
| `--gold-line` | `rgba(214, 179, 106, 0.3)` | Gold borders |
| `--good` | `#7dcea0` | Success states |
| `--warning` | `#d8b878` | Warning states |

### Typography

| Font | Weight | Usage |
|------|--------|-------|
| Cormorant Garamond | 400, 600 | Headings, metric values, logos |
| Inter | 300, 400, 500, 600 | Body text, navigation |
| JetBrains Mono | 400, 500 | Code, data, timestamps |

### Font Scale

| Token | Size | Usage |
|-------|------|-------|
| `--fs-micro` | 0.5rem | Status indicators |
| `--fs-badge` | 0.62rem | Badges, table headers |
| `--fs-nav` | 0.68rem | Navigation links |
| `--fs-body-sm` | 0.72rem | Small body text |
| `--fs-body` | 0.78rem | Default body text |
| `--fs-body-lg` | 0.82rem | Queue items, strong labels |
| `--fs-heading-sm` | 1.3rem | Section headings |
| `--fs-display` | 1.8rem | Metric values |

### Spacing

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | 0.65rem | Tight gaps |
| `--space-sm` | 0.75rem | Component gaps |
| `--space-md` | 1rem | Standard gaps |
| `--space-lg` | 1.5rem | Section spacing |

### Components

| Component | Files | Description |
|-----------|-------|-------------|
| Empty State | `empty-state.css` | Icon, title, description, variants |
| Modal | `components.css` | Overlay, form container |
| Detail Page | `components.css` | Entity detail view layout |
| Dashboard Shell | `dashboard.css` | Sidebar + main + chat layout |
| Auth Forms | `auth.css` | Login, register, onboarding |
| Settings | `settings.css` | Profile, password, session |
| Campaign Detail | `campaign.css` | Campaign-specific styles |
| Creator Detail | `creator.css` | Creator-specific styles |

### Responsive Breakpoints

| Breakpoint | Behavior |
|------------|----------|
| 1180px | Grid adjustments |
| 1080px | Dashboard collapses to single column |
| 800px | Mobile menu toggle, sidebar becomes slide-out drawer |
| 560px | Full mobile layout, reduced padding |

---

## Data Models

### Entity Relationship Diagram

```
┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│    User      │       │   Creator   │       │  Campaign   │
├─────────────┤       ├─────────────┤       ├─────────────┤
│ id           │       │ id          │       │ id          │
│ email        │       │ name        │       │ name        │
│ full_name    │       │ platform    │       │ client_id   │──→ Client
│ hashed_pwd   │       │ handle      │       │ creator_ids │
│ role         │       │ email       │       │ budget      │
│ created_at   │       │ rev_share   │       │ start_date  │
│ updated_at   │       │ status      │       │ end_date    │
└─────────────┘       │ created_at  │       │ status      │
                      │ updated_at  │       │ created_at  │
                      └─────────────┘       │ updated_at  │
                             │              └─────────────┘
                             │                     │
                             │              ┌─────────────┐
                             │              │    Task      │
                             │              ├─────────────┤
                             │              │ id          │
                             │              │ title       │
                             │              │ campaign_id │──→ Campaign
                             │              │ assigned_to │──→ Creator
                             │              │ due_date    │
                             │              │ priority    │
                             │              │ status      │
                             │              └─────────────┘
                             │
                      ┌─────────────┐       ┌─────────────┐
                      │   Device    │       │AutomationJob│
                      ├─────────────┤       ├─────────────┤
                      │ id          │       │ id          │
                      │ name        │       │ name        │
                      │ platform    │       │ creator_id  │──→ Creator
                      │ serial      │       │ device_id   │──→ Device
                      │ creator_id  │──→ Creator│ type     │
                      │ status      │       │ schedule    │
                      └─────────────┘       │ payload     │
                                            │ status      │
                                            └─────────────┘

                      ┌─────────────┐       ┌─────────────┐
                      │   Payout    │       │   Invoice   │
                      ├─────────────┤       ├─────────────┤
                      │ id          │       │ id          │
                      │ creator_id  │──→ Creator│ client_id│──→ Client
                      │ amount      │       │ campaign_id │──→ Campaign
                      │ currency    │       │ amount      │
                      │ description │       │ currency    │
                      │ status      │       │ due_date    │
                      └─────────────┘       │ line_items  │
                                            │ status      │
                                            └─────────────┘

                      ┌─────────────┐
                      │ Integration │
                      ├─────────────┤
                      │ id          │
                      │ creator_id  │──→ Creator
                      │ type        │ (fanvue, telegram)
                      │ status      │
                      │ config      │
                      └─────────────┘
```

### Table Summary

| Table | Records | Key Relationships |
|-------|---------|-------------------|
| users | User accounts | — |
| creators | Creator profiles | — |
| campaigns | Campaign records | → clients, → creators (JSON array) |
| tasks | Task items | → campaigns, → creators |
| clients | Client records | — |
| devices | Phone farm devices | → creators |
| automation_jobs | Automation jobs | → creators, → devices |
| payouts | Payout records | → creators |
| invoices | Invoice records | → clients, → campaigns |
| integrations | Connected services | → creators |

---

## API Endpoints

### Auth (15 endpoints)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | No | Create account (first user = admin) |
| POST | `/api/auth/login` | No | Login, sets HTTP-only cookie |
| POST | `/api/auth/logout` | Yes | Clear session cookie |
| GET | `/api/auth/me` | Yes | Get current user profile |
| PUT | `/api/auth/me` | Yes | Update profile (name, email) |
| DELETE | `/api/auth/me` | Yes | Delete account: remove user + reset tokens + linked OAuth identities, clear task assignments and session cookie; workspace records retained |
| POST | `/api/auth/forgot-password` | No | Request password reset |
| POST | `/api/auth/reset-password` | No | Reset with token |
| POST | `/api/auth/change-password` | Yes | Change password |
| GET | `/api/auth/users` | Admin | List users (search, filter, sort, paginate) |
| PUT | `/api/auth/users/{user_id}/role` | Admin | Assign a role (self-demotion blocked) |
| POST | `/api/auth/complete-onboarding` | Yes | Mark onboarding complete (does not assign a role) |
| GET | `/api/auth/oauth/links` | Yes | List linked providers for the current user |
| GET | `/api/auth/oauth/{provider}` | No | Start Google/Facebook sign-in; add `?link=1` while signed in to link |
| GET | `/api/auth/oauth/{provider}/callback` | No | Provider callback; sets the session cookie and redirects |

### Realtime

| Protocol | Endpoint | Auth | Description |
|----------|----------|------|-------------|
| WebSocket | `/ws` | Yes (session cookie + allowed Origin) | Browser live updates for device status and role-safe change notices |

### Creators (6 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/creators` | Yes | reader+ |
| POST | `/api/creators` | Yes | admin |
| GET | `/api/creators/:id` | Yes | reader+ |
| PUT | `/api/creators/:id` | Yes | manager+ |
| DELETE | `/api/creators/:id` | Yes | admin |
| GET | `/api/creators/:id/stats` | Yes | reader+ |

### Campaigns (5 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/campaigns` | Yes | reader+ |
| POST | `/api/campaigns` | Yes | manager+ |
| GET | `/api/campaigns/:id` | Yes | reader+ |
| PUT | `/api/campaigns/:id` | Yes | manager+ |
| DELETE | `/api/campaigns/:id` | Yes | manager+ |
| GET | `/api/campaigns/:id/files` | Yes | reader+ |

### Files (3 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| POST | `/api/files` | Yes | manager+ (multipart) |
| GET | `/api/files/:id` | Yes | reader+ (download) |
| DELETE | `/api/files/:id` | Yes | manager+ |

### Tasks (3 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/tasks` | Yes | reader+ |
| POST | `/api/tasks` | Yes | manager+ |
| PUT | `/api/tasks/:id` | Yes | manager+ |

### Clients (3 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/clients` | Yes | reader+ |
| POST | `/api/clients` | Yes | admin |
| GET | `/api/clients/:id` | Yes | reader+ |

### Devices (6 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/devices` | Yes | manager+ |
| POST | `/api/devices` | Yes | manager+ |
| GET | `/api/devices/:id` | Yes | manager+ |
| PATCH | `/api/devices/:id/status` | Yes | manager+ |
| DELETE | `/api/devices/:id` | Yes | manager+ |
| GET | `/api/devices/:id/logs` | Yes | manager+ |

### Automation (7 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/automation/jobs` | Yes | manager+ |
| POST | `/api/automation/jobs` | Yes | manager+ |
| GET | `/api/automation/jobs/:id` | Yes | manager+ |
| POST | `/api/automation/jobs/:id/pause` | Yes | manager+ |
| POST | `/api/automation/jobs/:id/resume` | Yes | manager+ |
| DELETE | `/api/automation/jobs/:id` | Yes | manager+ |
| GET | `/api/automation/jobs/:id/logs` | Yes | manager+ |

### Payments (7 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/payments/revenue` | Yes | reader+ |
| GET | `/api/payments/payouts` | Yes | reader+ |
| POST | `/api/payments/payouts` | Yes | admin |
| GET | `/api/payments/payouts/:id` | Yes | reader+ |
| GET | `/api/payments/invoices` | Yes | reader+ |
| POST | `/api/payments/invoices` | Yes | admin |
| POST | `/api/payments/webhook` | No | — (Stripe) |

### Integrations (6 endpoints)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/api/integrations` | Yes | manager+ |
| POST | `/api/integrations/fanvue` | Yes | admin |
| GET | `/api/integrations/fanvue/:id/stats` | Yes | manager+ |
| POST | `/api/integrations/telegram` | Yes | admin |
| POST | `/api/integrations/telegram/:id/send` | Yes | admin |
| DELETE | `/api/integrations/:id` | Yes | admin |

**Total: 51 API endpoints**

---

## Role-Based Access Control

### Roles

| Role | Label | Description |
|------|-------|-------------|
| `admin` | Agency Owner | Full access to all features |
| `creator` | Creator | Own campaigns, tasks, devices, revenue |
| `buyer` | Client/Buyer | Browse creators, view purchased content |

### Permission Matrix

| Resource | admin | creator | buyer |
|----------|-------|---------|-------|
| **Users** | CRUD | Read | Read |
| **Creators** | CRUD | Read | Read |
| **Campaigns** | CRUD | CRUD | Read |
| **Tasks** | CRUD | CRUD | Read |
| **Clients** | CRUD | Read | None |
| **Devices** | CRUD | CRUD | None |
| **Automation** | CRUD | CRUD | None |
| **Payments** | CRUD | Read | Read |
| **Integrations** | CRUD | Read | None |
| **Settings** | Full | Limited | Limited |

### Dashboard Visibility

| Pane | admin | creator | buyer |
|------|-------|---------|-------|
| Overview | Full | Full | Full |
| Revenue | Full | Full | Hidden |
| Creators | Full | Hidden | Hidden |
| Campaigns | Full | Full | Full |
| Tasks | Full | Full | Full |
| Clients | Full | Hidden | Hidden |
| Devices | Full | Full | Hidden |
| Automation | Full | Hidden | Hidden |
| Integrations | Full | Hidden | Hidden |
| Settings | Full | Full | Hidden |

### Registration Logic

- **First user** → `admin` role (agency owner)
- **All subsequent users** → `creator` role
- **Buyer** → assigned manually or via invite

---

## Frontend Pages

### Auth Pages

| Page | Purpose | API |
|------|---------|-----|
| `login.html` | User login | `POST /api/auth/login` |
| `register.html` | Account creation | `POST /api/auth/register` |
| `onboarding.html` | 4-step workspace setup | `POST /api/auth/complete-onboarding` |
| `forgot-password.html` | Request password reset | `POST /api/auth/forgot-password` |
| `reset-password.html` | Reset with token | `POST /api/auth/reset-password` |

### Dashboard

| Page | Purpose | Panes |
|------|---------|-------|
| `dashboard.html` | Main workspace | 10 panes (role-filtered) |

### Public Interface Preview

The home page restores its illustrative interface preview (`#dashboard-preview`):
a static miniature Aries workspace built from the shared showcase panels. It
shows the kinds of records and handoffs the workspace brings together, with no
account data and no interactive demo. Workspace feature pages do not carry their
own demos.

### Detail Pages

| Page | Purpose | API |
|------|---------|-----|
| `creator-detail.html` | Dynamic creator profile | `GET /api/creators/:id` |
| `campaign-detail.html` | Dynamic campaign profile | `GET /api/campaigns/:id` |
| `client-detail.html` | Dynamic client profile | `GET /api/clients/:id` |
| `device-detail.html` | Device status + logs | `GET /api/devices/:id` |
| `job-detail.html` | Automation job + controls | `GET /api/automation/jobs/:id` |

### Payment Pages

| Page | Purpose | API |
|------|---------|-----|
| `invoices.html` | List/create invoices | `GET/POST /api/payments/invoices` |
| `payouts.html` | List/create payouts | `GET/POST /api/payments/payouts` |

### Settings

| Page | Purpose | API |
|------|---------|-----|
| `settings.html` | Profile, password, session | `PUT /api/auth/me`, `POST /api/auth/change-password` |

### Marketing Pages

| Page | Purpose |
|------|---------|
| `index.html` | Landing page with platform overview |
| `about.html` | About page with project vision |
| `creators.html` | Creator management feature page |
| `campaigns.html` | Campaign management feature page |
| `tasks.html` | Task management feature page |
| `clients.html` | Client workspace feature page |
| `revenue.html` | Revenue tracking feature page |
| `integration.html` | Integrations feature page |

---

## Mobile Agent

### Android Agent (Kotlin)

```
mobile-agent/android/
├── app/
│   ├── src/main/
│   │   ├── java/com/aries/agent/
│   │   │   ├── AriesAgentApp.kt     # Application + notification
│   │   │   ├── MainActivity.kt      # Connect/disconnect UI
│   │   │   ├── DeviceService.kt     # Foreground service
│   │   │   ├── WebSocketClient.kt   # Backend communication
│   │   │   ├── ScreenCapture.kt     # Screenshot capture
│   │   │   └── CommandExecutor.kt   # Remote tap/swipe/type
│   │   └── AndroidManifest.xml
│   ├── build.gradle.kts
│   └── proguard-rules.pro
├── build.gradle.kts
└── settings.gradle.kts
```

### iOS Agent (Swift)

```
mobile-agent/ios/
├── AriesAgent/
│   ├── AriesAgentApp.swift          # SwiftUI app entry
│   ├── ContentView.swift            # Connection UI
│   ├── Services/
│   │   ├── DeviceManager.swift      # WebSocket + commands
│   │   ├── ScreenCapture.swift      # Screenshot capture
│   │   └── DeviceAPI.swift          # Backend registration
│   └── Models/
│       └── AgentModels.swift        # Data models
└── Package.swift
```

### Agent Features

| Feature | Android | iOS |
|---------|---------|-----|
| Register device | ADB serial | Device identifier |
| Screen capture | VirtualDisplay | UIGraphicsImageRenderer |
| Remote tap | AccessibilityService | Accessibility API |
| Remote swipe | AccessibilityService | Accessibility API |
| Type text | AccessibilityService | — |
| Status reporting | WebSocket | WebSocket |
| Background service | ForegroundService | Background session |

---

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
8. Logout clears the cookie
```

### Cookie Settings

| Setting | Value | Purpose |
|---------|-------|---------|
| Name | `aries_session` | Cookie identifier |
| HttpOnly | `true` | Not accessible via JavaScript |
| Secure | `true` | Required by `SameSite=None`; use HTTPS (including local HTTPS proxy) |
| SameSite | `none` | Allows the cookie on cross-site provider callbacks |
| Max-Age | 86400 | 24 hours |

OAuth starts also set a short-lived `aries_oauth_state` cookie scoped to
`/api/auth/oauth`. It binds the signed state value to the browser and is cleared
by the callback, so a state value cannot be replayed from another browser.

---

## Getting Started

### Prerequisites

- Python 3.12+
- Node.js 18+ (for frontend tooling)
- Git

### Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/MatthewJacobSD/aries.git
cd aries

# 2. Set up backend
cd backend
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# For local SQLite instead of Postgres, set in backend/.env:
# DATABASE_URL=sqlite+aiosqlite:///./aries.db

# 3. Start backend
uvicorn app.main:app --reload --port 8000

# 4. Open frontend (new terminal)
cd ../frontend
npx serve . -l 3000

# 5. Open browser
# http://localhost:3000
```

### Environment and deployment wiring

The backend reads `backend/.env` through `pydantic-settings`; copy `.env.example`
and run commands from `backend/` so the file is found. Docker Compose passes the
same file to the backend container via `env_file`.

- `DATABASE_URL` must resolve to an **async** driver: `postgresql+asyncpg://…`
  (driver pinned in `requirements.txt`) or `sqlite+aiosqlite:///…` for local
  work. Plain Railway `postgresql://…` and `postgres://…` URLs are normalized
  to `postgresql+asyncpg://…` at runtime and for Alembic. When the backend runs
  inside Compose, Postgres is reachable at host `db`, not `localhost`.
- `APP_URL` is the public frontend origin, including the scheme (for example
  `https://your-frontend.example`). It is tried first for CORS, WebSocket
  origins, and OAuth redirect URLs. `APP_URL_LOCAL_DEV` is the local fallback;
  `APP_URL_DEV` is still accepted for older deployments. Values without a
  scheme are ignored.
- `APP_ENV=auto` infers production from a non-local `APP_URL` and forces
  `DEBUG=false`. Set `APP_ENV=development` for local runs that need debug
  logging, or `APP_ENV=production` to force production behavior explicitly.
- Frontend API/WS endpoints live in `frontend/js/config/config.js`, which loads before
  `js/core/core.js`. Empty `API_URL`/`WS_URL` means the frontend calls `/api` and
  `/ws` through the same origin. That is the setup used by the deployed Vercel
  frontend. Pages served from `localhost` or `127.0.0.1` fall back to
  `http://localhost:8000` and `ws://localhost:8000/ws`. A deployed HTTPS page
  cannot call plaintext localhost (mixed-content blocking), so use the proxy
  or set explicit HTTPS/WSS URLs.
- The backend CSP allows `connect-src 'self'` plus the localhost HTTP/WS URLs
  for development. Same-origin proxy traffic is covered by `'self'`.
- Session cookies use `SameSite=None; Secure`. `COOKIE_SAMESITE=none` always
  forces `COOKIE_SECURE=true`. Keep `/api` and `/ws` on a same-origin proxy
  where possible; any genuinely cross-site origin must still be listed in
  `frontend_origins`. `SameSite=None` removes the browser's CSRF backstop, so
  keep state-changing endpoints JSON-only and consider explicit CSRF tokens
  before adding cookie-authenticated form posts.
- Google OAuth uses `CLIENT_ID`/`CLIENT_SECRET`; Facebook uses `APP_ID`/
  `APP_SECRET`. Callback URLs are derived from `APP_URL`:
  `/api/auth/oauth/google/callback` and `/api/auth/oauth/facebook/callback`.
  On the deployed frontend these are:
  `https://aries-frontend-eight.vercel.app/api/auth/oauth/google/callback` and
  `https://aries-frontend-eight.vercel.app/api/auth/oauth/facebook/callback`.
  Register those exact URLs with each provider. For Meta, add
  `aries-frontend-eight.vercel.app` to **App Domains** and set **Site URL** to
  `https://aries-frontend-eight.vercel.app/`. The Valid OAuth Redirect URI is
  the `/callback` URL above, not the `/api/auth/oauth/facebook` initiation
  endpoint. `FACEBOOK_GRAPH_VERSION` may be left blank to use Facebook's
  default version; set `v27.0` or `27.0` to pin a version (both normalize to
  `/v27.0` URLs).
- `REDIS_URL` and Stripe keys are reserved and not used by current code. SMTP
  is implemented but disabled until its host is configured.

`backend/.env` is gitignored and must never be committed; `.env.example`
contains placeholders only.

### Continuous integration (GitHub Actions)

Two workflows run on every push to `master` and on pull requests:

- `.github/workflows/backend-tests.yml` — installs `backend/requirements.txt` and runs `pytest -q` against SQLite (`SECRET_KEY=ci-test-secret-key`, `DATABASE_URL=sqlite+aiosqlite:///./ci.db`). 205 tests.
- `.github/workflows/frontend-checks.yml` — runs `format:check`, `typecheck`, `lint`, `test:refs`, `test:bundles`, `test:static`, and `test:a11y` against the frontend (`node 20`, `npm ci`).

### Vercel CI (frontend deploys)

Vercel is connected to the `master` branch of this repository via the Vercel
GitHub integration. Every push to `master` triggers an automatic production
deploy of the `frontend/` directory (Root Directory = `frontend`, framework
preset `Other`, build command empty, output directory `.`). Preview deployments
are created for pull requests. The linked project is `osxoal/aries-frontend`
(`frontend/.vercel/project.json` holds the local link and must not be committed).

Vercel CI is distinct from the GitHub Actions workflows above: GitHub Actions
runs the test/check gates, Vercel deploys the static frontend. A push that
fails the GitHub checks can still deploy on Vercel, so keep both green.

### Vercel and Render deployment

The deployed frontend origin is `https://aries-frontend-eight.vercel.app`; the
Render backend origin is `https://aries-kvi4.onrender.com`, backed by Supabase
Postgres and Render Key Value (Redis). Vercel serves only static files, so
`/api/...` would otherwise return 404. The
repo includes identical rewrite config in `vercel.json` (repository root) and
`frontend/vercel.json`. Vercel reads only the file at its configured
**Root Directory**: use `frontend/vercel.json` when Root Directory is
`frontend`, otherwise use the root file. Keep the two files in sync. Both copies
also pin static mode (`framework: null`, `buildCommand: ""`, `outputDirectory:
"."`) so Vercel serves the committed HTML/CSS/JS directly instead of invoking a
build.

Current rewrites:

| Source | Destination |
| --- | --- |
| `/api/:path*` | `https://aries-kvi4.onrender.com/api/:path*` |
| `/api` | `https://aries-kvi4.onrender.com/api` |
| `/ws` | `https://aries-kvi4.onrender.com/ws` |

The backend Dockerfile starts Uvicorn on `${PORT:-8000}`: Render injects
`PORT` for its health checks, while local Docker runs keep port 8000. Render's
disk is ephemeral, so uploaded files under `UPLOAD_DIR` do not survive a
redeploy.

`frontend/404.html` is the real custom 404 document. Vercel serves it with a
404 status for unmatched routes when the Root Directory is `frontend`; no
catch-all rewrite or build command is needed. The local static test server
serves the same document for unknown page paths, while missing assets keep a
plain-text 404 so asset failures are still visible in tests. The copy states
plainly that the page does not exist and that the response is genuine, without
joke or placeholder language.

Deployment checklist:

1. Set Render `APP_URL=https://aries-frontend-eight.vercel.app` (no trailing
   slash). This supplies the frontend origin for CORS/WebSocket checks and
   derives both OAuth callback URLs.
2. Configure Google `CLIENT_ID`/`CLIENT_SECRET` and Facebook `APP_ID`/
   `APP_SECRET` in Render, then register the two callback URLs above with the
   providers.
3. Redeploy Vercel after the rewrite config is merged. The OAuth start URLs
   `https://aries-frontend-eight.vercel.app/api/auth/oauth/google` and
   `.../facebook` must stop returning 404. A provider redirect or an
   `oauth_error=not_configured` redirect means the proxy is working; the latter
   means provider credentials are missing.
4. If a rewritten request returns 502 instead of 404, the Vercel proxy is
   reaching Render but the backend service is unavailable. Check the Render
   deployment and its health endpoint before diagnosing frontend config.
5. Leave `API_URL` and `WS_URL` empty in `frontend/js/config/config.js`. Setting them
   to the Render origin would bypass the proxy and require cross-origin CORS,
   cookie, CSP, and WebSocket-origin changes.

### Live updates (WebSocket)

The dashboard opens `/ws` through `frontend/js/ws.js` after authentication.
The endpoint requires the same session cookie used by the API and a browser
`Origin` header listed in `settings.frontend_origins` (`APP_URL`,
`APP_URL_DEV`, and localhost fallbacks). With a same-origin proxy, no extra
CORS or cookie configuration is needed; for local development `WS_URL` falls
back to `ws://localhost:8000/ws`.

The `/ws` rewrite is included in the Vercel config, but external WebSocket
upgrade support must be verified after redeploy; it is not yet confirmed. If
it fails, set `WS_URL` to `wss://aries-kvi4.onrender.com/ws`
and keep the Vercel origin listed in `settings.frontend_origins`. Live updates
are independent of the HTTP API and OAuth flows.

- Device events (`device.status`) include id, name, platform, serial, status,
  and last seen time, and are broadcast only to admin/creator roles.
- Campaign/task events (`campaigns.changed`, `tasks.changed`) carry no record
  data. Clients refetch through the normal API, which still applies role and
  client scoping.
- The connection manager is in-process. It is not shared across multiple
  backend workers; Redis remains unused. Heartbeat pings are sent every 30s
  and stale sockets are closed after 75s without a pong.
- The dashboard shows a `Live updates …` status indicator and reconnects with
  backoff. Policy rejections (close code 1008) are not retried.
- Agent-side `/ws/device` is not implemented. The "Desk room" chat on the
  dashboard is a local demo, not a real-time messaging channel.

### OAuth sign-in

Google and Facebook sign-in are wired to the credentials in `backend/.env`.
The login/register buttons redirect to `/api/auth/oauth/{provider}` on the
backend. The callback exchanges the code server-side, sets the normal Aries
session cookie, and redirects to the dashboard (or to Settings after an
explicit link).

- Google links to an existing Aries user only when the provider reports
  `email_verified=true`. Otherwise it creates a new user if that email is free.
- Facebook does not expose an email-verified claim in the profile endpoint.
  It creates a new user; to link it to an existing account, sign in first and
  use **Settings → Connected accounts → Link Facebook**.
- OAuth-only users get a random, unusable password. Password login is not
  possible until the user goes through the normal password reset flow.
- The OAuth `state` value is a short-lived JWT signed with `SECRET_KEY`, bound
  to the provider and expiry, and compared with a browser-scoped state cookie.
  Mismatched providers, expired values, and replayed states are rejected.
- Account deletion removes linked OAuth identity records as well as the user,
  reset tokens, and task assignments. Provider-side accounts are not deleted.
- Provider API calls are not mocked in production. Local automated tests mock
  the provider exchange; no live Google/Facebook round trip is performed by
  the test suite.

### First User

1. Open `http://localhost:3000/register.html`
2. Create an account (first user gets `admin` role)
3. Complete onboarding (select your role)
4. Access the dashboard

### Backend API Docs

- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Health Check:** `http://localhost:8000/health`

### Email Notifications (SMTP)

SMTP is optional. When `SMTP_HOST` is unset, no email is sent; in debug mode
the password reset URL is written to the application log instead. Set the
following in `backend/.env` (see `.env.example`):

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASSWORD=your-smtp-password
SMTP_FROM=noreply@your-domain.example
```

`SMTP_PORT` must be between 1 and 65535 and `SMTP_FROM` must be a valid email
address. When both `SMTP_USER` and `SMTP_PASSWORD` are set, Aries uses STARTTLS
and authenticates before sending. Password reset emails are built from a plain
text + HTML template in `app/notifications/templates.py`. Delivery is logged
through the `aries.notifications` logger with recipient and subject only —
credentials and message bodies are never logged. SMTP failures are logged but
do not change the `forgot-password` response, which stays the same whether or
not the address exists.

### File Uploads

Campaign files are stored on the local disk under `UPLOAD_DIR` (default
`backend/uploads`), with `MAX_UPLOAD_SIZE` defaulting to 10 MB. Allowed types
are PDF, DOCX, XLSX, PNG and JPG; the server validates the file contents by
signature (and DOCX/XLSX zip structure), not just the extension. Client-supplied
content types are ignored, filenames are sanitized, and stored files use
generated names so path traversal is not possible. Uploads are rate limited to
10 per minute per IP. Admins and creators can upload/delete; all roles with
campaign access can download.

This is local-disk storage only — there is no virus scanning, CDN, or remote
object storage. Those remain human/infrastructure decisions before production.

---

## Development

### Frontend

```bash
cd frontend
npm install

# Lint (includes mechanical global-IIFE dependency-boundary enforcement)
npm run lint

# Format
npm run format

# TypeScript source check
npm run typecheck

# Build TypeScript to static js/ output
npm run build

# Static E2E / accessibility checks (zero-dependency Node runner)
npm run serve:test
npm run test:static
npm run test:a11y
npm run test:e2e

# Static bundle / code-splitting checks
npm run build:bundles
npm run test:bundles
```

### Backend

```bash
cd backend
source venv/bin/activate

# Run with auto-reload
uvicorn app.main:app --reload --port 8000

# Run tests
python -m pytest

# Check Python syntax
python -m py_compile app/main.py
```

### Database

```bash
# SQLite (default, no setup needed)
# Database file: backend/aries.db

# Access via Python
cd backend
venv/Scripts/python -c "
import sqlite3
conn = sqlite3.connect('aries.db')
cursor = conn.cursor()
cursor.execute(\"SELECT name FROM sqlite_master WHERE type='table'\")
print([r[0] for r in cursor.fetchall()])
conn.close()
"
```

#### Alembic migrations

The backend applies migrations on startup via `app.database.apply_migrations()`.
Legacy databases created by the old `create_all()` path are stamped at the
initial-schema revision and then upgraded to head, so later migrations are not
skipped. Back up your database before upgrading. Current head: `c7f3a1d9e2b4`
(search indexes); earlier revisions are `3f60114d7440` (initial schema) and
`69dc51f303ce` (files table).

```bash
cd backend

# Show current revision
alembic current

# Apply all migrations
alembic upgrade head

# Create a new revision after changing models
alembic revision --autogenerate -m "describe change"

# Roll back the latest revision
alembic downgrade -1

# Check for model/migration drift
alembic check
```

### Search and filtering

List endpoints (tasks, campaigns, creators, devices, automation jobs, payouts,
invoices, clients, integrations, users) accept `search`, common filters
(`status`, `priority`, `assigned_to`, `creator_id`, `client_id`, and inclusive
`created_after` / `created_before` dates where applicable), `sort`, `page`, and
`limit`. Responses use the envelope
`{items, total, page, limit, has_next, has_prev}`; `limit` is capped at 100.

Sort fields are allowlisted per endpoint; a leading `-` means descending
(example: `sort=-created_at`), and unknown values fall back to the endpoint's
default. Search is case-insensitive SQL `LIKE` substring matching, not
full-text search. Integration lists do not expose encrypted `config` values to
search. Database indexes for the searchable fields are applied by migration
`b4e8c1a6f0d2`, and the OAuth identity table is added by `c7f3a1d9e2b4`.

The dashboard and the standalone payouts/invoices pages provide search boxes,
status/priority/sort controls, a debounced (300 ms) loader with a stale-response
guard, "No results found" states, and prev/next pagers.

---

## Current Status

### Completed

- [x] Frontend design system (CSS variables, responsive)
- [x] Marketing pages (landing, features, about)
- [x] Auth pages (login, register, onboarding, forgot/reset password)
- [x] Dashboard panes with role-based visibility (automation pane not yet implemented)
- [x] Illustrative static interface preview on the home page
- [x] Serious custom 404 page served for unknown routes
- [x] Detail pages (creator, campaign, client, device, job)
- [x] Payment pages (invoices, payouts)
- [x] Settings page (profile, password, session, account deletion)
- [x] Backend API (60+ endpoints across 10 modules)
- [x] SQLAlchemy models (15 tables: users, creators, campaigns, tasks, clients, devices, automation_jobs, payouts, invoices, files, integrations, activities, password_reset_tokens, oauth_accounts, integration_events, integration_deliveries)
- [x] JWT authentication with HTTP-only cookies
- [x] RBAC system (admin, creator, buyer) with record-level scoping
- [x] Role-based dashboard navigation
- [x] Android mobile agent (Kotlin)
- [x] iOS mobile agent (Swift)
- [x] Postman collections (API documentation)
- [x] Unified global stylesheet (`css/global.css`) importing grouped stylesheets from `css/base`, `layout`, `auth`, `marketing`, `workspace`, `detail`, and `features`
- [x] Empty state components with icons
- [x] Legal pages (privacy, terms, cookies, accessibility, data deletion)
- [x] Cookie consent banner
- [x] Security headers middleware (CSP, X-Frame-Options, etc.)
- [x] CORS tightening (explicit methods/headers)
- [x] Credential encryption at rest (Fernet)
- [x] Account deletion flow (user + reset tokens removed, assignments cleared, cookie cleared; workspace records retained)
- [x] Password reset with hashed tokens + rate limiting
- [x] Activity log (append-only audit trail)
- [x] Revenue from records (calculated from invoices/payouts)
- [x] Task context (description, blocked_reason, status enum, IsoDate)
- [x] Campaign context (brief, status enum, task aggregation)
- [x] Integration events (event + delivery tracking, retry)
- [x] Device heartbeat (register, heartbeat, presence)
- [x] Record-level scoping (admin/creator/buyer)
- [x] Responsive design (TV, desktop, tablet, mobile, touch, print)
- [x] Mobile hamburger menu on all pages
- [x] Skip-to-content + aria-live (accessibility)
- [x] Demo data labeling on marketing pages
- [x] PRAGMA foreign_keys=ON for SQLite
- [x] Comprehensive backend test suite (191 tests, isolated in-memory SQLite; provider HTTP calls mocked)
- [x] Alembic migrations (initial 14 tables + files table + search indexes + OAuth identities, upgrade/downgrade tested)
- [x] SMTP email notifications (password reset; templates + structured logs)
- [x] Campaign file uploads (local disk, content validation, RBAC, audit metadata)
- [x] Alembic files-table migration (`69dc51f303ce`)
- [x] Search/filter/sort/pagination on list endpoints with a shared whitelisted query helper
- [x] Dashboard and standalone payout/invoice list toolbars with debounced search, filters, sort, and pagers
- [x] Alembic search-index migration (`b4e8c1a6f0d2`)
- [x] Alembic OAuth-account migration (`c7f3a1d9e2b4`)
- [x] Google/Facebook OAuth sign-in with verified-email Google linking and explicit account linking
- [x] OAuth state bound to a short-lived browser cookie and consumed on callback
- [x] Production inference from `APP_URL` with `APP_ENV` override and forced `DEBUG=false`
- [x] `SameSite=None; Secure` session cookies with config guardrails
- [x] Cookie-authenticated WebSocket `/ws` with origin validation and heartbeat
- [x] Dashboard live-update client with reconnect/backoff and connection status
- [x] Real-time device status events and devices pane refresh

### In Progress

- [ ] Phone farm device control (ADB integration)
- [ ] Content automation engine

### Planned

- [ ] Fanvue API integration (credentials stored, no API calls)
- [ ] Telegram bot integration (credentials stored, no API calls)
- [ ] Stripe payment processing (webhook is stub)
- [ ] Analytics dashboard
- [ ] Multi-workspace support
- [ ] Credential key management (KMS, rotation)
- [ ] Third-party accessibility audit
- [ ] Data Processing Agreement (DPA)
- [ ] Incident response process

---


## License

ISC

---

## Author

MatthewJacobSD
