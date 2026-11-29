(function () {
  "use strict";

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const nav = document.querySelector("header.site");
  if (nav) {
    const updateNav = () => nav.classList.toggle("scrolled", window.scrollY > 24);
    updateNav();
    window.addEventListener("scroll", updateNav, { passive: true });
  }

  const dropdowns = document.querySelectorAll(".nav-dropdown");
  dropdowns.forEach((dropdown) => {
    const trigger = dropdown.querySelector(".nav-dropdown-trigger");
    const menu = dropdown.querySelector(".nav-dropdown-menu");
    if (!trigger || !menu) {return;}

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dropdown.classList.contains("open");
      dropdowns.forEach((d) => {
        d.classList.remove("open");
        d.querySelector(".nav-dropdown-trigger")?.setAttribute("aria-expanded", "false");
      });
      if (!isOpen) {
        dropdown.classList.add("open");
        trigger.setAttribute("aria-expanded", "true");
      }
    });

    menu.addEventListener("click", (e) => {
      if (e.target.tagName === "A") {
        dropdown.classList.remove("open");
        trigger.setAttribute("aria-expanded", "false");
      }
    });
  });

  document.addEventListener("click", () => {
    dropdowns.forEach((d) => {
      d.classList.remove("open");
      d.querySelector(".nav-dropdown-trigger")?.setAttribute("aria-expanded", "false");
    });
  });

  const motionImages = document.querySelectorAll(".hero img");
  const markReady = (img) => img.classList.add("is-ready");
  motionImages.forEach((img) => {
    if (img.complete && img.naturalWidth) {markReady(img);}
    else {
      img.addEventListener("load", () => markReady(img), { once: true });
      img.addEventListener("error", () => markReady(img), { once: true });
    }
  });

  if (!prefersReduced && motionImages.length) {
    let ticking = false;
    const onScroll = () => {
      if (ticking) {return;}
      ticking = true;
      requestAnimationFrame(() => {
        const vh = window.innerHeight;
        motionImages.forEach((img) => {
          const rect = img.getBoundingClientRect();
          if (rect.bottom < -80 || rect.top > vh + 80) {return;}
          const progress = (rect.top + rect.height / 2 - vh / 2) / vh;
          const shift = Math.max(-22, Math.min(22, progress * 36));
          img.style.setProperty("--parallax", `${shift.toFixed(2)}px`);
        });
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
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
            if (!entry.isIntersecting) {return;}
            bridge.classList.add("visible");
            obs.unobserve(entry.target);
          });
        },
        { threshold: 0.35 }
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
          if (!entry.isIntersecting) {return;}
          const delay = parseInt(entry.target.getAttribute("data-delay") || "0", 10);
          setTimeout(() => entry.target.classList.add("visible"), delay);
          obs.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -24px 0px" }
    );
    revealEls.forEach((el) => obs.observe(el));
  }

  const panel = document.getElementById("livePanel");
  if (!panel) {return;}

  const openBtn = document.getElementById("openChat");
  const support = window.AriesSupport?.mount(panel, {
    compact: true,
    onClose: () => {
      toggleChat(false);
      openBtn?.focus();
    },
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