# Development

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Development

### Frontend

```bash
cd frontend
npm install

# Lint (includes mechanical global-IIFE dependency-boundary enforcement)
npm run lint

# Format
npm run format

# TypeScript source check
npm run typecheck

# Build TypeScript to static js/ output
npm run build

# Static E2E / accessibility checks (zero-dependency Node runner)
npm run serve:test
npm run test:static
npm run test:a11y
npm run test:e2e

# Static bundle / code-splitting checks
npm run build:bundles
npm run test:bundles
```

### Backend

```bash
cd backend
source venv/bin/activate

# Run with auto-reload
uvicorn app.main:app --reload --port 8000

# Run tests
python -m pytest

# Check Python syntax
python -m py_compile app/main.py
```

### Database

```bash
# SQLite (default, no setup needed)
# Database file: backend/aries.db

# Access via Python
cd backend
venv/Scripts/python -c "
import sqlite3
conn = sqlite3.connect('aries.db')
cursor = conn.cursor()
cursor.execute(\"SELECT name FROM sqlite_master WHERE type='table'\")
print([r[0] for r in cursor.fetchall()])
conn.close()
"
```

#### Alembic migrations

The backend applies migrations on startup via `app.database.apply_migrations()`.
Legacy databases created by the old `create_all()` path are stamped at the
initial-schema revision and then upgraded to head, so later migrations are not
skipped. Back up your database before upgrading. Current head: `c7f3a1d9e2b4`
(search indexes); earlier revisions are `3f60114d7440` (initial schema) and
`69dc51f303ce` (files table).

```bash
cd backend

# Show current revision
alembic current

# Apply all migrations
alembic upgrade head

# Create a new revision after changing models
alembic revision --autogenerate -m "describe change"

# Roll back the latest revision
alembic downgrade -1

# Check for model/migration drift
alembic check
```

### Search and filtering

List endpoints (tasks, campaigns, creators, devices, automation jobs, payouts,
invoices, clients, integrations, users) accept `search`, common filters
(`status`, `priority`, `assigned_to`, `creator_id`, `client_id`, and inclusive
`created_after` / `created_before` dates where applicable), `sort`, `page`, and
`limit`. Responses use the envelope
`{items, total, page, limit, has_next, has_prev}`; `limit` is capped at 100.

Sort fields are allowlisted per endpoint; a leading `-` means descending
(example: `sort=-created_at`), and unknown values fall back to the endpoint's
default. Search is case-insensitive SQL `LIKE` substring matching, not
full-text search. Integration lists do not expose encrypted `config` values to
search. Database indexes for the searchable fields are applied by migration
`b4e8c1a6f0d2`, and the OAuth identity table is added by `c7f3a1d9e2b4`.

The dashboard and the standalone payouts/invoices pages provide search boxes,
status/priority/sort controls, a debounced (300 ms) loader with a stale-response
guard, "No results found" states, and prev/next pagers.
