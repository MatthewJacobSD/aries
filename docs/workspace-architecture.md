# Aries Workspace — Architecture & Operating Report

This document describes how the authenticated Aries workspace works, including the
role model, the configurable fee model, and the organisation phases A–D.

---

## 1. Overview

Aries is a static frontend (classic `<script>` tags, no SPA framework) backed by a
FastAPI + PostgreSQL API. The frontend is deployed to Vercel from `master`; the
backend is deployed separately and auto-applies Alembic migrations on startup.

Entry points:

- `dashboard.html` — the working desk (read-only lists across all sections plus CRUD entry buttons)
- `campaigns.html`, `tasks.html`, `clients.html`, `creators.html`, `revenue.html`
- `invoices.html`, `payouts.html` — financial record CRUD
- `campaign-detail.html`, `client-detail.html`, `creator-detail.html`, `device-detail.html`, `job-detail.html`
- `settings.html` — profile, preferences, security, sessions, revenue settings, organisations
- `organisations.html` — dedicated org/branch/member management (Phase D)
- `marketplace.html` — dedicated cross-organisation buy/sell (Phase D)
- `desk.html` — workspace assistant

---

## 2. Authentication & account lifecycle

**Providers**
- Email/password (`POST /api/auth/login`, `POST /api/auth/register`)
- Google (and Facebook) OAuth via `/api/auth/oauth/{provider}`, mapped by verified email.

**Default role**
- The **first** account on an empty instance becomes `admin`.
- Every account created afterwards is `buyer` by default.
- Onboarding runs on first login/creation. Skipping it leaves the account as `buyer`.

**Onboarding** (`onboarding.html`, `POST /api/auth/complete-onboarding`)
- Steps: role, workspace name, channels, team size.
- The role step can pre-select `creator` for users who want to sell immediately.
- Completing onboarding with `role=creator` promotes a buyer to creator. Admins keep admin.

**Become a creator** (Settings → "Become a creator", `POST /api/auth/become-creator`)
- Buyers answer two questions (why they want to sell, what they want to sell).
- Answers are stored in `users.preferences.creator_application`; role becomes `creator`.

**Session**
- HttpOnly cookie holding a JWT; looked up by email on each request (`get_current_user`).
- Database-backed session registry (`auth_records`) for active-session listing/revocation.
- Login redirects to `onboarding.html` when `onboarding_completed` is false; the notification bell offers "Review setup" links to revisit onboarding.

---

## 3. Role model

Roles: `admin`, `creator`, `buyer` (`app/auth/policies.py`).

| Resource | read | create/update/delete |
|---|---|---|
| campaigns | all roles | admin + creator |
| tasks | all roles | admin + creator |
| creators | all roles | admin (writes), creator can update |
| clients | all roles | admin only |
| devices | admin + creator | admin + creator |
| automation | admin + creator | admin only (create/update/delete per policy) |
| payments (invoices/payouts) | all roles | admin + creator |
| integrations | admin + creator | admin only |
| settings | all roles | admin only |
| organisations | all roles | create: all; update: admin+creator; delete: admin |
| orders | all roles | all roles (buyer buys, creator sells) |

`MANAGER_ROLES = [admin, creator]`, `READER_ROLES = [admin, creator, buyer]`.

Role hierarchy in the dashboard UI is `buyer < creator < admin`; elements with
`data-min-role` are hidden for lower roles. Buyers see a read-only workspace with
revenue, campaigns, tasks, invoices, payouts; creators additionally manage campaigns,
tasks, devices, invoices, payouts; admins additionally manage clients, creators,
automation, integrations, users, and workspace settings.

---

## 4. Workspace fee model (revenue)

- Single workspace settings row (`workspace_settings.id = "default"`), admin-editable in Settings → Revenue settings.
- `fee_percent` is nullable; when unset, fees and net are **not calculated** (`null`, `calculated: {fees: false, net: false}`).
- When set: `fees = round(gross * rate / 100, 2)`, `net = round(gross - fees, 2)`.
- Revenue overview is computed from recorded invoices (gross) and payouts (outstanding), now scoped to the user's organisations.
- The revenue page and dashboard revenue pane show Gross / Platform fees / Net after fees plus secondary counts.

---

## 5. Organisations — Phases A–D

### Phase A — Schema & membership
Tables:
- `organisations`: `id`, `name`, `slug`, `parent_id` (self FK → Aries root), `owner_id`, `is_root`, timestamps.
- `organisation_members`: `org_id`, `user_id`, `role` (`owner`/`admin`/`member`), unique per pair.
- `users.default_org_id`: the organisation the user is currently acting as.

