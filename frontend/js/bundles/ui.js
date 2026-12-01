"use strict";
(function () {
  "use strict";
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nav = document.querySelector("header.site");
  if (nav) {
    const updateNav = () => nav.classList.toggle("scrolled", window.scrollY > 24);
    updateNav();
    window.addEventListener("scroll", updateNav, {passive: true});
  }
  const motionImages = document.querySelectorAll(".hero img");
  const markReady = (img) => img.classList.add("is-ready");
  motionImages.forEach((img) => {
    if (img.complete && img.naturalWidth) {
      markReady(img);
    } else {
      img.addEventListener("load", () => markReady(img), {once: true});
      img.addEventListener("error", () => markReady(img), {once: true});
    }
  });
  if (!prefersReduced && motionImages.length) {
    let ticking = false;
    const onScroll = () => {
      if (ticking) {
        return;
      }
      ticking = true;
      requestAnimationFrame(() => {
        const vh = window.innerHeight;
        motionImages.forEach((img) => {
          const rect = img.getBoundingClientRect();
          if (rect.bottom < -80 || rect.top > vh + 80) {
            return;
          }
          const progress = (rect.top + rect.height / 2 - vh / 2) / vh;
          const shift = Math.max(-22, Math.min(22, progress * 36));
          img.style.setProperty("--parallax", `${shift.toFixed(2)}px`);
        });
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, {passive: true});
    window.addEventListener("resize", onScroll, {passive: true});
    onScroll();
  }
  const bridge = document.getElementById("heroBridge");
  if (bridge) {
    if (prefersReduced || !("IntersectionObserver" in window)) {
      bridge.classList.add("visible");
    } else {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) {
              return;
            }
            bridge.classList.add("visible");
            obs.unobserve(entry.target);
          });
        },
        {threshold: 0.35}
      );
      obs.observe(bridge);
    }
  }
  const revealEls = document.querySelectorAll(".reveal");
  if (prefersReduced || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("visible"));
  } else {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }
          const delay = parseInt(entry.target.getAttribute("data-delay") || "0", 10);
          setTimeout(() => entry.target.classList.add("visible"), delay);
          obs.unobserve(entry.target);
        });
      },
      {threshold: 0.12, rootMargin: "0px 0px -24px 0px"}
    );
    revealEls.forEach((el) => obs.observe(el));
  }
  const panel = document.getElementById("livePanel");
  if (!panel) {
    return;
  }
  const openBtn = document.getElementById("openChat");
  const support = window.AriesSupport?.mount(panel, {
    compact: true,
    onClose: () => {
      toggleChat(false);
      openBtn?.focus();
    }
  });
  const compactQuery = window.matchMedia("(max-width: 800px)");
  const updateScrollLock = () => {
    window.Aries.setScrollLock(
      "public-chat",
      panel.classList.contains("open") && compactQuery.matches
    );
  };
  const toggleChat = (open) => {
    panel.classList.toggle("open", open);
    panel.setAttribute("aria-hidden", open ? "false" : "true");
    openBtn?.setAttribute("aria-expanded", String(open));
    openBtn?.setAttribute(
      "aria-label",
      open ? "Close Aries Desk automated support" : "Open Aries Desk automated support"
    );
    updateScrollLock();
    if (open) {
      window.setTimeout(() => support?.focus(), 100);
    }
  };
  // A mounted panel must start closed even though .support-panel is a flex
  // container; without this reset, CSS precedence could leave it visible.
  toggleChat(false);
  openBtn?.addEventListener("click", () => toggleChat(!panel.classList.contains("open")));
  if (compactQuery.addEventListener) {
    compactQuery.addEventListener("change", updateScrollLock);
  } else {
    compactQuery.addListener?.(updateScrollLock);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panel.classList.contains("open")) {
      toggleChat(false);
      openBtn?.focus();
    }
  });
})();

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
