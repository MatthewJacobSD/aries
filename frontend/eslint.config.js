/**
 * ESLint flat config for the Aries static frontend.
 *
 * The classic global-IIFE architecture exposes script-level facades on
 * `window` (for example `window.Aries`, `window.AriesServices`, …). These rules
 * mechanically enforce the documented frontend dependency boundaries:
 *
 * - `window.<browser api>` access is allowlisted per layer.
 * - `Aries*` facades may only be read by the layers that own or legitimately
 *   consume them, as listed per override below.
 * - Aliases (`const x = window`) and computed access (`window["Aries"]`) are
 *   rejected so the boundary cannot be bypassed.
 * - `globalThis`, `self`, `top`, and `parent` are rejected as they can hide
 *   globals from the boundary.
 */
const BROWSER_WINDOW_PROPERTIES = [
  "addEventListener",
  "dispatchEvent",
  "innerHeight",
  "innerWidth",
  "location",
  "localStorage",
  "matchMedia",
  "scrollY",
  "setTimeout"
];

const restrictedWindow = (allowProperties, message) => ({
  "no-restricted-properties": [
    "error",
    {
      object: "window",
      allowProperties: [...BROWSER_WINDOW_PROPERTIES, ...allowProperties],
      message
    }
  ]
});

module.exports = [
  {
    ignores: ["js/bundles/**", "js/**/*.js.map", "tmp-exp/**"]
  },
  {
    files: ["js/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        window: "readonly",
        document: "readonly",
        localStorage: "readonly",
        console: "readonly",
        setTimeout: "readonly",
        matchMedia: "readonly",
        IntersectionObserver: "readonly",
        requestAnimationFrame: "readonly",
        JSON: "readonly",
        Math: "readonly",
        Date: "readonly",
        Object: "readonly",
        parseInt: "readonly",
        fetch: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        FormData: "readonly",
        CustomEvent: "readonly",
        Event: "readonly"
      }
    },
    rules: {
      "no-var": "error",
      "prefer-const": "error",
      "no-unused-vars": [
        "error",
        {
          args: "after-used",
          ignoreRestSiblings: true
        }
      ],

      eqeqeq: ["error", "always"],
      curly: ["error", "all"],
      "no-implicit-globals": "error",
      "no-global-assign": "error",
      "no-redeclare": "error",
      "no-shadow": "warn",

      "no-console": [
        "warn",
        {
          allow: ["warn", "error"]
        }
      ],

      "no-debugger": "error",
      "no-alert": "warn",
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",

      "no-throw-literal": "error",
      "no-return-await": "error",
      "no-unreachable": "error",
      "no-unexpected-multiline": "error",

      "consistent-return": "warn",
      "default-case-last": "error",
      "no-duplicate-case": "error",
      "no-fallthrough": "error",

      "array-callback-return": "error",
      "no-array-constructor": "error",
      "no-new-object": "error",
      "object-shorthand": "error",
      "prefer-template": "warn",
      "prefer-arrow-callback": "warn",

      "no-duplicate-imports": "error",
      "sort-imports": "off",

      "no-multi-spaces": "error",
      "no-trailing-spaces": "error",
      "spaced-comment": ["error", "always", {markers: ["/", "#"]}]
    }
  },
  {
    files: ["js/**/*.js"],
    rules: {
      "no-restricted-globals": ["error", "globalThis", "self", "top", "parent"],
      "no-restricted-syntax": [
        "error",
        {
          selector: "VariableDeclarator[init.name='window']",
          message:
            "Use the window object directly (for example window.Aries); aliases such as `const x = window` bypass boundary linting."
        },
        {
          selector: "MemberExpression[object.name='window'][computed=true]",
          message: "Use static window.X access; computed window.X access bypasses boundary linting."
        }
      ]
    }
  },
  {
    files: ["js/**/*.js"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          allowProperties: [...BROWSER_WINDOW_PROPERTIES],
          message:
            "window.{property} is not allowed in this layer. Allowed window properties: {allowed}."
        }
      ]
    }
  },
  {
    // Shared theme: writes the theme facade and reads browser storage.
    files: ["js/core/theme.js"],
    rules: restrictedWindow(
      ["AriesTheme"],
      "js/core/theme.js may use browser storage and expose window.AriesTheme."
    )
  },
  {
    // Shared modal: writes the modal facade and uses browser APIs only.
    files: ["js/core/modal.js"],
    rules: restrictedWindow(
      ["AriesModal"],
      "js/core/modal.js may expose window.AriesModal and use browser focus APIs."
    )
  },
  {
    // Shared services: reads config and exposes the Aries facade.
    files: ["js/core/services.js"],
    rules: restrictedWindow(
      ["AriesConfig", "AriesServices"],
      "js/core/services.js may read window.AriesConfig and expose window.AriesServices."
    )
  },
  {
    // Shared helpers: browser helpers and the AriesUtils facade.
    files: ["js/core/utils.js"],
    rules: restrictedWindow(
      ["AriesUtils"],
      "js/core/utils.js may use browser helpers and expose window.AriesUtils."
    )
  },
  {
    // Root navigation consumes shared helpers and the core facades, but must
    // not depend on feature or UI modules. The deferred sign-out read through
    // the Aries facade happens after core.js has loaded and stays internal to
    // the core layer; the theme facade drives the guest header toggle.
    files: ["js/core/navigation.js"],
    rules: restrictedWindow(
      ["Aries", "AriesTheme", "AriesUtils", "AriesNavigation"],
      "js/core/navigation.js may use browser helpers, the navigation and theme facades, and the deferred core Aries facade for post-load handlers."
    )
  },
  {
    // Public application facade.
    files: ["js/core/core.js"],
    rules: restrictedWindow(
      ["Aries", "AriesServices", "AriesUtils", "AriesNavigation", "AriesModal"],
      "js/core/core.js may use the core services it wires and expose window.Aries."
    )
  },
  {
    // Session state on top of the public facade.
    files: ["js/core/session.js"],
    rules: restrictedWindow(
      ["Aries", "AriesSession"],
      "js/core/session.js may use the public Aries facade and expose window.AriesSession."
    )
  },
  {
    // Speed Insights integration: Vercel analytics queue initialization.
    files: ["js/core/speed-insights.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module", // This file uses TypeScript module syntax
      globals: {
        window: "readonly",
        document: "readonly"
      }
    },
    rules: restrictedWindow(
      ["Aries", "si", "siq", "sil"],
      "js/core/speed-insights.js may use the Aries facade and expose window.si/siq/sil for Vercel Speed Insights."
    )
  },
  {
    // Reusable UI component.
    files: ["js/components/**/*.js"],
    rules: restrictedWindow(["AriesLogo"], "js/components/**/*.js may only use window.AriesLogo.")
  },
  {
    // Runtime deployment configuration.
    files: ["js/config/**/*.js"],
    rules: restrictedWindow(["AriesConfig"], "js/config/**/*.js may only use window.AriesConfig.")
  },
  {
    // Public feature facades.
    files: ["js/features/auth/**/*.js"],
    rules: restrictedWindow(
      ["Aries"],
      "js/features/auth/**/*.js may only use the core Aries facade."
    )
  },
  {
    // Dashboard may consume the core facade plus its own list controller and
    // the documented cross-feature live-update / workspace-assistant facades.
    files: ["js/features/dashboard/**/*.js"],
    rules: restrictedWindow(
      [
        "Aries",
        "AriesDashboardUI",
        "AriesListController",
        "AriesWS",
        "AriesWorkspaceAssistant",
        "loadTasksFilter"
      ],
      "js/features/dashboard/**/*.js may use the Aries facade, list controller, and documented live-update/workspace facades."
    )
  },
  {
    // Shared detail-page state helpers.
    files: ["js/features/detail/**/*.js"],
    rules: restrictedWindow(
      ["Aries", "AriesDetail"],
      "js/features/detail/**/*.js may use the Aries facade and expose AriesDetail."
    )
  },
  {
    // Onboarding flow.
    files: ["js/features/onboarding/**/*.js"],
    rules: restrictedWindow(
      ["Aries"],
      "js/features/onboarding/**/*.js may only use the core Aries facade."
    )
  },
  {
    // Realtime WebSocket client.
    files: ["js/features/realtime/**/*.js"],
    rules: restrictedWindow(
      ["Aries", "AriesWS"],
      "js/features/realtime/**/*.js may use the Aries facade and expose AriesWS."
    )
  },
  {
    // Public support desk and curated knowledge.
    files: ["js/features/support/**/*.js"],
    rules: restrictedWindow(
      ["AriesKnowledge", "AriesSupport"],
      "js/features/support/**/*.js may use the curated AriesKnowledge facade and expose AriesSupport."
    )
  },
  {
    // Authenticated workspace guide consumes the curated knowledge.
    files: ["js/features/workspace-assistant/**/*.js"],
    rules: restrictedWindow(
      ["Aries", "AriesKnowledge", "AriesWorkspaceAssistant"],
      "js/features/workspace-assistant/**/*.js may use the Aries facade, AriesKnowledge, and expose AriesWorkspaceAssistant."
    )
  },
  {
    // Site-wide UI effects.
    files: ["js/ui/main.js"],
    rules: restrictedWindow(
      ["Aries", "AriesSupport"],
      "js/ui/main.js may use browser helpers, the Aries facade, and the documented public chat support integration (window.AriesSupport)."
    )
  },
  {
    // Cookie consent has no Aries dependencies.
    files: ["js/ui/cookie-consent.js"],
    rules: restrictedWindow(
      [],
      "js/ui/cookie-consent.js must not access window.* Aries or browser APIs."
    )
  }
];
