(function (): void {
  "use strict";

  const scrollLocks = new Set<unknown>();

  function formatNum(n: unknown): string {
    if (n === undefined || n === null) {
      return "0";
    }
    return Number(n).toLocaleString("en-US", {minimumFractionDigits: 0});
  }

  function escapeHtml(str: unknown): string {
    if (!str) {
      return "";
    }
    const div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
  }

  function getParam(name: string): string | null {
    return new URLSearchParams(window.location.search).get(name);
  }

  function setScrollLock(owner: unknown, locked: boolean): void {
    if (locked) {
      scrollLocks.add(owner);
    } else {
      scrollLocks.delete(owner);
    }
    document.body.style.overflow = scrollLocks.size ? "hidden" : "";
  }

  function isCompactViewport(): boolean {
    return window.matchMedia("(max-width: 800px)").matches;
  }

  function toggleSiteNav(button: HTMLElement): void {
    const nav =
      button.parentElement?.querySelector("nav.primary") || document.querySelector("nav.primary");
    const isOpen = button.classList.toggle("open");
    if (nav) {
      nav.classList.toggle("open", isOpen);
    }
    button.setAttribute("aria-expanded", String(isOpen));
  }

  (window as any).AriesUtils = {
    scrollLocks,
    formatNum,
    escapeHtml,
    getParam,
    setScrollLock,
    isCompactViewport,
    toggleSiteNav
  };
})();
