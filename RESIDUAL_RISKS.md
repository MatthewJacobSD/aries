# Aries — Residual Legal & Security Risks

**Last updated:** 2026-11-28

## Items Addressed in Code

| Item | Status | Notes |
|---|---|---|
| Privacy Policy, Terms, Cookies, Accessibility pages | ✅ Done | Created with clear, accurate language |
| Cookie consent banner | ✅ Done | Granular accept/reject, links to Cookie Policy |
| Demo data labeling | ✅ Done | All marketing pages labeled |
| Account deletion endpoint | ✅ Done | `DELETE /api/auth/me` |
| Security headers (CSP, X-Frame-Options, etc.) | ✅ Done | Middleware applied to all responses |
| CORS tightening | ✅ Done | Explicit methods and headers |
| Credential encryption at rest | ✅ Done | Fernet encryption using SECRET_KEY |
| PRAGMA foreign_keys=ON | ✅ Done | Applied on every SQLite connection |
| Skip-to-content + aria-live | ✅ Done | All 28 pages |

## Items Requiring Human/Legal Attention

### 1. Data Processing Agreement (DPA)
**Risk:** If Aries is used by agencies to process client data, a DPA may be required under GDPR Article 28.
**Status:** Not addressed in code. Requires legal drafting.
**Action:** Have a lawyer review and create a DPA template for business customers.

### 2. Incident Response Process
**Risk:** No documented process for handling data breaches or security incidents.
**Status:** Not addressed. Requires organizational procedure.
**Action:** Create an incident response plan (detection, notification, remediation, documentation).

### 3. Sub-processor Register
**Risk:** Google Fonts is a sub-processor. If additional third-party services are added, they must be documented.
**Status:** Partially addressed (documented in Privacy Policy). Needs ongoing maintenance.
**Action:** Maintain a register of all third-party services that process user data.

### 4. Formal Security Review
**Risk:** No third-party security audit has been conducted.
**Status:** Not addressed. Requires external engagement.
**Action:** Commission a security audit before production launch.

### 5. Credential Encryption Key Management
**Risk:** The encryption key is derived from SECRET_KEY. If SECRET_KEY is compromised, all credentials are compromised.
**Status:** Partially addressed. Key rotation is not implemented.
**Action:** Implement proper key management (KMS, environment-based key rotation) before production.

### 6. Data Portability / Export
**Risk:** Users can request data export but there's no automated endpoint.
**Status:** Partially addressed (Privacy Policy mentions the right). No automated export.
**Action:** Implement a data export endpoint if required by user demand or regulation.

### 7. Age Verification
**Risk:** No age gate or verification for users under 16.
**Status:** Privacy Policy states Aries is not for under-16s, but no technical enforcement.
**Action:** Consider adding age verification if targeting regulated markets.

### 8. Cookie Consent for Future Analytics
**Risk:** The consent banner is ready, but when analytics are added, scripts must be gated behind consent.
**Status:** Framework in place. Needs implementation when analytics are added.
**Action:** Ensure any future analytics scripts check `localStorage.getItem('aries_cookie_consent')` before loading.

### 9. Integration Credential Storage
**Risk:** Credentials are now encrypted at rest, but the encryption key is derived from SECRET_KEY.
**Status:** Addressed with application-level encryption. Key management needs improvement.
**Action:** Implement proper key rotation and consider using a dedicated secrets manager.

### 10. Test Coverage
**Risk:** Only 3 health-check tests exist. No tests for auth, RBAC, CRUD, security, or compliance features.
**Status:** Not addressed. Requires test development.
**Action:** Add comprehensive tests, especially for security-critical paths (auth, RBAC, account deletion, credential encryption).