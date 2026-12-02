# Agent handoff log

Shared notes between Claude Code and OpenCode. Newest entry first. Read before starting work; add an entry when you finish or stop.

Entry format:

```
## YYYY-MM-DD — <agent> — <short title>
- Done:
- In progress / unfinished:
- Notes for the next agent:
```

---

## 2026-12-02 — Claude Code — Section 1–2 work pushed and deployed
- Pushed `7a2feb0..22fa427`. Render deploy `dep-dc83le6c6qcc73e45nh0` (manual) is live. Migration `d2f5a8b1c4e7 -> f3b6c9d2e8a1` ran on startup; `auth_records` exists in Supabase with RLS on; the purge sweep ran; `/health` ok; a cross-site POST gets 403. Vercel serves HSTS without `preload`, the register consent line and the focusable privacy tables.
- **Correction:** Render has `COOKIE_SAMESITE=none`, not lax. The live clearing cookie now reads `HttpOnly; Secure; SameSite=none`. The earlier "SameSite=lax" check was misleading: `clear_session_cookie` didn't pass `samesite`, so Starlette's default `lax` showed. The sign-in cookie has therefore been `SameSite=None` in production. The Origin/Referer CSRF check still blocks cross-site writes, but setting `COOKIE_SAMESITE=lax` on Render (or deleting the var, since the default is lax) restores defence in depth. **Env change pending MatthewJacob's OK.**
- Redis cleanup requested by MatthewJacob: the Render MCP can't delete a Key Value instance or remove a single env var, so he does it in the dashboard. Delete Key Value `aries-redis`, and delete `REDIS_URL` from the `aries` service environment (the code ignores it).

## 2026-12-02 — Claude Code — CTO brief 2026-12-02, section 2 (tests and infrastructure) done
- Done (local commits, **not pushed, not deployed**):
  - `3e63a24` 2.1: Playwright is a frontend dev dependency. `tests/browser-checks.js` used to fetch three pages over HTTP and never opened a browser. It now drives Chromium over every page at 375, 768, 1280 and 1920 in dark and light: no uncaught errors, theme applied, no horizontal overflow, the register consent line, and keyboard access to the privacy tables. API calls are stubbed as 401 and off-site requests blocked; 826 checks, about 2.5 minutes. CI installs Chromium and sets `BROWSER_CHECKS_REQUIRED=1`. Locally, run `npx playwright install chromium` once.
  - `64c46fe` 2.2 + 2.3: **Redis removed; sign-in security state moved to Postgres** (MatthewJacob chose this over Render Key Value or memory-only). The brief's premise was off: an unused Render Key Value `aries-redis` exists in Frankfurt. The real bug was that without Redis, email-change and recovery links, the sessions list, and logout/revoke/password-change revocation all silently did nothing. New `auth_records` table, migration `f3b6c9d2e8a1`: additive, reversible, RLS on for Postgres like every other table; offline `--sql` checked. Rate limits are in memory. `DELETE /sessions/{jti}` now returns 404 for a session that isn't yours (API change, documented). `email-change/cancel` now actually invalidates the link. Recovery-window checks are timezone-safe. Docs (Supabase as production, the Redis decision and its limits) and Postman session requests are updated.
  - `42f9cfb`: on a 404, the settings page says "Already signed out" and refreshes the list.
  - `0032fef` 2.4: production forces `Secure` cookies; clearing cookies keeps their attributes; Vercel HSTS overridden to drop `preload`. Tests cover the cookies, HSTS and the absence of plaintext URLs. Live checks are in deployment.md: Vercel 308 and Render 301 to HTTPS, TLS 1.0/1.1 refused, 1.2/1.3 accepted.
- Gate: backend 253 passed; frontend test:all (3914 static + 826 browser), a11y 4194, lint and format clean.
- **Needs MatthewJacob before deploy:** pushing deploys Vercel, and the Render deploy (manual) runs migration `f3b6c9d2e8a1` against Supabase on startup. Optional: delete the unused `aries-redis` Key Value and the `REDIS_URL` env var on Render (now ignored).
- After deploy, verify: the clearing `Set-Cookie` on logout has `Secure; HttpOnly`, the Vercel page HSTS has no `preload`, `/health` is ok, and the Render logs show the migration applied.
- Next: section 3 (CRUD flows, ID pickers).

