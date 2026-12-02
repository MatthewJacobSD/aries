# API endpoints

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## API Endpoints

### Auth

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | No | Create account (first user = admin) |
| POST | `/api/auth/login` | No | Login, sets HTTP-only cookie |
| POST | `/api/auth/logout` | Yes | Revoke the current session server-side (record removed, token denied) and clear the session cookie |
| GET | `/api/auth/me` | Yes | Get current user profile |
| PUT | `/api/auth/me` | Yes | Update profile (name, email) |
| POST | `/api/auth/account/delete/request` | Yes | **Delete account (used by Settings).** Body `{password, confirmation: "DELETE"}`; rate-limited. Soft delete, see below. Returns `{message}` |
| DELETE | `/api/auth/me` | Yes | **Delete account (API route).** No password or confirmation step and no rate limit; otherwise identical to the POST route. Returns 204 |
| POST | `/api/auth/account/recover/request` | No | Email a new recovery link if the account is inside its 30-day window (always answers the same way) |
| POST | `/api/auth/account/recover/confirm` | No | Body `{token}`; restore a soft-deleted account inside the window, else 400 |
| POST | `/api/auth/forgot-password` | No | Request password reset |
| POST | `/api/auth/reset-password` | No | Reset with token |
| POST | `/api/auth/change-password` | Yes | Change password; ends every session and clears the cookie |
| POST | `/api/auth/email-change/request` | Yes | Body `{new_email, current_password}`; emails a one-time confirm link (24 h) to the new address |
| POST | `/api/auth/email-change/confirm` | No | Body `{token}`; applies the change once, ends every session; 400 if used, expired or cancelled |
| POST | `/api/auth/email-change/cancel` | Yes | Invalidates any pending email-change link |
| GET | `/api/auth/sessions` | Yes | Active sign-ins `{sessions: [{jti, label, user_agent, ip, created_at, current}], current_jti}` |
| DELETE | `/api/auth/sessions/{jti}` | Yes | End one of your other sessions; 400 for the current one, **404 if it isn't one of yours** (was always 200 before 2026-12-02) |
| POST | `/api/auth/sessions/revoke-others` | Yes | End every session except the current one; returns `{revoked}` |
| GET | `/api/auth/users` | Admin | List users (search, filter, sort, paginate) |
| PUT | `/api/auth/users/{user_id}/role` | Admin | Assign a role (self-demotion blocked) |
| POST | `/api/auth/complete-onboarding` | Yes | Mark onboarding complete; choosing `creator` promotes a non-admin user to the creator role |
| GET | `/api/auth/oauth/links` | Yes | List linked providers for the current user |
| GET | `/api/auth/oauth/{provider}` | No | Start Google/Facebook sign-in; add `?link=1` while signed in to link |
| GET | `/api/auth/oauth/{provider}/callback` | No | Provider callback; sets the session cookie and redirects |

**Account deletion.** Both delete routes do the same soft delete: the account is deactivated at once (cannot sign in, every session denied, hidden from `GET /api/auth/users`, org member lists and invites), reset tokens, linked OAuth identities and task assignments are removed, `deletion_scheduled_at` is set 30 days ahead, and a recovery link is emailed (subject to the user's notification settings). The user row, org memberships and org ownership stay until the purge job (`app/auth/purge.py`, at startup and every 6 hours) erases them once the window has passed. Workspace records keep the erased user's ID as a plain value.

**Sign-in security state.** One-time links (email change, account recovery), the active-session list and revoked sessions are stored in the `auth_records` table (raw tokens never stored, only their SHA-256 hash); Redis is not used. A revoked session stays denied until its token would have expired anyway. Password reset tokens use `password_reset_tokens` and are single use.

**Cross-site protection.** `POST`, `PUT`, `PATCH` and `DELETE` under `/api/` return 403 `{code: "csrf_origin"}` when the `Origin` (or, without it, the `Referer`) is not an allowed frontend origin. Requests with neither header (non-browser clients) are accepted. The session cookie is `SameSite=Lax`.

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
