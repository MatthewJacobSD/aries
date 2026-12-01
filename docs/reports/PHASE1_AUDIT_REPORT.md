# Phase 1 Baseline Audit Report — Aries Frontend JavaScript

**Date:** 2026-11-30  
**Branch:** `feature/typescript-migration`  
**Baseline commit:** `59f9279`  
**Stable backup branch:** `backup/pre-typescript-migration` (created from `master` at `59f9279`)  
**Untracked file preserved:** root `test.html` (not staged, not committed)

## 1. Repository and Git Baseline

- Current stable branch before migration: `master`
- `master` is in sync with `origin/master` at `59f9279`.
- No tracked uncommitted changes were present at branch creation.
- One untracked file remains intentionally excluded: root `test.html`.
- No secrets or environment files are tracked; backend `.env` is gitignored and `.env.example` contains placeholders only.

## 2. Frontend JavaScript Inventory

| File | Size | Primary responsibility |
|------|------|------------------------|
| `config.js` | 0.8 KB | Runtime API/WebSocket URL configuration |
| `theme.js` | 0.8 KB | Early theme application and `localStorage` persistence |
| `session.js` | 0.4 KB | Authenticated navigation initialisation |
| `detail.js` | 0.9 KB | Shared detail-page empty/content state helpers |
| `main.js` | 4.3 KB | Scroll/header effects and image readiness |
| `support.js` | 6.3 KB | Public Aries Desk assistant |
| `knowledge.js` | 6.4 KB | Curated assistant knowledge loader |
| `ws.js` | 4.2 KB | WebSocket client and reconnection |
| `logo.js` | 2.7 KB | Reusable logo component |
| `cookie-consent.js` | 2.5 KB | Cookie consent banner |
| `demo-viewport.js` | 8.1 KB | Marketing-page demo viewport |
| `auth.js` | 9.5 KB | Login/register/onboarding UI behaviour |
| `onboarding.js` | 11.2 KB | Onboarding form state and submission |
| `workspace-assistant.js` | 11.1 KB | Authenticated workspace guide |
| `core.js` | 30.8 KB | API client, session, auth, navigation, utilities |
| `dashboard.js` | 75.6 KB | Dashboard panes, search, filters, mutations, WebSocket refresh |

Total: 16 JavaScript files, approximately 187 KB of frontend JavaScript.

## 3. Architecture Findings

### 3.1 Module System

- The frontend uses browser-global IIFEs, not ES modules.
- Shared state is exposed through `window.Aries`, `window.AriesTheme`, `window.AriesSession`, `window.AriesDetail`, `window.AriesKnowledge`, and `window.AriesLogo`.
- There is no bundler, import/export graph, or tree-shaking.
- Scripts are loaded in a fixed order through individual `<script>` tags.
- `config.js` must load before `core.js`; `core.js` must load before page-specific scripts.

### 3.2 Script Dependency Pattern

Representative page load order:

1. `js/theme.js`
2. `js/config.js`
3. `js/core.js`
4. `js/session.js` or page-specific scripts
5. `js/main.js`
6. `js/cookie-consent.js`
7. Optional feature scripts such as `auth.js`, `dashboard.js`, `detail.js`, `demo-viewport.js`, `support.js`, `workspace-assistant.js`, `onboarding.js`, `ws.js`

### 3.3 Central Shared API

`core.js` owns most cross-cutting behaviour:

- `api()` fetch wrapper with credentials and 401 handling.
- Session lookup and caching.
- Sign-in/sign-out.
- Site navigation rendering.
- Account sidebar rendering.
- Safe navigation helpers.
- Formatting and escaping helpers.
- Scroll locking and modal helpers.
- Role-based UI helpers.

This makes `core.js` a high-risk, high-coupling module. It mixes API communication, authentication, navigation, DOM rendering, and utility functions.

## 4. Responsibility and Coupling Observations

### Mixed responsibilities

- `core.js` combines API, auth, session, navigation, and UI concerns.
- `dashboard.js` combines data loading, rendering, search/filter state, mutations, WebSocket event handling, and UI state.
- `auth.js` and `onboarding.js` contain both form validation and API submission.
- Inline HTML scripts in pages such as `integration.html` and `settings.html` contain page-specific API calls.

### Duplicated or repeated logic

- HTML escaping helpers appear in multiple files.
- Status/priority formatting logic is repeated.
- Empty-state rendering patterns are repeated across dashboard panes.
- API error handling is partly centralised in `core.js` and partly duplicated in page scripts.