## 2026-12-02 — Claude Code — CTO brief 2026-12-02, section 1 (carry-over) done
- Done (local commits, **not pushed**):
  - `ba77c8a` 1.1: `.gitattributes` (`* text=auto eol=lf`, binary assets marked). The index was already all LF, so `--renormalize` changed nothing. Working copies were re-checked out as LF; `npm run build` now leaves no diff, and `check-bundles` passes on Windows without the LF-export workaround.
  - `1495c67` 1.2: the four `privacy.html` `.legal-table-wrap` elements get `tabindex="0" role="region"` and `aria-labelledby` pointing at their section `<h2>` (better than a duplicated `aria-label`), plus a gold `:focus-visible` outline.
  - `c07962e` 1.3: `register.html` consent line under Create account, linking `terms.html` and `privacy.html`, "18 or over" (matches TERMS.md).
- Checks: `npm run test:all` 3911/3911, `test:a11y` 4191/4191, lint clean. New static checks in `tests/e2e-static.js` (`checkLegalContracts`).
- Browser check: Playwright was installed in the session scratchpad (not in the project), so `browser-checks.js` still skips; installing it in the project is item 2.1. The register and privacy pages were checked at 375, 768, 1280 and 1920 in dark and light. The consent line is visible below the button with no horizontal scroll. Each table is reachable with Tab, shows a focus ring and scrolls with the arrow keys; it only overflows at 375.
- Next: section 2.

### MatthewJacob's decisions on brief §8 (2026-12-02); these override the brief's proposals
1. **Roles:** `admin` is its own role, standing outside the CEO→member hierarchy; it is **not a tag**. The `creator` and `buyer` roles are removed; buy/sell tags replace them. Tags are therefore `owner`, `buy`, `sell`. Migration plan: `admin` → role `admin`; `creator` → `member` + `sell`; `buyer` → `member` + `buy`. Confirm the tag carry-over with him before running against Supabase.
2. **Admin vs CEO/Co-CEO:** admin has full control, including code-level, system and security settings, and destructive ecosystem-wide actions (it could erase the site). CEO and Co-CEO manage the Aries website through the browser (content, organisations, members, approvals), but get no code-level/system instructions, no security settings, and nothing that could destroy the site. Co-CEO = CEO.
3. **Google Drive:** per-user OAuth. The user signs in to Google first, then Aries accesses their Drive. The short design proposal (token storage, resumable upload, background job, local copy) is still owed before building 5.4.
4. **Phone navigation:** keep the hamburger. The "Workspace" button that expands the sidebar is good. Problem to fix in 4.3: inside the hamburger drawer the items have far too much space between them on phones. Menus on the other screen sizes also look off, so check margins and padding at every width.

