# Aries — Next Phases Plan (Post-Legal/Compliance)

**Date:** 2026-11-28  
**Repository:** https://github.com/MatthewJacobSD/aries  
**Status:** Phases 1-5 of legal/compliance complete. Core product (prompts 02-10) re-implemented. Phase 6 (WebSocket) and post-Phase-6 config/OAuth hardening complete. Next up: Phase 7 (ADB).

---

## Guiding Principles

1. **Verify before building** — Every change must be tested against the running application.
2. **Smallest viable change** — Do not over-engineer. Match the existing architecture.
3. **No new frameworks** — Keep FastAPI + SQLAlchemy + vanilla JS.
4. **Honest labeling** — If a feature is partial, label it. Never fake functionality.
5. **Test as you go** — Every new endpoint gets a test. Every security change gets a test.

---

## Phase 1: Test Suite (Foundation)

**Priority:** Highest  
**Effort:** 8-12 hours  
**Goal:** Establish test coverage for all security-critical and core functionality.
**Status:** Complete — 80 tests passing (`cd backend && python -m pytest -q`).

### 1.1 Test Infrastructure
- [x] Configure pytest-asyncio with proper event loop scope
- [x] Create shared fixtures: test user (admin), test user (creator), test user (buyer)
- [x] Create isolated test database (SQLite in-memory or temp file)
- [x] Add `conftest.py` with proper fixtures (currently unused)
- [x] Add `pytest.ini` or `pyproject.toml` with test configuration

### 1.2 Authentication Tests
- [x] Register first user → gets admin role
- [x] Register second user → gets creator role
- [x] Login with valid credentials → 200 + cookie set
- [x] Login with invalid credentials → 401
- [x] Login rate limiting → 429 after 10 attempts
- [x] Logout → cookie cleared
- [x] GET /me without auth → 401
- [x] GET /me with valid cookie → 200 + user data
- [x] Password change with correct current password → 200
- [x] Password change with wrong current password → 400
- [x] Forgot password → 200 (anti-enumeration)
- [x] Reset password with valid token → 200
- [x] Reset password with expired token → 400
- [x] Reset password with invalid token → 400

### 1.3 RBAC Tests
- [x] Admin can access all endpoints
- [x] Creator can read campaigns, tasks, clients
- [x] Creator can create/update campaigns and tasks
- [x] Creator cannot create clients (admin only)
- [x] Creator cannot create payouts (admin only)
- [x] Buyer can read campaigns, tasks, creators
- [x] Buyer cannot create/update/delete anything
- [x] Buyer cannot access devices, automation, integrations
- [x] Role escalation: PUT /api/auth/me/role → 404 (endpoint removed)
- [x] Onboarding with role=admin → role stays as-is (not escalated)

### 1.4 Security Tests
- [x] CORS headers are present on responses
- [x] Security headers (CSP, X-Frame-Options, etc.) present
- [x] Rate limiting returns 429 with Retry-After header
- [x] Credential encryption: stored value != plaintext
- [x] Credential decryption: round-trips correctly
- [x] Account deletion: user row + reset tokens removed, task assignments cleared, session cookie cleared; workspace records and activity log retained

### 1.5 Core CRUD Tests
- [x] Create campaign with brief → 201
- [x] Get campaign → includes brief, created_by
- [x] Update campaign brief → 200, activity logged
- [x] Create task with description, blocked_reason → 201
- [x] Update task status to blocked with reason → 200
- [x] Task filtering: by assigned_to, campaign_id, status, due_date
- [x] Campaign tasks endpoint returns linked tasks
- [x] Campaign activity endpoint returns activity log
- [x] Revenue endpoint returns calculated values (not zeros)
- [x] Device register → returns token
- [x] Device heartbeat → updates last_seen_at

### 1.6 Integration Tests
- [x] Campaign status change → creates integration event
- [x] Delivery retry endpoint works
- [x] Webhook delivery with mock endpoint (success)
- [x] Webhook delivery with 500 → failed status

**Deliverable:** 50+ tests passing, pytest configured in CI-ready state

---

## Phase 2: Alembic Migrations (Database Hygiene)

**Priority:** High  
**Effort:** 4-6 hours  
**Goal:** Replace `create_all()` with proper migration-based schema management.
**Status:** Complete — revision `3f60114d7440` generated and tested; 83 tests passing.

### 2.1 Alembic Setup
- [x] Initialize Alembic in `backend/` (alembic.ini, env.py already exist)
- [x] Configure env.py for async SQLAlchemy
- [x] Set up migration directory structure
- [x] Add `apply_migrations()` to lifespan (replace `create_tables()`)

### 2.2 Initial Migration
- [x] Generate initial migration from current models
- [x] Include all 14 tables
- [x] Include all foreign keys
- [x] Include all indexes
- [x] Test migration on fresh SQLite database
- [x] Test migration on existing database (upgrade path)