A seeded root organisation `aries-root` ("Aries") is the parent of all branches.
New accounts are auto-joined to Aries root (`member`; first admin becomes `owner`).

API (`/api/organisations`): list, create branch, get, patch, members list/add/remove,
invite by email, children list, activate. Only owners/admins can add/remove/rename/invite;
only owners can remove members.

### Phase B — Record scoping
`organisation_id` added to campaigns, tasks, clients, creators, invoices, payouts and
backfilled to `aries-root`. Every list query is filtered to the user's organisation
memberships; every create stamps `default_org_id`; every get/update/delete enforces
membership (403 otherwise). Legacy `NULL` rows remain visible for compatibility.
Revenue aggregates are organisation-scoped too.

### Phase C — Cross-organisation orders
`orders` table: buyer id/org, seller id/org, amount, currency, description, status, timestamps.
- `POST /api/orders` — buyer must belong to their active org; seller must belong to the seller org; cannot buy from yourself.
- `GET /api/orders` — orders where your org is buyer or seller; `?role=buy|sell` filters.
- `GET /api/orders/{id}`, `PATCH /api/orders/{id}/status` — buyer cancels, seller (or seller-org owner/admin) fulfils.
- `POST /api/organisations/{id}/activate` — switch active organisation.

### Phase D — Workspace UI
- **Nav org switcher**: shows the active organisation, lists your orgs, one-click switch.
- **Workspace menu**: links to Organisations and Buy & Sell.
- **`organisations.html`**: create branches, list orgs, switch active org, manage members by ID or email invite, view branches.
- **`marketplace.html`**: place orders (seller org ID, seller user ID, amount, note), list orders by role, cancel/fulfil actions.
- Settings retains a compact Organisations card for quick access.

Conceptually: Aries is the parent org overseeing branches. A branch owner is a
"mini admin" for that agency and can buy from or sell to other agencies like a normal
customer; switching the active org changes which organisation's records you see and
which org your new records belong to.

---

## 6. Frontend component conventions

- **Dropdowns**: themed native `<select>` with a custom gold chevron (base CSS, light-theme variant).
- **Number steppers**: `.inv-amount-control`, `.po-amount-control`, `.stg-amount-control`, `.cd-amount-control`, `.cr-amount-control` with `data-spin` chevron buttons; `appearance: textfield` on number inputs.
- **Tables**: `.table-wrap` + `table.ledger` across workspace pages; bespoke tables only on public marketing pages.
- **Date pickers**: custom calendar (`.inv-date-trigger` / `.inv-date-picker`) in invoices and campaign-detail.
- **Dark theme default**, light opt-in via the guest/nav theme toggle.

---

## 7. Permissions & security notes

- All protected pages use `window.Aries.protectPage()` and `data-protected="true"`.
- API errors surface the real message (including FastAPI 422 validation arrays) in toasts/alerts.
- Organisation checks are enforced server-side; frontend hiding is convenience only.
- First-account admin is assigned by count of users at creation time; after a purge, the next account becomes admin.

---

## 8. Operations

**Purging users** (e.g. before a clean launch):
```sql
DELETE FROM oauth_accounts;
DELETE FROM password_reset_tokens;
UPDATE tasks SET assigned_to = NULL;
DELETE FROM users;
```
Do **not** delete `alembic_version` — that would force migrations to rerun and fail.

A helper script also exists: `backend/purge_users.py --yes` with `DATABASE_URL` set.

**Migrations** are auto-applied on backend startup. Current head: `d2f5a8b1c4e7`
(workspaces settings → organisations → record scoping → orders).

**Verification commands**
- Backend: `cd backend && SECRET_KEY=... DATABASE_URL=sqlite+aiosqlite:///./ci.db python -m pytest -q`
- Frontend: `cd frontend && npm run format:check && npm run typecheck && npm run lint && npm run test:refs && npm run test:bundles && npm run test:static && npm run test:a11y`

---

## 9. Known gaps / possible next work

- No org-level data export or billing per organisation yet.
- Orders track commerce state but no payment processor integration.
- `marketplace.html` currently requires copying IDs; a searchable catalog is a future improvement.
- CSS for the new org/marketplace pages is inline; could be extracted into shared stylesheets.
- `test.html` at the repository root is a scratch file and must never be committed.