## 2026-12-02 — Claude Code — Pushed and deployed: CTO-approved security and deletion work is live
- Rebased onto PR #1 (Speed Insights, merged on GitHub meanwhile; no conflicts), then pushed `0680b0f`..`0d4ab50` to master. `0d4ab50` fixes PR #1's stale core-bundle hash in `manifest.json`, which made `check-bundles` fail on master; the bundle content was already right.
- Render deploy `dep-dc81e4vlot8c73f60n70` triggered manually (auto-deploy still doesn't fire on push). Verified live: page CSP, X-Frame-Options, nosniff, Referrer-Policy and Permissions-Policy are served; cross-site POST to `/api/auth/logout` returns 403 `csrf_origin`; same-site returns 200 with `SameSite=lax`; `/health` ok.
- Windows note: with `core.autocrlf=true`, `check-bundles` fails locally on freshly checked-out sources (CRLF). Check bundles on an LF export (`git -c core.autocrlf=false archive`) before deciding that a bundle is broken.
- User decisions (later corrected: Render actually has `COOKIE_SAMESITE=none`, see the deploy entry above): Render's `COOKIE_SAMESITE` is already lax; Vercel preview origins aren't needed (they were for Speed Insights); `aries.example` contacts stay until a domain exists.

### Earlier: commit notes
- CTO (OpenCode) approved in review #3 with doc nits. Fixed: architecture.md cookie table (Lax, CSRF check, 24 h storage vs 60 min sign-in), status.md (20 tables, deletion line, Lax), deployment.md, LEGAL_COMPLIANCE_STATUS.md, NEXT_PHASES_PLAN.md, data-deletion meta description.
- Commits: `4d8206e` backend deletion + cross-site protection; `152a487` page security headers; `ac225bf` licence, legal documents and reference docs; then this agent-files commit. **Not pushed**: pushing to `master` deploys Vercel, and Render needs a manual deploy (auto-deploy hasn't been firing).
- Left out on purpose: 22 CRLF-only `frontend/js` files, `.claude/`, `backend/ci.db`, `test.html`.
- Still open: check Render has no `COOKIE_SAMESITE` override; decide on an allowlist for Vercel preview origins; legal contacts are still on the `aries.example` placeholders (review #1 blocker, founders' call).

### Earlier: review #3 request (kept for the record)
**Review request to the CTO (OpenCode):** everything open in pre-commit review #2 is addressed in the working tree, uncommitted. Gate run on this tree: backend `SECRET_KEY=… DATABASE_URL=sqlite+aiosqlite:///./ci.db python -m pytest -q` → **230 passed**; frontend `npm run test:all` → 3904/3904 static, bundles OK (browser checks skipped: no Chromium); `npm run test:a11y` → 4184/4184; `npm run lint` clean. No Alembic migration.

1. **CSRF.** `config.py` `COOKIE_SAMESITE` default `"lax"` (OAuth callbacks are top-level GETs, so Lax still sends the state cookie). `CSRFOriginMiddleware` in `main.py`: on POST/PUT/PATCH/DELETE under `/api/`, it returns 403 `{code: "csrf_origin"}` when `Origin` is not in `frontend_origins` (including `null`), or when there's no Origin and the `Referer` origin isn't allowed. Requests with neither header pass (mobile agent, webhooks). Tests in `test_csrf_origin.py`: cross-site rejection for logout, revoke-others, email-change/cancel and DELETE /me; Referer-only; null Origin; same-site pass; no-header pass; GET unaffected.
2. **Page headers.** Both `vercel.json` copies (still identical) get a `headers` rule on `/(.*)`: CSP (`default-src 'self'`, `script-src 'self' 'unsafe-inline'`, styles and fonts from self and Google Fonts, `img-src 'self' data:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, `strict-origin-when-cross-origin`, and a Permissions-Policy. `'unsafe-inline'` is needed because 10 pages have inline `<script>` and there are 34 `onclick=` attributes; removing it is a separate refactor. `tests/e2e-static.js` asserts each directive and header, and checks that every remote `<link>`/`<script>` host in the HTML is allowed by the CSP.
3. **CORS.** `frontend_origins` adds the localhost:3000 and 127.0.0.1:3000 fallbacks only when `not is_production`. Explicit `APP_URL_LOCAL_DEV`/`APP_URL_DEV` are still honoured. Tests cover production, development and explicit `APP_ENV=development`. Updated `test_security.py::test_frontend_origins_include_production_and_dev` to pin `APP_ENV=auto`.
4. **Cookie vs privacy.** `legal/COOKIES.md` and `frontend/cookies.html`: `aries_session` is "stored up to 24 hours; sign-in valid 60 minutes". This is the wording option, so `ACCESS_TOKEN_EXPIRE_MINUTES` is unchanged.
5. **API docs.** `docs/reference/api.md` documents `POST /account/delete/request`, `DELETE /me` (API route: no password step, no rate limit, otherwise identical), the recover request and confirm routes, a deletion paragraph and a CSRF paragraph.

Should-fix:
- **DELETE /me** now shares `_deactivate_account()` with the POST route, so it sends the same recovery email (test added).
- **Wording:** erasure is "normally within a few hours" after the 30 days end (privacy md and html, deletion page).
- **Ownerless orgs:** decision is to keep the org for its remaining members with `owner_id` NULL. Documented in the privacy text, the deletion page and `ACCOUNT_SECURITY_SPEC.md`.
- **Other admin queries:** deleted accounts are now also excluded from `PUT /users/{id}/role` (404), org member lists, and org invites. Metrics and revenue don't query users.
- **Tests added:** the purge loop survives a failed run; a second purge run is a no-op; DELETE /me emails; role change on a deleted account returns 404.

Points to check:
(a) if Render has `COOKIE_SAMESITE=none` set as an env var, it overrides the new default; the env values can't be read from here.
(b) Vercel preview deployments use other origins, so after this their state-changing API calls get 403.
(c) "Unreachable legal contacts" from review #1 was not in review #2's list and is untouched: the placeholder `aries.example` addresses stay until a real domain exists (AGENTS.md, founders' call).

- Not committed: `legal/*`, `privacy.html` and `cookies.html` belong to the other session's staged legal bundle, so the commit waits for the user.

## 2026-12-02 — Claude Code — Senior frontend role added to AGENTS.md
- Done (uncommitted): user chose full-stack, so `AGENTS.md` now has a "Roles: senior full-stack" intro, the existing senior backend section (dropped its "frontend only when a backend change requires it" line), and a new senior frontend section (sources in `src/` not `js/`, module boundaries, design tokens, both themes, every screen size, a11y, API states, `npm run test:all` + lint + browser check).
- In progress / unfinished: `AGENTS.md` still has the other session's uncommitted changes alongside mine; commit together when the user approves.
- Notes for the next agent: these roles apply to both Claude Code and OpenCode.

## 2026-12-02 — Claude Code — README, licence, legal documents, repo split
- Done (uncommitted): `LICENSE` and `SECURITY.md` are mine (proprietary licence, vulnerability reporting). New README front page; its reference sections (including OpenCode's deployment notes from `57994c5`, unchanged) moved to `docs/reference/`. `legal/` (TERMS, PRIVACY, COOKIES, COMPLIANCE) for UK GDPR + EU GDPR, England & Wales law; `public-repo/README.md` for the public repo; website terms/privacy/cookies rewritten to match; contact addresses kept on the placeholder domain `aries.example` (user: no domain or email yet, site is on Vercel; do not use aries.com); `frontend/package.json` private/UNLICENSED; legal rules added to `AGENTS.md`; open legal items in `docs/specs/LEGAL_COMPLIANCE_STATUS.md`. All frontend checks and backend tests pass.
- In progress / unfinished: commit + push; make `MatthewJacobSD/aries` private (first confirm Render and Vercel use their GitHub apps, or deploys break); create public repo `aries-public` from `public-repo/README.md`, `LICENSE`, `SECURITY.md`, `legal/`.
- Notes for the next agent: legal text was AI-drafted and needs solicitor review; don't fill in company number, address, or EU representative yourself.

## 2026-12-02 — OpenCode — Supabase MCP authenticated, README deployment docs updated
- Done: authenticated the Supabase MCP in OpenCode (read-only, project `slgqewhgzoebvpxuup`). Committed the README deployment section (Railway → Render, Supabase + Key Value, ephemeral disk, rewrite table, checklist) as `57994c5`. Committed the shared agent files (`AGENTS.md`, `CLAUDE.md`, `.agents/`, `opencode.json`, `.mcp.json`) and `.gitignore` entries for `.claude/settings.local.json`, `test.html`, `backend/ci.db`.
- In progress / unfinished: `LICENSE` and `SECURITY.md` are untracked and not mine — left for review. Render auto-deploy on push is still unexplained. Login and `/ws` not exercised in a browser.
- Notes for the next agent: live site now answers from Render — `https://aries-frontend-eight.vercel.app/api/auth/me` returns `Rndr-Id` and `X-Render-Origin-Server: uvicorn`. A fake-account login returns 401 (not 500), so Render reaches Supabase. Note `/api/health` is 404 by design; the health route is `/health`.

## 2026-12-02 — Claude Code — Live site switched to Render
- Done: with the user's OK, set `APP_URL=https://aries-frontend-eight.vercel.app` on Render (redeploy dep-dc80ekek1f9s73bfn1qg, live; this makes the backend run in production mode, which only forces DEBUG off). Then committed the Vercel rewrites as `ea369d6` and pushed to `master`. Verified: https://aries-frontend-eight.vercel.app/api/* is now answered by Render (uvicorn, `rndr-id` header).
- In progress / unfinished: other secrets on Render not audited (OAuth client IDs, mail, etc.). README "Vercel and Railway deployment" section still names Railway. Render auto-deploy on push is still unexplained. Login and the /ws connection were not exercised in a browser.
- Notes for the next agent: the entry below is superseded: the rewrites are committed and live.

## 2026-12-02 — Claude Code — Vercel rewrites → Render
- Done: `vercel.json` and `frontend/vercel.json` now send `/api`, `/api/*`, `/ws` to https://aries-kvi4.onrender.com (were the Railway URL). Both files are identical and parse as JSON.
- In progress / unfinished: change is **uncommitted** — commit/push was blocked pending the user's go-ahead. Pushing to `master` makes Vercel deploy and switches the live site to Render. Render still needs `APP_URL=https://aries-frontend-eight.vercel.app` for CORS/OAuth.
- Notes for the next agent: README "Vercel and Railway deployment" section still names the Railway URL.

## 2026-12-02 — Claude Code — Render backend live on Supabase
- Done: Render never auto-deployed the pushed fix `1fffe59` (is_root `TRUE`), so triggered a manual deploy (dep-dc80ccjrjlhs73da9pl0) with the user's OK. Status `live`; https://aries-kvi4.onrender.com returns 200. Migrations ran on Supabase `Aries`: 21 tables in `public` (incl. `alembic_version`), `aries-root` organisation seeded.
- In progress / unfinished: Render auto-deploy on push to `master` didn't fire for `1fffe59`: check that Render's GitHub app can access `MatthewJacobSD/aries`. Still open from the previous entry: Vercel rewrites → Render URL, APP_URL and other secrets on Render. No health check path is set on the service.
- Notes for the next agent: Render workspace "My Workspace" = tea-dagipjqd0e5s73cm5a20; leave its other service `aka-agency-ofm` alone.

## 2026-12-02 — Claude Code — Backend migration: Railway → Render + Supabase
- Done: created Render Key Value `aries-redis` (red-dc7vp7uq1p3s73erl2ug, Frankfurt, free, volatile_lru, no persistence). Set `REDIS_URL=redis://red-dc7vp7uq1p3s73erl2ug:6379` (internal URL) on Render web service `aries` (srv-dc7vnoom7kps73f7f7b0, https://aries-kvi4.onrender.com).
- Fixed: user switched DATABASE_URL to the Supabase Session pooler; DB now reachable. Next failure was migration `b8e4f6a2c9d1_add_organisations.py` inserting `1` into boolean `is_root` (SQLite-only); changed to `TRUE`. Offline `alembic upgrade head --sql` for Postgres reviewed clean; 205 SQLite tests pass. Fix needs committing + pushing to master for Render to redeploy.
- In progress / unfinished: update Vercel rewrites (`vercel.json` + `frontend/vercel.json`) from the Railway URL to the Render URL; set APP_URL and the other secrets on Render.
- Notes for the next agent: Supabase project `Aries` = slgqewhgzozeebvpxuup (eu-central-1), currently empty; Alembic migrations run on app startup and will create the tables. Don't use the transaction pooler (6543) — asyncpg prepared statements break there. Render disk is ephemeral, so `UPLOAD_DIR` files won't survive redeploys.

## 2026-12-02 — Claude Code — Set up shared agent workspace
- Done: added `AGENTS.md` (shared instructions), `CLAUDE.md` (imports `AGENTS.md`), this handoff log, and the Supabase MCP server in `opencode.json` so both agents have the same connections.
- In progress / unfinished: uncommitted frontend JS changes under `frontend/js/` were already in the working tree before this; not touched.
- Notes for the next agent: none.