### 2.3 Migration Workflow
- [x] Document migration commands (alembic revision, upgrade, downgrade)
- [x] Add migration check to CI (alembic check)
- [x] Ensure migrations are idempotent

**Deliverable:** `alembic/versions/3f60114d7440_initial_schema.py` created and tested

---

## Phase 3: Email Notifications (Quick Win)

**Priority:** Medium  
**Effort:** 2-3 hours  
**Goal:** Wire SMTP into password reset and add notification framework.
**Status:** Complete — 89 tests passing; SMTP failures are logged and never change the anti-enumeration response.

### 3.1 Password Reset Email
- [x] Update forgot-password endpoint to send email via SMTP when configured
- [x] Add email template (HTML + plain text)
- [x] Fallback to debug logging when SMTP not configured
- [x] Test with mock SMTP server

### 3.2 Notification Framework
- [x] Create `app/notifications/` module
- [x] Add `send_email()` helper using SMTP settings
- [x] Add notification templates (password reset, welcome, etc.)
- [x] Add notification logging (what was sent, when, to whom)

### 3.3 Configuration
- [x] Update .env.example with SMTP settings (already done)
- [x] Add email validation in config
- [x] Document SMTP setup in README

**Deliverable:** `app/notifications/` module and password reset emails sent via SMTP when configured

---

## Phase 4: File Upload (Client Workspace Foundation)

**Priority:** Medium  
**Effort:** 4-6 hours  
**Goal:** Add file upload capability for campaign briefs and deliverables.
**Status:** Complete — 107 tests passing. Local-disk storage only; virus scanning and remote object storage remain infrastructure decisions.

### 4.1 Backend
- [x] Add `python-multipart` (already in requirements)
- [x] Create `app/files/` module (router, service, schemas)
- [x] Add `File` model (id, filename, content_type, size, path, entity_type, entity_id, uploaded_by, created_at)
- [x] Add `POST /api/files` endpoint (multipart upload)
- [x] Add `GET /api/files/{id}` endpoint (download)
- [x] Add `DELETE /api/files/{id}` endpoint
- [x] Add file size limit (e.g., 10MB)
- [x] Add file type validation (allowlist: pdf, docx, xlsx, png, jpg, etc.)
- [x] Store files on local disk (configurable directory)
- [x] Add `GET /api/campaigns/{id}/files` endpoint

### 4.2 Frontend
- [x] Add file upload component (drag-and-drop or file input)
- [x] Show uploaded files on campaign detail page
- [x] Show file size, type, upload date
- [x] Delete file button (admin/creator)

### 4.3 Security
- [x] Validate file type by content, not just extension
- [x] Sanitize filenames
- [x] Prevent path traversal
- [x] Rate limit uploads

**Deliverable:** `app/files/` module, files migration `69dc51f303ce`, and campaign file UI

---

## Phase 5: Search and Filtering

**Priority:** Medium  
**Effort:** 4-6 hours  
**Goal:** Add search and filtering across all entities.  
**Status:** Complete — 127 tests passing; migration head `b4e8c1a6f0d2`.

### 5.1 Backend
- [x] Add `search` query parameter to list endpoints (tasks, campaigns, creators, devices, jobs, payouts, invoices, clients, integrations, users)
- [x] Implement case-insensitive LIKE search on name/title fields (shared whitelisted helper in `app/common/query.py`)
- [x] Add filters: status, priority, date range, assigned_to, creator_id, client_id (where applicable; integration config is excluded because it holds encrypted credentials)
- [x] Add sort options: created_at, updated_at, name, priority, due_date (leading `-` means descending; unknown values fall back to a per-endpoint default)
- [x] Add pagination metadata (total, page, limit, has_next, has_prev)
- [x] Use response envelopes `{items, total, page, limit, has_next, has_prev}` with `limit` capped at 100

### 5.2 Frontend
- [x] Add search bar to dashboard panes (creators, campaigns, tasks, clients, integrations)
- [x] Add filter dropdowns (status, priority, date range)
- [x] Add sort controls
- [x] Debounce search input (300ms) with stale-response guard
- [x] Show "No results found" empty state
- [x] Add toolbars, filters, sort, and pagers to standalone payouts and invoices pages

### 5.3 Performance
- [x] Add database indexes on searchable fields (migration `b4e8c1a6f0d2`)
- [x] Limit search results (max 100 per page)

**Fixes found during browser verification:** the dashboard initial pane load ran before its loaders were initialized (TDZ error), and unassigned tasks inserted `''` into a foreign-key column instead of `NULL` (500 on task create under SQLite FK enforcement). Both are fixed with regression coverage.

**Deliverable:** Users can search, filter, sort, and page through lists across all entities; verified in-browser using the running app. This is case-insensitive SQL `LIKE` substring filtering, not full-text search.

