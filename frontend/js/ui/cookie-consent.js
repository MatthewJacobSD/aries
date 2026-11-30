"use strict";
// Cookie consent banner — ready for future analytics
(function () {
  "use strict";
  const CONSENT_KEY = "aries_cookie_consent";
  function getConsent() {
    try {
      return JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    } catch {
      return null;
    }
  }
  function setConsent(value) {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
  }
  function showBanner() {
    const banner = document.createElement("div");
    banner.id = "cookie-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cookie consent");
    banner.style.cssText =
      "position:fixed;bottom:0;left:0;right:0;z-index:9999;" +
      "background:var(--panel);border-top:1px solid rgba(var(--cream-rgb),0.12);" +
      "padding:1rem 1.5rem;display:flex;flex-wrap:wrap;align-items:center;" +
      "justify-content:space-between;gap:1rem;font-family:Inter,sans-serif;" +
      "font-size:0.78rem;color:rgba(var(--cream-rgb),0.85);";
    banner.innerHTML =
      '<div style="flex:1;min-width:200px;">' +
      "Aries uses only essential cookies for authentication. " +
      "No analytics or tracking cookies are used. " +
      '<a href="cookies.html" style="color:var(--gold);">Cookie Policy</a>' +
      "</div>" +
      '<div style="display:flex;gap:0.5rem;flex-shrink:0;">' +
      '<button id="cookie-accept" style="background:var(--gold);color:var(--ink);border:none;' +
      'padding:0.5rem 1rem;cursor:pointer;font-size:0.72rem;font-weight:600;">' +
      "Accept" +
      "</button>" +
      '<button id="cookie-reject" style="background:transparent;color:rgba(var(--cream-rgb),0.62);' +
      "border:1px solid rgba(var(--cream-rgb),0.12);padding:0.5rem 1rem;cursor:pointer;" +
      'font-size:0.72rem;">' +
      "Reject non-essential" +
      "</button>" +
      "</div>";
    document.body.appendChild(banner);
    document.getElementById("cookie-accept")?.addEventListener("click", () => {
      setConsent({necessary: true, analytics: true, marketing: true, timestamp: Date.now()});
      banner.remove();
    });
    document.getElementById("cookie-reject")?.addEventListener("click", () => {
      setConsent({necessary: true, analytics: false, marketing: false, timestamp: Date.now()});
      banner.remove();
    });
  }
  // Only show banner if consent hasn't been given
  if (!getConsent()) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", showBanner);
    } else {
      showBanner();
    }
  }
})();
//# sourceMappingURL=cookie-consent.js.map