### Unnecessary coupling

- Feature pages depend on global `window.Aries` rather than explicit imports.
- Dashboard internals are not separated into public feature entry points.
- Settings and profile code can indirectly depend on `core.js` internals.
- `workspace-assistant.js` and `support.js` duplicate assistant scaffolding.

## 5. Security Observations

- Authentication uses HTTP-only cookies and `credentials: "include"`.
- Frontend does not store bearer tokens in JavaScript-accessible storage.
- Role and session checks are driven by backend responses.
- Some UI state is derived from frontend role values; backend remains the authority.
- Inline `innerHTML` usage exists in assistant and demo components; values are mostly escaped, but this should be audited before migration.
- CSP and security headers are configured in the backend.
- OAuth state is bound to a browser cookie in the backend.
- No frontend secret storage was identified.

## 6. Performance and Latency Observations

- No bundling or code splitting is used.
- All JavaScript is served as individual files.
- Large files such as `dashboard.js` are loaded even when their features are not used.
- `dashboard.js` is approximately 75 KB and contains all dashboard behaviour.
- Repeated API calls can occur during navigation and pane switching.
- WebSocket reconnection uses exponential backoff.
- Image assets are loaded with lazy loading in several places.
- Theme application occurs before CSS to avoid theme flash.

## 7. Code Quality Configuration

### ESLint

- `frontend/eslint.config.js` uses CommonJS and `sourceType: "script"`.
- Rules are reasonably strict for legacy browser JavaScript.
- No TypeScript parser or TypeScript-specific rules are configured.
- No import-boundary enforcement plugin is currently installed.
- `npm run lint` cannot run in this environment because `node_modules` is not installed.

### Prettier

- `frontend/.prettierrc` exists.
- Formatting preferences are defined for JavaScript, JSON, CSS, and HTML.
- ESLint and Prettier are not explicitly integrated.
- `format:check` may fail due to legacy formatting and generated code.

### npm

- `frontend/package.json` has no runtime dependencies.
- Development dependencies are ESLint and Prettier only.
- No build script, test script, or type-check script exists.

## 8. Deployment Compatibility

- Vercel serves static files only.
- API and WebSocket traffic is proxied to Railway.
- `API_URL` and `WS_URL` are intentionally empty in production.
- Local development falls back to `http://localhost:8000`.
- No frontend build step is required for deployment.
- Any TypeScript migration must preserve static-file deployment or introduce a compatible build pipeline.

## 9. Testing and Verification State

- Backend test suite: 191 tests passing.
- No frontend automated tests exist.
- Verification is primarily manual browser testing.
- Existing checks include backend pytest, browser console inspection, and visual verification.

## 10. Identified Risks for Migration

1. Global-state coupling through `window.Aries`.
2. Large monolithic `core.js` and `dashboard.js`.
3. No module graph or bundler.
4. Inline page scripts.
5. Duplicated helper logic.
6. No frontend tests.
7. Potential unsafe DOM manipulation in assistant/demo components.
8. Deployment requires preserving static-file behaviour.
9. No TypeScript configuration or build pipeline.

## 11. Proposed JavaScript Modernisation Strategy

Before TypeScript migration:

1. Introduce a small, explicit application namespace or module boundary.
2. Separate API, auth, session, navigation, and utilities within `core.js`.
3. Split dashboard functionality into feature modules with public entry points.
4. Centralise escaping, formatting, and empty-state helpers.
5. Remove duplicate assistant scaffolding where safe.
6. Add lint and format scripts that work in CI.
7. Add basic frontend smoke tests.
8. Preserve all HTML script references until a build step is introduced.

## 12. Proposed TypeScript Migration Strategy

After explicit approval:

1. Add `tsconfig.json` with strict mode.
2. Introduce TypeScript incrementally, starting with pure utilities and types.
3. Type API responses, requests, users, roles, sessions, and dashboard data.
4. Migrate `core.js` service boundaries before page-specific logic.
5. Migrate dashboard feature modules in dependency order.
6. Preserve browser-compatible output.
7. Keep backend API contracts unchanged.
8. Verify type checking, linting, tests, and manual browser behaviour after each group.

## 13. Checkpoint Status

- Phase 0 Git safety: complete.
- Phase 1 audit: complete.
- No structural migration changes have been made yet.
- Awaiting confirmation before Phase 2.