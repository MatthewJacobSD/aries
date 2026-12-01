# Aries Frontend JavaScript Architecture

**Status:** Phase 2 JavaScript modernisation in progress, with the static classic-script architecture retained.  
**Branch:** `feature/typescript-migration`

## Folder responsibilities

```text
frontend/js/
├── components/        Reusable UI components (logo)
├── config/            Runtime deployment configuration
├── core/
│   ├── services.js    API client and authentication/session services
│   ├── utils.js       Shared helpers and viewport utilities
│   ├── navigation.js  Root navigation and account sidebar
│   ├── modal.js       Modal, toast, and focus management
│   ├── theme.js       Early theme application
│   └── core.js        Public application facade
├── features/          Page/feature-specific behaviour
│   ├── auth/          Login, register, OAuth callback handling
│   ├── dashboard/     Dashboard panes and operations
│   ├── demo/          Public in-memory workspace sandbox
│   ├── detail/        Shared detail-page state helpers
│   ├── onboarding/    Onboarding flow
│   ├── realtime/      WebSocket client
│   ├── support/        Public Aries Desk and knowledge
│   └── workspace-assistant/  Authenticated workspace guide
└── ui/                Site-wide UI effects and consent banner
```

## Dependency boundaries

- `config` must not depend on any other frontend module.
- `core` may depend on `config`, but not on feature or UI modules.
- `components` may depend on `core` utilities only.
- `features/*` may depend on `core` and `components`, but not on other features' internal files.
- `ui` may depend on `core`, but not on feature internals.
- Feature modules must expose public entry points through their folder; other features must not import nested implementation files.
- No circular dependencies are permitted.
- Backend API contracts remain unchanged.

Because the frontend is a set of classic global-IIFE scripts rather than ES modules, the boundaries above are enforced mechanically in `frontend/eslint.config.js` with `no-restricted-properties` window allowlists per layer, `no-restricted-syntax` alias/computed-access bans, and `no-restricted-globals` for `globalThis`/`self`/`top`/`parent`. Generated bundles under `js/bundles/` are excluded from linting.

## Script loading

Pages load scripts in this order:

1. `js/core/theme.js` (in `<head>`, before the stylesheet to prevent theme flash)
2. `js/components/logo.js` (`defer`, resolved after parsing)
3. Body:
   - `js/config/config.js`
   - `js/core/services.js`
   - `js/core/utils.js`
   - `js/core/navigation.js`
   - page-specific: `js/features/dashboard/list-controller.js` on dashboard pages, `js/features/support/knowledge.js` → `js/features/workspace-assistant/workspace-assistant.js` → `js/features/detail/detail.js` on detail pages, etc.
   - `js/core/modal.js`
   - `js/core/core.js`
   - `js/core/session.js`
   - page features
   - `js/ui/main.js`
   - `js/ui/cookie-consent.js`

## Bundling / code splitting

- No bundler dependency is used; the architecture stays static and Vercel-compatible.
- `frontend/build/bundles.json` declares deterministic chunks.
- `npm run build:bundles` concatenates compiled IIFEs into `frontend/js/bundles/<name>.js` plus `frontend/js/bundles/manifest.json`.
- `npm run test:bundles` verifies bundle determinism, preserved `window.Aries*` assignments, no module syntax, and unchanged deployment config.

## Verification

- All JavaScript files pass `node --check`.
- HTML script references point to the new folder structure.
- Frontend static checks: `npm run test:static` (HTTP asset integrity, script-order contract, deployment invariants), `npm run test:a11y` (static accessibility markup checks).
- Browser-driven checks: `npm run test:e2e` (static suite plus optional browser layer that self-skips without Chromium).
- Bundle checks: `npm run test:bundles`.
- Reference checks: `npm run test:refs`.
- TypeScript source: `npm run typecheck`.
- JavaScript output: `npm run build`.
- Boundaries: `npm run lint`.
- Formatting: `npm run format:check`.
- Backend test suite remains the source of backend verification.
