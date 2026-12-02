# Feature status

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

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
- [x] SQLAlchemy models (21 tables: auth_records, users, creators, campaigns, tasks, clients, devices, automation_jobs, payouts, invoices, files, integrations, activities, password_reset_tokens, oauth_accounts, integration_events, integration_deliveries, organisations, organisation_members, orders, workspace_settings)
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
- [x] Account deletion flow (deactivated at once with reset tokens, OAuth links and assignments removed and every session ended; user record erased by the purge job after the 30-day recovery window; workspace records retained)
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
- [x] Comprehensive backend test suite (245 tests, isolated SQLite; provider HTTP calls mocked)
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
- [x] `SameSite=Lax; Secure` session cookies plus an Origin/Referer CSRF check on state-changing `/api/` requests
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
