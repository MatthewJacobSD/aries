# Aries Frontend JavaScript Architecture

**Status:** Phase 2 JavaScript modernisation in progress.  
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
│   ├── demo/          Marketing-page demo viewport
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

## Script loading

Pages load scripts in this order:

1. `js/core/theme.js`
2. `js/config/config.js`
3. `js/core/core.js`
4. Page-specific feature scripts
5. `js/ui/main.js`
6. `js/ui/cookie-consent.js`

## Verification

- All JavaScript files pass `node --check`.
- HTML script references point to the new folder structure.
- Backend test suite remains the source of backend verification.