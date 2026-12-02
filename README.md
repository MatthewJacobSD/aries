<div align="center">

# Aries

**The operating workspace for creator agencies.**

Creators, campaigns, tasks, clients, devices, and revenue in one workspace.

[Live site](https://aries-frontend-eight.vercel.app) · [Reference docs](docs/reference/) · [Legal](legal/) · [Security](SECURITY.md)

</div>

> [!IMPORTANT]
> **Confidential.** This repository is private and proprietary to Aries. Its code, documentation, and history may only be used to work on Aries and must not be shared outside the team. See [LICENSE](LICENSE). Public-facing material lives in the public repository (see [Publishing](#publishing-what-is-public)).

---

## Contents

- [What Aries does](#what-aries-does)
- [How it fits together](#how-it-fits-together)
- [Quick start](#quick-start)
- [Everyday commands](#everyday-commands)
- [Repository layout](#repository-layout)
- [Environments and deployment](#environments-and-deployment)
- [Documentation](#documentation)
- [Legal and compliance](#legal-and-compliance)
- [Publishing: what is public](#publishing-what-is-public)
- [Team](#team)

---

## What Aries does

| Area | What agencies get |
| --- | --- |
| **Creators** | Profiles, platform connections, revenue-share terms |
| **Campaigns** | Briefs, deliverables, approvals, file uploads, completion tracking |
| **Tasks** | Assignments, due dates, blockers, ownership |
| **Clients** | Client records and shared visibility |
| **Revenue** | Invoices, payouts, splits, and cross-organisation orders |
| **Devices** | Phone registration, heartbeat, live status, remote-control agents |
| **Organisations** | A root Aries organisation with sub-branches and members |
| **Access** | Admin, creator, and buyer roles with record-level scoping |

Status of every feature: [docs/reference/status.md](docs/reference/status.md).

---

## How it fits together

```
 Browser ──▶ Vercel  (static HTML/CSS/JS from frontend/)
                │   /api/*  /ws   rewritten to ▼
                ▼
            Render  aries web service  (FastAPI, Docker, Frankfurt)
              │                     │
              ▼                     ▼
      Supabase Postgres      Render Key Value (Redis)
      (eu-central-1)         sessions · rate limits · reset tokens
```

- **Frontend:** plain HTML, CSS, and TypeScript compiled to `frontend/js/`. No framework.
- **Backend:** Python 3.12, FastAPI, async SQLAlchemy, Alembic. Migrations run automatically on startup.
- **Auth:** JWT in an HTTP-only `aries_session` cookie, plus Google and Facebook sign-in.
- **Realtime:** cookie-authenticated WebSocket at `/ws`.
- **Mobile agents:** Kotlin (Android) and Swift (iOS) in `mobile-agent/`.

More detail: [architecture](docs/reference/architecture.md).

---

## Quick start

**Needs:** Python 3.12+, Node.js 20+, Git. Redis is optional locally; without it, sessions and rate limits fall back to in-memory or no-op behaviour.

```bash
git clone https://github.com/MatthewJacobSD/aries.git
cd aries

# Backend
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # then set DATABASE_URL=sqlite+aiosqlite:///./aries.db
uvicorn app.main:app --reload --port 8000

# Frontend (second terminal)
cd frontend
npm ci
npx serve . -l 3000             # open http://localhost:3000
```

Or start Postgres, Redis, and the backend together with `docker compose up`.

---

## Everyday commands

| Task | Where | Command |
| --- | --- | --- |
| Run the API | `backend/` | `uvicorn app.main:app --reload --port 8000` |
| Backend tests | `backend/` | `python -m pytest` |
| New migration | `backend/` | `alembic revision --autogenerate -m "describe change"` |
| Apply migrations | `backend/` | `alembic upgrade head` |
| Build the frontend | `frontend/` | `npm run build` |
| All frontend checks | `frontend/` | `npm run test:all` |
| Lint and format | `frontend/` | `npm run lint` · `npm run format` |

Edit TypeScript in `frontend/src/`; `frontend/js/` and `frontend/js/bundles/` are generated.

---

## Repository layout

```
backend/        FastAPI app (app/), Alembic migrations, tests
frontend/       Website and web app: HTML pages, css/, src/ (TypeScript), js/ (generated)
mobile-agent/   Android and iOS device agents
docs/           Internal plans, reports, specs, and reference documentation
legal/          Terms, Privacy, Cookies, and Compliance (source for the website and public repo)
postman/        API collections (environments are git-ignored)
.agents/        Shared notes for coding agents (handoff log, skills)
```

---

## Environments and deployment

| Piece | Where | Deploys |
| --- | --- | --- |
| Frontend | Vercel, Root Directory `frontend` | Automatically on push to `master` |
| Backend | Render web service `aries` (Docker, `backend/`) | On push to `master`, or manually from Render |
| Database | Supabase project `Aries`, eu-central-1 | Schema via Alembic on backend startup |
| Redis | Render Key Value `aries-redis`, Frankfurt | Managed |
| CI | GitHub Actions: backend tests, frontend checks | On every push and pull request |

Key rules:

- The backend connects to Supabase through the **session pooler** (port 5432). Render cannot reach Supabase's IPv6-only direct host, and the transaction pooler (6543) breaks asyncpg.
- `vercel.json` and `frontend/vercel.json` must stay identical; they proxy `/api` and `/ws` to Render.
- Secrets live only in Render and Vercel settings and in your local `backend/.env`. Never commit them.
- Render's disk is temporary: uploaded files do not survive a redeploy.

Full environment variables, OAuth setup, and the deployment checklist: [docs/reference/deployment.md](docs/reference/deployment.md).

---

## Documentation

| Topic | Document |
| --- | --- |
| Architecture, tech stack, sessions | [architecture.md](docs/reference/architecture.md) |
| API endpoints | [api.md](docs/reference/api.md) |
| Data models | [data-models.md](docs/reference/data-models.md) |
| Roles and access control | [access-control.md](docs/reference/access-control.md) |
| Design system | [design-system.md](docs/reference/design-system.md) |
| Frontend pages | [frontend-pages.md](docs/reference/frontend-pages.md) |
| Mobile agent | [mobile-agent.md](docs/reference/mobile-agent.md) |
| Development and database | [development.md](docs/reference/development.md) |
| Deployment and environment | [deployment.md](docs/reference/deployment.md) |
| Feature status | [status.md](docs/reference/status.md) |
| Specs, plans, and audit reports | [docs/specs](docs/specs/), [docs/plans](docs/plans/), [docs/reports](docs/reports/) |
| Working with coding agents | [AGENTS.md](AGENTS.md) |

---

## Legal and compliance

| Document | Source | On the website |
| --- | --- | --- |
| Terms of Service | [legal/TERMS.md](legal/TERMS.md) | `frontend/terms.html` |
| Privacy Policy | [legal/PRIVACY.md](legal/PRIVACY.md) | `frontend/privacy.html` |
| Cookie Policy | [legal/COOKIES.md](legal/COOKIES.md) | `frontend/cookies.html` |
| Compliance overview | [legal/COMPLIANCE.md](legal/COMPLIANCE.md) | — |
| Security policy | [SECURITY.md](SECURITY.md) | linked from Privacy |
| Licence | [LICENSE](LICENSE) | — |

When a legal document changes, update the Markdown source **and** its HTML page in the same commit, change the "Last updated" date on both, and republish the public repository. Internal compliance tracking is in [docs/specs/LEGAL_COMPLIANCE_STATUS.md](docs/specs/LEGAL_COMPLIANCE_STATUS.md).

---

## Publishing: what is public

This repository is **private**. A separate public repository, **[MatthewJacobSD/aries-public](https://github.com/MatthewJacobSD/aries-public)**, holds only what may be shown publicly:

| Public | Private (this repository only) |
| --- | --- |
| `public-repo/README.md` (becomes its README) | All source code and git history |
| `LICENSE`, `SECURITY.md` | `docs/` (plans, specs, audit reports, known risks) |
| `legal/` (Terms, Privacy, Cookies, Compliance) | Infrastructure details, project IDs, Postman collections |
| | `AGENTS.md`, `.agents/`, editor and agent config |

Never copy anything from the right-hand column into the public repository. To republish, copy the left-hand files into it and commit.

---

## Team

| Name | Role | Contact |
| --- | --- | --- |
| Matthew Jacob Sarkodie Darkwah | Co-Founder, Developer Admin | [PERSONAL EMAIL] |
| Thee Nyunt | Co-Founder, CEO | [PERSONAL EMAIL] |

Company contact: contact@aries.example · Privacy: privacy@aries.example · Security: security@aries.example

---

<sub>© 2026 Aries. All rights reserved. Proprietary and confidential.</sub>
