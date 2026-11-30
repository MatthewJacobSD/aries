"use strict";
(function () {
  "use strict";
  const STORAGE_KEY = "aries_theme";
  const THEMES = ["dark", "light"];
  function normalize(value) {
    return THEMES.includes(value || "") ? value : "dark";
  }
  function readStored() {
    try {
      return normalize(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      return "dark";
    }
  }
  function apply(theme) {
    const next = normalize(theme);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be blocked; the in-memory theme still applies for this page.
    }
    return next;
  }
  apply(readStored());
  window.AriesTheme = {
    get: () => normalize(document.documentElement.getAttribute("data-theme")),
    apply
  };
})();
//# sourceMappingURL=theme.js.map
