# Aries — Legal & Compliance Status

**Last updated:** 2026-12-02  
**Status:** Phases 1-8 implemented (code-level). Human/legal items remain.

> Confidential — internal tracking. Not for the public repository.

---

## Phase 8: Legal documents, licence, and publication (2026-12-02) ✅
- Operator named: Matthew Jacob Sarkodie Darkwah and Thee Nyunt, trading as "Aries" (unincorporated). Governing law England and Wales; written for UK GDPR, DPA 2018, EU GDPR, PECR / ePrivacy, Consumer Rights Act 2015.
- Markdown sources in `legal/` (TERMS, PRIVACY, COOKIES, COMPLIANCE) — the website pages `terms.html`, `privacy.html`, `cookies.html` mirror them; keep both in step.
- Proprietary `LICENSE`, `SECURITY.md` (security@aries.example), `frontend/package.json` marked `private` / `UNLICENSED`.
- Privacy Policy now has lawful bases, controller/processor roles, processor table (Supabase, Render, Vercel, Google Fonts, email provider), international transfers, retention table, ICO / EU DPA complaint routes, 18+ age limit (was 16).
- Contact addresses are placeholders on the reserved `aries.example` domain: contact@ (general/legal), privacy@, security@, noreply@ (sender) — see open item 1.
- Repository split: this repo to be made private; public repo `aries-public` holds only `public-repo/README.md`, `LICENSE`, `SECURITY.md`, `legal/`.

### Open items from Phase 8 (must be done by the founders)
1. **Domain and mailboxes.** No domain or company email exists yet; the site runs on Vercel (aries-frontend-eight.vercel.app). Every address uses the reserved placeholder domain `aries.example` (contact@, privacy@, security@, noreply@), which cannot receive mail. GDPR requires a working contact for data requests, so set up a domain and mailboxes (or a monitored interim address) before relying on these documents, then replace `@aries.example` everywhere. Do **not** use aries.com — it is not ours.
2. **Geographic address.** The UK Electronic Commerce Regulations 2002 (reg. 6) require a geographic business address on the website. None is published yet.
3. **ICO data protection fee.** UK controllers must register and pay the ICO fee unless exempt — check at ico.org.uk/fee.
4. **EU representative (GDPR Art. 27).** A UK-based controller offering services to people in the EU generally needs an EU representative; appoint one and name it in the Privacy Policy, or take advice on the exemption.
5. **Incorporation.** The terms state Aries is unincorporated; update operator details in `legal/` and on the site when a company is registered (name, number, registered office).
6. **Data Processing Agreement.** The Terms promise a DPA on request — one needs to be drafted.
7. **Legal review.** These documents were drafted with AI assistance and have not been reviewed by a solicitor.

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
- Session cookies use `SameSite=Lax; Secure`, with an Origin/Referer CSRF check on state-changing API requests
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