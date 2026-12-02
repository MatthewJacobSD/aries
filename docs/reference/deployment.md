# Deployment and environment

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Environment and deployment wiring

The backend reads `backend/.env` through `pydantic-settings`; copy `.env.example`
and run commands from `backend/` so the file is found. Docker Compose passes the
same file to the backend container via `env_file`.

- `DATABASE_URL` must resolve to an **async** driver: `postgresql+asyncpg://…`
  (driver pinned in `requirements.txt`) or `sqlite+aiosqlite:///…` for local
  work. Plain `postgresql://…` and `postgres://…` URLs are normalized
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
- Session cookies use `SameSite=Lax; Secure` (the default; leave
  `COOKIE_SAMESITE` unset on Render, since an explicit `none` overrides it).
  `/api` and `/ws` must stay on the same-origin Vercel proxy. State-changing
  `/api/` requests are also checked by `CSRFOriginMiddleware`: a foreign
  `Origin` or `Referer` gets 403 `csrf_origin`. Allowed origins are `APP_URL`
  (plus `APP_URL_LOCAL_DEV`/`APP_URL_DEV` if set); the localhost fallbacks are
  added only outside production. Vercel preview deployments have other
  origins, so their state-changing API calls are rejected unless added.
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
- Stripe keys are reserved and not used by current code. SMTP is implemented
  but disabled until its host is configured. `REDIS_URL` is no longer read
  (see **Redis** below); leaving it set does nothing.

`backend/.env` is gitignored and must never be committed; `.env.example`
contains placeholders only.

### Database: Supabase Postgres in production

Production data lives in Supabase Postgres. Connect through the **session
pooler (port 5432)**; the transaction pooler (6543) breaks asyncpg's prepared
statements. Tests and CI use SQLite, so every migration must run on both:
portable SQL (`TRUE`/`FALSE`, not `1`/`0`), a working `downgrade()`, and a
look at the Postgres SQL before shipping:

```bash
cd backend
DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/x SECRET_KEY=x   python -m alembic upgrade <current_head>:head --sql
```

(Offline mode: no database connection is made.) Migrations run automatically on
startup, so a failing one keeps the Render service down. Every table in
`public` has row-level security enabled with no policies, which keeps it closed
to Supabase's auto-generated REST API; the backend connects as the table owner
and is not affected. New tables must do the same (see the `auth_records`
migration).

### Redis: not used

Redis is off by decision (2026-12-02): the backend has no Redis client and
nothing to connect to, retry or time out on. What used to live in Redis:

| What | Where now | Limits |
|---|---|---|
| One-time links (email change, account recovery) | `auth_records` (hashed) | Survive restarts and Render sleep. |
| Active-session list, revoked sessions | `auth_records` | Survive restarts. One indexed lookup per authenticated request. |
| Password reset tokens | `password_reset_tokens` | Unchanged. |
| Rate limits | In memory (`app/auth/rate_limit.py`) | Reset on every restart or wake from sleep, and are per instance. Fine for the single Render instance; with more instances each counts separately, so move them to a shared store before scaling out. |

Expired `auth_records` rows are ignored by every lookup and deleted by the
purge loop (startup, then every 6 hours).

### Transport security

Checked live on 2026-12-02 (`curl`, `openssl s_client`):

| Requirement | Status |
|---|---|
| HTTPS for all API and WebSocket traffic | The frontend calls same-origin `/api` and `/ws` (Vercel rewrites to Render over HTTPS); the WebSocket uses `wss://` whenever the page is HTTPS. Plain `http://`/`ws://` appears only in the localhost development fallback; `tests/e2e-static.js` fails on any other. |
| TLS 1.2+ | Vercel and Render terminate TLS. Both accept TLS 1.2 and 1.3 and refuse TLS 1.0/1.1 (protocol-version alert). No code involved. |
| HTTP → HTTPS redirect | Vercel answers `308`, Render `301`, to the `https://` URL. |
| Secure cookies | Session and OAuth-state cookies are `HttpOnly`, `SameSite=Lax` and `Secure`. In production `Secure` is forced on whatever `COOKIE_SECURE` says (`config.py`); clearing a cookie sends the same attributes. |
| HSTS | The backend sends `max-age=31536000; includeSubDomains` on every response (`main.py`). Vercel pages send `max-age=63072000; includeSubDomains` from `vercel.json`, which replaces Vercel's default header (that one adds `preload`). **No `preload`** until Aries has its own domain. |
| TCP | Nothing to configure: it sits beneath HTTP and WebSockets. |

Tests: `backend/app/test/test_transport_security.py` (HSTS, cookie attributes,
production `Secure`), and `frontend/tests/e2e-static.js` (page HSTS, no
plaintext URLs).

### Continuous integration (GitHub Actions)

Two workflows run on every push to `master` and on pull requests:

- `.github/workflows/backend-tests.yml` — installs `backend/requirements.txt` and runs `pytest -q` against SQLite (`SECRET_KEY=ci-test-secret-key`, `DATABASE_URL=sqlite+aiosqlite:///./ci.db`). 253 tests.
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
Postgres (Redis is not used). Vercel serves only static files, so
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
