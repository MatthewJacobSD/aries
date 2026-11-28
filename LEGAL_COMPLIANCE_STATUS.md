# Aries — Legal & Compliance Status

**Last updated:** 2026-11-28  
**Status:** Phases 1-7 implemented (code-level). Human/legal items remain.

---

## Phase 1: Core Legal Pages ✅
- `frontend/privacy.html` — Privacy Policy (data collected, purposes, retention, rights, processors, contact)
- `frontend/terms.html` — Terms of Service (acceptable use, liability, termination, IP)
- `frontend/cookies.html` — Cookie Policy (aries_session and short-lived aries_oauth_state cookies, no analytics cookies yet)
- `frontend/accessibility.html` — Accessibility Statement (WCAG 2.1 AA commitment)
- Footer on all 12 pages links to all 4 legal pages + contact email

## Phase 2: Content Honesty ✅
- `revenue.html` — "Demo / Sample data only" notice added
- `integration.html` — Fake event log replaced with "Not available" notice
- `tasks.html` — "Demo / Sample data only" notice added
- `clients.html` — "Coming soon" notice for client workspace
- `campaigns.html` — "Demo / Sample data only" notice added
- `index.html` — Footer updated with legal links

## Phase 3: Security Hardening ✅
- Security headers middleware (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, HSTS)
- CORS tightened (explicit methods and headers, no wildcards)
- Session cookies use `SameSite=None; Secure`; config forces `COOKIE_SECURE=true`
- Google/Facebook social sign-in uses existing provider credentials; linked provider IDs are deleted with the account
- Account deletion endpoint (`DELETE /api/auth/me`)
- Credential encryption at rest (Fernet using SECRET_KEY)
- PRAGMA foreign_keys=ON on every SQLite connection
- Passwords hashed with bcrypt

## Phase 4: Data Subject Rights ✅
- Account deletion flow (`DELETE /api/auth/me`)
- Delete account button on settings page with confirmation
- Privacy Policy documents user rights (access, correction, deletion, portability)

## Phase 5: Cookie Consent ✅
- `frontend/js/cookie-consent.js` — banner with granular accept/reject
- Stores consent in localStorage
- Links to Cookie Policy
- Ready for future analytics (consent check before loading scripts)

## Phase 6: Accessibility ✅
- Skip-to-content link on all 28 pages
- aria-live regions on 27 pages (toast notifications)
- aria-label on primary navigation
- Alt text on all 14 images
- Heading hierarchy verified (H1 → H2 → H3, no skipping)
- No "click here" or "read more" patterns

## Phase 7: Documentation ✅
- `RESIDUAL_RISKS.md` — 10 remaining items documented

---

## Remaining Human/Legal Items (cannot be fixed in code)

1. **Data Processing Agreement (DPA)** — needs legal drafting for business customers
2. **Incident response process** — organizational procedure needed
3. **Sub-processor register** — ongoing maintenance for third-party services
4. **Formal security audit** — external engagement recommended
5. **Credential key management** — KMS, key rotation (currently derived from SECRET_KEY)
6. **Data portability endpoint** — automated export (currently request via email)
7. **Age verification** — technical enforcement for under-16s
8. **Test coverage** — only 3 health-check tests (need comprehensive suite)
9. **Alembic migrations** — tables created via create_all(), no migration history
10. **Credential encryption key rotation** — needs proper key management

## Files Created/Modified

### New Files
- `frontend/privacy.html`
- `frontend/terms.html`
- `frontend/cookies.html`
- `frontend/accessibility.html`
- `frontend/js/cookie-consent.js`
- `RESIDUAL_RISKS.md`
- `LEGAL_COMPLIANCE_STATUS.md`

### Modified Files (backend)
- `backend/app/main.py` — security headers middleware, CORS tightening
- `backend/app/config.py` — COOKIE_SECURE documented
- `backend/app/auth/router.py` — account deletion endpoint, role escalation fix, onboarding validation, password reset, rate limiting
- `backend/app/auth/encryption.py` — Fernet credential encryption
- `backend/app/database.py` — PRAGMA foreign_keys=ON

### Modified Files (frontend)
- All 28 HTML pages — footers with legal links, skip-to-content, aria-live, cookie consent script
- `frontend/settings.html` — delete account button
- 5 marketing pages — demo data labels

---

## Commits
1. `444dcbf` — Legal & compliance foundation
2. `03dc14a` — Prompts 02-10 re-implementation
3. `d3a24d6` — Credential encryption, device heartbeat, record scoping, activity log, integration events, residual risks doc