# Aries Account Security — Full Technical Specification

**Scope:** Password reset, change/update password, email change, account deletion, account recovery
**Stack:** FastAPI · PostgreSQL (primary) · Redis · SMTP · HTTP-only JWT cookies
**Status:** Implementation-ready

(See conversation for full text; this file records the authoritative spec.)

Key points:
- PostgreSQL is system of record; Redis mandatory for tokens, rate limits, session denylist.
- Soft-delete with 30-day recovery window; hard-delete job after window.
- Never reveal whether an email exists.
- Tokens single-use, high-entropy, stored as SHA-256 in Redis.
- Rate limits via Redis.
- Session invalidation on password/email change/deletion.
- Facebook OAuth returns placeholder "troubleshooting is still in the making".
- Email change is two-step (request + confirm); direct PUT /me cannot change email.
- Delete requires password + typing "DELETE".
- Recovery works only inside the window.
