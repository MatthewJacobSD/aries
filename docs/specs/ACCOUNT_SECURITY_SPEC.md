# Aries Account Security — Full Technical Specification

**Scope:** Password reset, change/update password, email change, account deletion, account recovery
**Stack:** FastAPI · PostgreSQL · SMTP · HTTP-only JWT cookies (Redis not used since 2026-12-02)
**Status:** Implementation-ready

(See conversation for full text; this file records the authoritative spec.)

Key points:
- PostgreSQL is the system of record, including one-time links, the session list and the session denylist (`auth_records`). Rate limits are in memory.
- Soft-delete with 30-day recovery window; hard-delete job after window (`app/auth/purge.py`: runs at startup and every 6 hours, erases the user row and its memberships, sign-in links, reset tokens and task assignments). Deleted accounts are hidden from `GET /api/auth/users`.
- Session records (`auth_records`, kind `session`) live as long as the access token (`ACCESS_TOKEN_EXPIRE_MINUTES`); logout revokes the current session.
- Organisations owned by an erased user are kept for their remaining members with `owner_id` set to NULL (not transferred, archived or deleted); remaining org admins and platform admins manage them. Deletion is a person's right, not a decision about a shared workspace.
- Both delete routes (`POST /api/auth/account/delete/request`, `DELETE /api/auth/me`) share one deactivation path and send the same recovery email.
- CSRF: session cookie `SameSite=Lax`; unsafe `/api/` requests with a foreign `Origin`/`Referer` are rejected (403 `csrf_origin`). Loopback origins are allowed only outside production.
- Never reveal whether an email exists.
- Tokens single-use, high-entropy, stored as SHA-256 in `auth_records` (reset tokens in `password_reset_tokens`). Cancelling an email change invalidates its link.
- Rate limits in memory per process (reset on restart).
- Session invalidation on password/email change/deletion.
- Facebook OAuth returns placeholder "troubleshooting is still in the making".
- Email change is two-step (request + confirm); direct PUT /me cannot change email.
- Delete requires password + typing "DELETE".
- Recovery works only inside the window.