---

## Phase 6: WebSocket Real-Time Updates

**Priority:** Medium-Low  
**Effort:** 6-8 hours  
**Goal:** Implement real-time updates for device status and notifications.
**Status:** Complete — cookie-authenticated `/ws`, in-process connection manager, heartbeat/ping-pong, dashboard client with reconnect/status UI, and device status events. 158 tests passing after the config/OAuth hardening work below.

### 6.1 Backend
- [x] Add WebSocket endpoint (`/ws`) in FastAPI
- [x] Add connection manager (track connected clients, role-filtered broadcast, send locks)
- [x] Add authentication for WebSocket (cookie-based, required allowed Origin)
- [x] Implement event broadcasting (device status payloads; campaign/task invalidation notices)
- [x] Add heartbeat/ping-pong for connection health

### 6.2 Frontend
- [x] Add WebSocket client in JS (`frontend/js/ws.js`)
- [x] Auto-reconnect on disconnect (exponential backoff with jitter; 1008 is not retried)
- [x] Update dashboard panes on real-time events (only panes already loaded)
- [x] Show connection status indicator (`#wsStatus`, `aria-live="polite"`)

### 6.3 Device Integration
- [x] Broadcast device online/offline events (registration, heartbeat transition, deletion)
- [x] Broadcast device status changes
- [x] Update dashboard devices pane in real-time (event triggers a scoped API refetch)

**Deliverable:** Real-time device status updates on dashboard.

**Scope notes:** The manager is in-process only; a multi-worker deployment would need a shared broker (Redis remains unused). Device status payloads go only to manager roles. Campaign/task events are intentionally data-free invalidation notices, so the normal API role scoping still decides what each user sees. The browser-side "Desk room" chat remains a local demo and is not a real-time messaging feature. Agent-side `/ws/device` is not implemented.

---

## Phase 6.1: Deployment Config and OAuth Hardening

**Priority:** High
**Effort:** 6-8 hours
**Goal:** Make deployment configuration explicit and add real Google/Facebook sign-in without weakening the existing session model.
**Status:** Code complete — 158 tests passing; Alembic head `c7f3a1d9e2b4`. Live deployment verification is still pending provider credentials, a healthy Railway service, and a Vercel redeploy.

### 6.1.1 Configuration
- [x] `APP_URL` is the primary public origin; `APP_URL_LOCAL_DEV` and `APP_URL_DEV` are fallbacks
- [x] Production is inferred from a non-local `APP_URL`; `APP_ENV` can override; production forces `DEBUG=false`
- [x] Session cookies use `SameSite=Lax; Secure` (changed from `SameSite=None` on 2026-12-02, with an Origin/Referer CSRF check); the config still forces `COOKIE_SECURE=true` if `SameSite=none` is configured
- [x] Vercel same-origin routing is configured through `vercel.json` / `frontend/vercel.json`; frontend config remains empty for deployed pages. Live verification still requires a redeploy, a healthy Railway service, and provider callback registration.

### 6.1.2 OAuth
- [x] Google uses `CLIENT_ID`/`CLIENT_SECRET`; Facebook uses `APP_ID`/`APP_SECRET`
- [x] Callback URLs derive from `APP_URL`: `/api/auth/oauth/google/callback` and `/api/auth/oauth/facebook/callback`
- [x] Signed short-lived state is bound to a browser cookie and consumed on callback
- [x] Google links only when `email_verified=true`; Facebook uses explicit linking from Settings
- [x] OAuth-only users get a random unusable password until the normal reset flow is used
- [x] Account deletion removes linked OAuth identity records
- [x] Legal pages and README disclose Google/Facebook as identity processors and the deletion scope

**Deliverable:** Working social sign-in/link UI and hardened env wiring. Exact production callback URIs still need to be registered in the Google/Facebook dashboards; no live provider round trip was performed by this workspace.

---

## Phase 7: Device Control (ADB)

**Priority:** Medium-Low  
**Effort:** 8-12 hours  
**Goal:** Implement basic Android device control via ADB.

### 7.1 Backend
- [ ] Add `adbutils` integration (already in requirements)
- [ ] Implement device discovery (list connected ADB devices)
- [ ] Implement screenshot capture
- [ ] Implement command execution (tap, swipe, type, launch app)
- [ ] Add command attribution (user, device, timestamp, job, result)
- [ ] Add command logging (audit trail)

### 7.2 Frontend
- [ ] Device detail page: show screenshot, status, last seen
- [ ] Remote control panel: tap, swipe, type, launch app
- [ ] Command history log
- [ ] Device health indicators

### 7.3 Security
- [ ] Device commands require admin role
- [ ] Commands are logged with full attribution
- [ ] Rate limit device commands
- [ ] Validate command parameters

