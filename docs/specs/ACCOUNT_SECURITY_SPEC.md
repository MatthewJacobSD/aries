# Aries Account Security — Full Technical Specification

**Scope:** Password reset, change/update password, email change, account deletion, account recovery
**Stack:** FastAPI · PostgreSQL (primary) · Redis · SMTP · HTTP-only JWT cookies
**Status:** Implementation-ready

(See conversation for full text; this file records the authoritative spec.)

Key points:
- PostgreSQL is system of record; Redis mandatory for tokens, rate limits, session denylist.
- Soft-delete with 30-day recovery window; hard-delete job after window (`app/auth/purge.py`: runs at startup and every 6 hours, erases the user row and its memberships, sign-in links, reset tokens and task assignments). Deleted accounts are hidden from `GET /api/auth/users`.
- Session records in Redis live as long as the access token (`ACCESS_TOKEN_EXPIRE_MINUTES`); logout revokes the current session.
- Organisations owned by an erased user are kept for their remaining members with `owner_id` set to NULL (not transferred, archived or deleted); remaining org admins and platform admins manage them. Deletion is a person's right, not a decision about a shared workspace.
- Both delete routes (`POST /api/auth/account/delete/request`, `DELETE /api/auth/me`) share one deactivation path and send the same recovery email.
- CSRF: session cookie `SameSite=Lax`; unsafe `/api/` requests with a foreign `Origin`/`Referer` are rejected (403 `csrf_origin`). Loopback origins are allowed only outside production.
- Never reveal whether an email exists.
- Tokens single-use, high-entropy, stored as SHA-256 in Redis.
- Rate limits via Redis.
- Session invalidation on password/email change/deletion.
- Facebook OAuth returns placeholder "troubleshooting is still in the making".
- Email change is two-step (request + confirm); direct PUT /me cannot change email.
- Delete requires password + typing "DELETE".
- Recovery works only inside the window.
