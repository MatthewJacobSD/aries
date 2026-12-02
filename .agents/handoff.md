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