**Deliverable:** Admin can control one Android device remotely

---

## Phase 8: Content Automation Engine

**Priority:** Low  
**Effort:** 8-12 hours  
**Goal:** Implement job scheduling and execution.

### 8.1 Backend
- [ ] Add job scheduler (APScheduler or similar)
- [ ] Implement job state machine (PENDING → RUNNING → COMPLETED/FAILED/CANCELLED)
- [ ] Add job execution (run job handler based on type)
- [ ] Add job retry logic (configurable max retries)
- [ ] Add job timeout handling
- [ ] Persist job state across restarts

### 8.2 Frontend
- [ ] Automation page: list jobs with status
- [ ] Create job form (name, type, schedule, payload)
- [ ] Pause/resume/cancel buttons
- [ ] Job detail page: show logs, status, result

### 8.3 Safety
- [ ] No anti-detect or evasion features
- [ ] Use official APIs only
- [ ] Rate limiting on job execution
- [ ] Audit log for all job actions

**Deliverable:** Scheduled jobs can be created and executed

---

## Phase 9: Stripe Payment Processing

**Priority:** Low  
**Effort:** 6-8 hours  
**Goal:** Implement real Stripe payment processing.

### 9.1 Backend
- [ ] Add Stripe SDK (already in requirements)
- [ ] Implement webhook signature verification
- [ ] Handle `checkout.session.completed` event
- [ ] Handle `invoice.paid` event
- [ ] Handle `payment_intent.succeeded` event
- [ ] Update invoice status on payment
- [ ] Create payout records on payment

### 9.2 Frontend
- [ ] Stripe Checkout integration
- [ ] Payment status display
- [ ] Invoice payment link

### 9.3 Security
- [ ] Verify webhook signatures (STRIPE_WEBHOOK_SECRET)
- [ ] Idempotent event processing
- [ ] Rate limit webhook endpoint

**Deliverable:** Real payments processed via Stripe

---

## Phase 10: Fanvue & Telegram Integrations

**Priority:** Low  
**Effort:** 6-8 hours  
**Goal:** Implement real API calls for Fanvue and Telegram.

### 10.1 Fanvue
- [ ] Implement Fanvue API client (using stored API key)
- [ ] Fetch subscriber count
- [ ] Fetch revenue data
- [ ] Sync on schedule
- [ ] Handle API errors and rate limits

### 10.2 Telegram
- [ ] Implement Telegram Bot API client (using stored bot token)
- [ ] Send messages to configured chat
- [ ] Handle API errors
- [ ] Rate limit messages

### 10.3 Security
- [ ] Decrypt credentials only when needed
- [ ] Never log credentials
- [ ] Rate limit external API calls
- [ ] Handle credential rotation

**Deliverable:** Real Fanvue stats and Telegram messages

---

## Implementation Order

```
Phase 1 (Tests) ─────────────────────────────────────┐
  ↓                                                   │
Phase 2 (Alembic) ────────────────────────────────────┤
  ↓                                                   │
Phase 3 (Email) ──→ Phase 4 (File Upload) ──→ Phase 5 (Search)
  ↓
Phase 6 (WebSocket) ──→ Phase 6.1 (Config/OAuth) ──→ Phase 7 (ADB) ──→ Phase 8 (Automation)
  ↓
Phase 9 (Stripe) ──→ Phase 10 (Fanvue/Telegram)
```

## Total Estimated Effort: 52-74 hours

## What Can Be Done Via Code (Summary)

| Category | Items | Code-Friendly? |
|---|---|---|
| Tests | 50+ tests | ✅ Yes |
| Alembic | Initial migration | ✅ Yes |
| Email | SMTP wiring | ✅ Yes |
| File upload | Upload endpoint + UI | ✅ Yes |
| Search/filter | Full-text search | ✅ Yes |
| WebSocket | Real-time updates | ✅ Yes |
| ADB | Device control | ✅ Yes (needs device) |
| Automation | Job scheduler | ✅ Yes |
| Stripe | Payment processing | ✅ Yes (needs account) |
| Fanvue/Telegram | API calls | ✅ Yes (needs credentials) |
| Credential KMS | Key rotation | ⚠️ Needs infrastructure |
| Accessibility audit | Professional review | ❌ Human |
| DPA | Legal document | ❌ Legal |
| Incident response | Organizational | ❌ Human |
| Sub-processor register | Ongoing maintenance | ❌ Human |

---

## Notes

1. **No framework migration** — keep vanilla JS
2. **No new dependencies** unless absolutely necessary
3. **Progressive enhancement** — pages work without JS
4. **Empty states** — every list has a "no data" message
5. **Error handling** — every API call has error handling
6. **Loading states** — show loading indicators during fetch
7. **Honest labeling** — if a feature is partial, label it

---

*End of plan.*