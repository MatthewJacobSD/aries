(function (): void {
  "use strict";

  const STORAGE_KEY = "aries_theme";
  const THEMES = ["dark", "light"];

  function normalize(value: string | null): string {
    return THEMES.includes(value || "") ? (value as string) : "dark";
  }

  function readStored(): string {
    try {
      return normalize(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      return "dark";
    }
  }

  function apply(theme: string): string {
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

  (window as any).AriesTheme = {
    get: () => normalize(document.documentElement.getAttribute("data-theme")),
    apply,
  };
})();