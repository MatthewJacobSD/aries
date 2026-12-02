"use strict";
/* Reusable Aries wordmark for the static frontend.
 *
 * The visual logo is the PNG asset at assets/brand/aries-logo.png. The inline <img>
 * inside <aries-logo> is the no-JavaScript fallback and is replaced by the
 * same image (or a monochrome mask) when the component upgrades.
 *
 * Usage as a vanilla component:
 *   <aries-logo class="aries-logo--site" src="assets/brand/aries-logo.png">
 *     <img src="assets/brand/aries-logo.png" alt="Aries" />
 *   </aries-logo>
 *
 * Usage from JavaScript (returns markup):
 *   window.AriesLogo({ className: "aries-logo--site" });
 *   window.AriesLogo({ className: "aries-logo--mono", monochrome: true });
 */
(function () {
  "use strict";
  const DEFAULT_SRC = "assets/brand/aries-logo.png";
  function escapeAttr(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  function AriesLogo(options = {}) {
    const config = options || {};
    const className = config.className || "";
    const src = config.src || DEFAULT_SRC;
    const alt = config.alt === null || config.alt === undefined ? "Aries" : config.alt;
    const monochrome = Boolean(config.monochrome);
    const classes = `aries-logo${className ? ` ${className}` : ""}${monochrome ? " aries-logo--mono" : ""}`;
    if (monochrome) {
      return `<span class="${escapeAttr(classes)}" role="img" aria-label="${escapeAttr(alt)}"></span>`;
    }
    return `<img class="${escapeAttr(classes)}" src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" />`;
  }
  window.AriesLogo = AriesLogo;
  function AriesLogoElement() {
    return Reflect.construct(HTMLElement, [], this.constructor);
  }
  AriesLogoElement.prototype = Object.create(HTMLElement.prototype);
  AriesLogoElement.prototype.constructor = AriesLogoElement;
  AriesLogoElement.prototype.connectedCallback = function () {
    if (this.getAttribute("data-logo-rendered") === "true") {
      return;
    }
    const className = this.getAttribute("class") || "";
    const src = this.getAttribute("src") || DEFAULT_SRC;
    const alt = this.getAttribute("alt") || "Aries";
    const monochrome = this.hasAttribute("monochrome");
    try {
      this.innerHTML = AriesLogo({
        className,
        src,
        alt,
        monochrome
      });
      this.setAttribute("data-logo-rendered", "true");
    } catch {
      // Keep the inline <img> fallback if rendering fails.
    }
  };
  if (typeof customElements !== "undefined" && !customElements.get("aries-logo")) {
    customElements.define("aries-logo", AriesLogoElement);
  }
})();

"use strict";
(function () {
  "use strict";
  if (!window.AriesConfig) {
    window.AriesConfig = {
      API_URL: "",
      WS_URL: "",
      LOCAL_API_URL: "http://localhost:8000",
      LOCAL_WS_URL: "ws://localhost:8000/ws"
    };
  }
})();

"use strict";
(function () {
  "use strict";
  const config = window.AriesConfig || {};
  const isLocalPage =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const trimSlash = (value) => (value || "").replace(/\/+$/, "");
  const API_URL = trimSlash(
    config.API_URL || (isLocalPage ? config.LOCAL_API_URL || "http://localhost:8000" : "")
  );
  const WS_URL =
    config.WS_URL ||
    (isLocalPage
      ? config.LOCAL_WS_URL || "ws://localhost:8000/ws"
      : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`);
  const ONBOARD_KEY = "aries_onboarding";
  const DRAFT_KEY = "aries_onboarding_draft";
  let sessionPromise = null;
  async function api(endpoint, opts = {}) {
    try {
      const isFormData = typeof FormData !== "undefined" && opts.body instanceof FormData;
      const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "include",
        ...opts,
        headers: {
          ...(isFormData ? {} : {"Content-Type": "application/json"}),
          ...opts.headers
        }
      });
      if (response.status === 401) {
        if (document.body?.dataset.protected === "true") {
          redirectToLogin(currentLocation());
        }
        return null;
      }
      if (!response.ok) {
        let message = "Request failed";
        let code = "";
        try {
          const data = await response.json();
          if (typeof data.detail === "string") {
            message = data.detail;
          } else if (Array.isArray(data.detail)) {
            message =
              data.detail
                .map((item) =>
                  typeof item === "string"
                    ? item
                    : item && typeof item.msg === "string"
                      ? item.msg
                      : ""
                )
                .filter(Boolean)
                .join("; ") || message;
          } else if (
            data.detail &&
            typeof data.detail === "object" &&
            typeof data.detail.message === "string"
          ) {
            message = data.detail.message;
          } else if (typeof data.message === "string") {
            message = data.message;
          }
          code = typeof data.code === "string" ? data.code : "";
        } catch {}
        const error = new Error(message);
        error.status = response.status;
        error.code = code;
        throw error;
      }
      if (response.status === 204) {
        return true;
      }
      return await response.json();
    } catch (err) {
      const error = err;
      if (error && error.status) {
        throw error;
      }
      return null;
    }
  }
  async function checkSession() {
    try {
      const res = await fetch(`${API_URL}/api/auth/me`, {
        credentials: "include"
      });
      if (res.ok) {
        const user = await res.json();
        return user && typeof user === "object" ? user : null;
      }
    } catch {}
    return null;
  }
  function getSession(options = {}) {
    if (options.refresh || !sessionPromise) {
      sessionPromise = checkSession();
    }
    return sessionPromise;
  }
  function currentLocation() {
    const value = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    return value.startsWith("/") && !value.startsWith("//") ? value : "dashboard.html";
  }
  function safeNext(value) {
    if (!value || typeof value !== "string") {
      return null;
    }
    if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
      return null;
    }
    try {
      const url = new URL(value, window.location.origin);
      if (url.origin !== window.location.origin) {
        return null;
      }
      const file = url.pathname.split("/").pop();
      if (
        ["login.html", "register.html", "forgot-password.html", "reset-password.html"].includes(
          file || ""
        )
      ) {
        return null;
      }
      return `${url.pathname}${url.search}${url.hash}` || null;
    } catch {
      return null;
    }
  }
  function loginHref(next) {
    const target = safeNext(next);
    return target ? `login.html?next=${encodeURIComponent(target)}` : "login.html";
  }
  function redirectToLogin(next) {
    if (window.location.pathname.endsWith("/login.html")) {
      return;
    }
    window.location.replace(loginHref(next || currentLocation()));
  }
  async function protectPage() {
    if (document.body?.dataset.protected !== "true") {
      return getSession();
    }
    document.body.classList.add("auth-checking");
    try {
      const user = await getSession();
      if (!user) {
        redirectToLogin(currentLocation());
        return null;
      }
      document.body.classList.remove("auth-checking");
      return user;
    } catch {
      redirectToLogin(currentLocation());
      return null;
    }
  }
  async function signOut() {
    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include"
      });
    } catch {}
    localStorage.removeItem(ONBOARD_KEY);
    localStorage.removeItem(DRAFT_KEY);
    sessionPromise = Promise.resolve(null);
    window.location.href = "login.html";
  }
  window.AriesServices = {
    API_URL,
    WS_URL,
    ONBOARD_KEY,
    DRAFT_KEY,
    api,
    checkSession,
    getSession,
    currentLocation,
    safeNext,
    loginHref,
    redirectToLogin,
    protectPage,
    signOut
  };
})();

"use strict";
(function () {
  "use strict";
  const scrollLocks = new Set();
  function formatNum(n) {
    if (n === undefined || n === null) {
      return "0";
    }
    return Number(n).toLocaleString("en-US", {minimumFractionDigits: 0});
  }
  function escapeHtml(str) {
    if (!str) {
      return "";
    }
    const div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
  }
  function getParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }
  function setScrollLock(owner, locked) {
    if (locked) {
      scrollLocks.add(owner);
    } else {
      scrollLocks.delete(owner);
    }
    document.body.style.overflow = scrollLocks.size ? "hidden" : "";
  }
  function isCompactViewport() {
    return window.matchMedia("(max-width: 800px)").matches;
  }
  function toggleSiteNav(button) {
    const nav =
      button.parentElement?.querySelector("nav.primary") || document.querySelector("nav.primary");
    const isOpen = button.classList.toggle("open");
    if (nav) {
      nav.classList.toggle("open", isOpen);
    }
    button.setAttribute("aria-expanded", String(isOpen));
  }
  /* Native <select> popups are drawn by the OS and cannot be themed. On desktop
       pointers the Aries menu replaces the popup; the native element stays in the
       DOM (id, value, form submission, page CSS) and remains the source of truth. */
  let menuEl = null;
  let openSelect = null;
  let activeIndex = -1;
  function usesAriesSelect(select) {
    return (
      !select.multiple &&
      select.size <= 1 &&
      !select.disabled &&
      !select.hasAttribute("data-native-select")
    );
  }
  function isCoarsePointer() {
    return window.matchMedia("(pointer: coarse)").matches;
  }
  function menuItems() {
    return menuEl ? Array.from(menuEl.querySelectorAll(".aries-select-option")) : [];
  }
  function ensureMenu() {
    if (!menuEl) {
      menuEl = document.createElement("div");
      menuEl.className = "aries-select-menu";
      menuEl.setAttribute("role", "listbox");
      menuEl.hidden = true;
      document.body.appendChild(menuEl);
    }
    return menuEl;
  }
  function placeMenu(select, menu) {
    const rect = select.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = rect.bottom + 6;
    const above = rect.top - height - 6;
    const top = below + height > window.innerHeight - 8 && above > 8 ? above : below;
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${top}px`;
    menu.style.minWidth = `${rect.width}px`;
  }
  function setActive(index) {
    const items = menuItems();
    if (!items.length) {
      return;
    }
    activeIndex = Math.max(0, Math.min(index, items.length - 1));
    items.forEach((item, i) => item.classList.toggle("is-active", i === activeIndex));
    items[activeIndex].scrollIntoView({block: "nearest"});
  }
  function closeAriesSelect() {
    if (!openSelect) {
      return;
    }
    if (menuEl) {
      menuEl.hidden = true;
    }
    openSelect = null;
    activeIndex = -1;
  }
  function openAriesSelect(select) {
    closeAriesSelect();
    const menu = ensureMenu();
    menu.textContent = "";
    Array.from(select.options).forEach((option, index) => {
      const item = document.createElement("div");
      item.className = "aries-select-option";
      item.setAttribute("role", "option");
      item.dataset.index = String(index);
      item.textContent = option.text;
      item.setAttribute("aria-selected", String(option.selected));
      if (option.selected) {
        item.classList.add("is-selected");
      }
      if (option.disabled) {
        item.setAttribute("aria-disabled", "true");
      }
      menu.appendChild(item);
    });
    menu.hidden = false;
    openSelect = select;
    placeMenu(select, menu);
    setActive(Math.max(select.selectedIndex, 0));
  }
  function chooseIndex(index) {
    const select = openSelect;
    if (!select) {
      return;
    }
    const option = select.options[index];
    closeAriesSelect();
    select.focus();
    if (!option || option.disabled || select.selectedIndex === index) {
      return;
    }
    select.selectedIndex = index;
    select.dispatchEvent(new Event("input", {bubbles: true}));
    select.dispatchEvent(new Event("change", {bubbles: true}));
  }
  document.addEventListener("mousedown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (menuEl && !menuEl.hidden && target && menuEl.contains(target)) {
      event.preventDefault();
      const item = target.closest(".aries-select-option");
      if (item && item.getAttribute("aria-disabled") !== "true") {
        chooseIndex(Number(item.dataset.index ?? -1));
      }
      return;
    }
    if (openSelect && target !== openSelect) {
      closeAriesSelect();
    }
    if (event.button !== 0 || isCoarsePointer()) {
      return;
    }
    const select = target?.closest("select");
    if (!(select instanceof HTMLSelectElement) || !usesAriesSelect(select)) {
      return;
    }
    event.preventDefault();
    select.focus();
    if (openSelect === select) {
      closeAriesSelect();
    } else {
      openAriesSelect(select);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (openSelect) {
      const count = menuItems().length;
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          setActive(activeIndex + 1);
          return;
        case "ArrowUp":
          event.preventDefault();
          setActive(activeIndex - 1);
          return;
        case "Home":
          event.preventDefault();
          setActive(0);
          return;
        case "End":
          event.preventDefault();
          setActive(count - 1);
          return;
        case "Enter":
        case " ":
          event.preventDefault();
          chooseIndex(activeIndex);
          return;
        case "Escape": {
          const select = openSelect;
          event.preventDefault();
          closeAriesSelect();
          select?.focus();
          return;
        }
        case "Tab":
          closeAriesSelect();
          return;
        default:
          return;
      }
    }
    const target = event.target instanceof Element ? event.target : null;
    const select = target?.closest("select");
    if (!(select instanceof HTMLSelectElement) || !usesAriesSelect(select)) {
      return;
    }
    if (["ArrowDown", "ArrowUp", " ", "Enter"].includes(event.key)) {
      event.preventDefault();
      openAriesSelect(select);
    }
  });
  window.addEventListener("resize", closeAriesSelect);
  window.addEventListener(
    "scroll",
    (event) => {
      if (!openSelect || !menuEl) {
        return;
      }
      if (event.target instanceof Node && menuEl.contains(event.target)) {
        return;
      }
      if (!openSelect.isConnected) {
        closeAriesSelect();
        return;
      }
      placeMenu(openSelect, menuEl);
    },
    true
  );
  window.AriesUtils = {
    scrollLocks,
    formatNum,
    escapeHtml,
    getParam,
    setScrollLock,
    isCompactViewport,
    toggleSiteNav
  };
})();

"use strict";
(function () {
  "use strict";
  const {escapeHtml, setScrollLock, isCompactViewport} = window.AriesUtils || {};
  /* ------------------------[Shared root navigation]------------------------ */
  const FEATURE_NAV = [
    {label: "Integration", file: "integration.html", description: "Connect external tools."},
    {label: "Tasks", file: "tasks.html", description: "Plan and track work."},
    {label: "Clients", file: "clients.html", description: "Manage client workspaces."},
    {label: "Revenue", file: "revenue.html", description: "Review invoices and payouts."},
    {label: "Campaigns", file: "campaigns.html", description: "Organise campaign work."},
    {
      label: "Organisations",
      file: "organisations.html",
      description: "Manage agencies and members."
    },
    {label: "Buy & Sell", file: "marketplace.html", description: "Trade across agencies."}
  ];
  const PRODUCT_NAV = [
    {label: "Platform", anchor: "platform"},
    {label: "How it works", anchor: "how"},
    {label: "Trust", anchor: "trust"},
    {label: "Partners", anchor: "partners"}
  ];
  function currentPageFile() {
    return window.location.pathname.split("/").pop() || "index.html";
  }
  function navItem(item, href, file, withDescription = false) {
    const active = file === item.file ? ' aria-current="page"' : "";
    const description = withDescription
      ? `<span class="nav-item-desc">${escapeHtml(item.description)}</span>`
      : "";
    return `<a href="${href}"${active}><span class="nav-item-label">${escapeHtml(item.label)}</span>${description}</a>`;
  }
  const THEME_ICONS = {
    dark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" /></svg>`,
    light: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></svg>`
  };
  function activeTheme() {
    return window.AriesTheme.get() === "light" ? "light" : "dark";
  }
  function targetTheme(current) {
    return current === "dark" ? "light" : "dark";
  }
  function themeToggleMarkup() {
    const current = activeTheme();
    const target = targetTheme(current);
    const label = `Switch to ${target} theme`;
    return `
      <button
        class="nav-theme-toggle"
        type="button"
        data-theme-toggle
        data-theme-target="${target}"
        aria-label="${label}"
        title="${label}"
      >
        <span class="nav-theme-icon" aria-hidden="true">${THEME_ICONS[target]}</span>
        <span class="nav-theme-label">${target === "light" ? "Light" : "Dark"}</span>
      </button>`;
  }
  function syncThemeToggle(button) {
    const target = targetTheme(activeTheme());
    const label = `Switch to ${target} theme`;
    button.setAttribute("data-theme-target", target);
    button.setAttribute("aria-label", label);
    button.title = label;
    const icon = button.querySelector(".nav-theme-icon");
    if (icon) {
      icon.innerHTML = THEME_ICONS[target];
    }
    const text = button.querySelector(".nav-theme-label");
    if (text) {
      text.textContent = target === "light" ? "Light" : "Dark";
    }
  }
  /**
   * Return setup items an account has not completed. Read-only on purpose:
   * the user decides what to change when they open the setup page.
   */
  function setupSuggestions(user) {
    const reviewHref = (focus) =>
      `onboarding.html?review=1${focus ? `&focus=${encodeURIComponent(focus)}` : ""}`;
    if (!user.onboarding_completed) {
      return [
        {
          title: "Finish first-time setup",
          detail: "Choose the options that shape your Aries workspace.",
          href: "onboarding.html"
        }
      ];
    }
    const suggestions = [];
    if (!user.onboarding_role) {
      suggestions.push({
        title: "Choose your role",
        detail: "Tell Aries how you plan to use the workspace.",
        href: reviewHref("role")
      });
    }
    if (!user.onboarding_workspace) {
      suggestions.push({
        title: "Name your workspace",
        detail: "Give this desk a name your team will recognize.",
        href: reviewHref("workspace")
      });
    }
    if (!Array.isArray(user.onboarding_platforms) || user.onboarding_platforms.length === 0) {
      suggestions.push({
        title: "Add your channels",
        detail: "Mark the channels you already use today.",
        href: reviewHref("platforms")
      });
    }
    if (!user.onboarding_team) {
      suggestions.push({
        title: "Set your team size",
        detail: "Help Aries keep your starting desk simple.",
        href: reviewHref("team")
      });
    }
    return suggestions;
  }
  function renderNotificationBell(user) {
    const suggestions = setupSuggestions(user);
    const count = suggestions.length;
    const items = count
      ? suggestions
          .map(
            (item) => `
          <a class="nav-notification-item" href="${item.href}">
            <strong>${escapeHtml(item.title)}</strong>
            <span>${escapeHtml(item.detail)}</span>
          </a>`
          )
          .join("")
      : `<p class="nav-notification-empty">Nothing is missing right now. Your setup choices are saved.</p>`;
    return `
      <div class="nav-dropdown nav-dropdown--notifications" data-nav-dropdown>
        <button
          class="nav-dropdown-trigger nav-bell-trigger"
          type="button"
          aria-label="Setup suggestions${count ? `, ${count} item${count === 1 ? "" : "s"}` : ""}"
          aria-haspopup="true"
          aria-expanded="false"
          aria-controls="setup-suggestions-menu"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
            <path d="M10 21h4" />
          </svg>
          ${count ? `<span class="nav-bell-badge" aria-hidden="true">${count}</span>` : ""}
        </button>
        <div class="nav-dropdown-menu nav-notifications-menu" id="setup-suggestions-menu" role="group" aria-label="Setup suggestions">
          <div class="nav-notifications-head">
            <span class="nav-notifications-kicker">Setup suggestions</span>
            <strong class="nav-notifications-title">${count ? `${count} item${count === 1 ? "" : "s"} to review` : "You're up to date"}</strong>
            <p class="nav-notifications-sub">${count ? "Things you haven't set up on this account yet." : "Your workspace setup is complete."}</p>
          </div>
          ${items}
          <a class="nav-notifications-footer" href="onboarding.html?review=1">Review setup</a>
        </div>
      </div>`;
  }
  /**
   * Build the root navigation from one shared definition. The caller supplies
   * the already-verified session user so authentication is never inferred here.
   */
  function renderSiteNav(user) {
    const nav = document.getElementById("primary-nav");
    if (!nav) {
      return;
    }
    const file = currentPageFile();
    const homeFile = file === "" || file === "index.html";
    const home = (href) => (homeFile ? href : `index.html${href}`);
    const current = (name) => (file === name ? ' aria-current="page"' : "");
    const productItems = PRODUCT_NAV.map((item) =>
      navItem(item, home(`#${item.anchor}`), file)
    ).join("");
    const featureItems = FEATURE_NAV.map((item) => navItem(item, item.file, file, true)).join("");
    const notifications = user ? renderNotificationBell(user) : "";
    const themeToggle = user ? "" : themeToggleMarkup();
    const account = user
      ? `
        <div class="nav-dropdown nav-dropdown--account" data-nav-dropdown>
          <div class="nav-account-trigger-row">
            <a
              class="nav-account-trigger"
              href="dashboard.html"
              id="account-trigger"
              ${current("dashboard.html")}
            >Dashboard</a>
            <button
              class="nav-dropdown-trigger nav-account-toggle"
              type="button"
              aria-label="Open account menu"
              aria-haspopup="true"
              aria-expanded="false"
              aria-controls="account-menu"
            ><span class="nav-chevron"></span></button>
          </div>
          <div class="nav-dropdown-menu nav-account-menu" id="account-menu" role="group" aria-label="Account">
            <div class="nav-account-identity">
              <span class="nav-account-name">${escapeHtml(user.full_name || user.email || "Account")}</span>
              ${
                user.role
                  ? `<span class="role-badge">${escapeHtml(user.role.charAt(0).toUpperCase() + user.role.slice(1))}</span>`
                  : ""
              }
            </div>
            ${navItem({label: "Profile", file: "profile.html"}, "profile.html", file)}
            ${navItem({label: "Settings", file: "settings.html"}, "settings.html", file)}
            <a href="#" data-sign-out><span class="nav-item-label">Sign out</span></a>
          </div>
        </div>`
      : `<a href="login.html" class="nav-sign-in">Sign in</a>`;
    nav.innerHTML = `
      <a href="index.html"${current("index.html") || (homeFile ? ' aria-current="page"' : "")}>Home</a>
      <a href="about.html"${current("about.html")}>About</a>
      <div class="nav-dropdown" data-nav-dropdown>
        <button
          class="nav-dropdown-trigger"
          type="button"
          id="product-trigger"
          aria-haspopup="true"
          aria-expanded="false"
          aria-controls="product-menu"
        >
          Product
          <span class="nav-chevron"></span>
        </button>
        <div class="nav-dropdown-menu" id="product-menu" role="group" aria-label="Product">
          ${productItems}
        </div>
      </div>
      <div class="nav-dropdown" data-nav-dropdown>
        <button
          class="nav-dropdown-trigger"
          type="button"
          id="workspace-trigger"
          aria-haspopup="true"
          aria-expanded="false"
          aria-controls="workspace-menu"
        >
          Workspace
          <span class="nav-chevron"></span>
        </button>
        <div class="nav-dropdown-menu nav-dropdown-menu--detailed" id="workspace-menu" role="group" aria-label="Workspace">
          ${featureItems}
        </div>
      </div>
      <div class="nav-dropdown" data-nav-dropdown data-org-switcher hidden>
        <button
          class="nav-dropdown-trigger"
          type="button"
          id="org-switcher-trigger"
          aria-haspopup="true"
          aria-expanded="false"
          aria-controls="org-switcher-menu"
        >
          <span id="org-switcher-label">Organisation</span>
          <span class="nav-chevron"></span>
        </button>
        <div class="nav-dropdown-menu" id="org-switcher-menu" role="group" aria-label="Organisations"></div>
      </div>
      ${themeToggle}
      ${notifications}
      ${account}
    `;
    if (user) {
      void loadOrgSwitcher(user);
    }
  }
  async function loadOrgSwitcher(user) {
    const dropdown = document.querySelector("[data-org-switcher]");
    const menu = document.getElementById("org-switcher-menu");
    const label = document.getElementById("org-switcher-label");
    if (!dropdown || !menu || !window.Aries?.api) {
      return;
    }
    try {
      const orgs = await window.Aries.api("/api/organisations");
      if (!Array.isArray(orgs) || orgs.length === 0) {
        return;
      }
      dropdown.hidden = false;
      const active = orgs.find((org) => org.id === user.default_org_id) || orgs[0];
      const activeName = typeof active?.name === "string" ? active.name : "Organisation";
      if (label) {
        label.textContent = activeName;
      }
      menu.innerHTML = `
        <div class="nav-notifications-head">
          <span class="nav-notifications-kicker">Working as</span>
          <strong class="nav-notifications-title">${escapeHtml(activeName)}</strong>
        </div>
        ${orgs
          .map(
            (
              org
            ) => `<button type="button" class="nav-notification-item" data-org-activate="${escapeHtml(org.id)}">
              <strong>${escapeHtml(org.name)}</strong>
              <span>${escapeHtml(org.role)}</span>
            </button>`
          )
          .join("")}
        <a class="nav-notifications-footer" href="organisations.html">Manage organisations</a>
        <a class="nav-notifications-footer" href="marketplace.html">Buy &amp; sell</a>
      `;
      menu.querySelectorAll("[data-org-activate]").forEach((button) => {
        button.addEventListener("click", async () => {
          try {
            await window.Aries.api(
              `/api/organisations/${encodeURIComponent(button.dataset.orgActivate || "")}/activate`,
              {method: "POST"}
            );
            window.location.reload();
          } catch {
            window.location.href = "organisations.html";
          }
        });
      });
    } catch {
      dropdown.hidden = true;
    }
  }
  document.addEventListener("click", (event) => {
    const target = event.target;
    const button = target?.closest?.("[data-sign-out]");
    if (!button) {
      return;
    }
    event.preventDefault();
    window.Aries?.signOut?.();
  });
  /* Guests can switch themes from the shared header; the choice persists. */
  document.addEventListener("click", (event) => {
    const target = event.target;
    const toggle = target?.closest?.("[data-theme-toggle]");
    if (!toggle) {
      return;
    }
    event.preventDefault();
    window.AriesTheme.apply(targetTheme(activeTheme()));
    document.querySelectorAll("[data-theme-toggle]").forEach(syncThemeToggle);
  });
  /* Root dropdowns use delegation so the shared nav renderer can replace them. */
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)");
  const setDropdownOpen = (dropdown, open) => {
    dropdown.classList.toggle("open", open);
    dropdown.querySelector(".nav-dropdown-trigger")?.setAttribute("aria-expanded", String(open));
  };
  const closeDropdowns = (except = null) => {
    document.querySelectorAll("[data-nav-dropdown]").forEach((dropdown) => {
      if (dropdown !== except) {
        setDropdownOpen(dropdown, false);
      }
    });
  };
  document.addEventListener("click", (event) => {
    const target = event.target;
    const trigger = target?.closest?.(".nav-dropdown-trigger");
    if (trigger && trigger.tagName === "BUTTON") {
      event.stopPropagation();
      const dropdown = trigger.closest("[data-nav-dropdown]");
      if (!dropdown) {
        return;
      }
      const wasOpen = dropdown.classList.contains("open");
      closeDropdowns(dropdown);
      setDropdownOpen(dropdown, !wasOpen);
      return;
    }
    if (target?.closest?.(".nav-account-trigger")) {
      closeDropdowns();
      return;
    }
    if (target?.closest?.(".nav-dropdown-menu a")) {
      closeDropdowns();
      return;
    }
    if (!target?.closest?.("[data-nav-dropdown]")) {
      closeDropdowns();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") {
      return;
    }
    const openDropdown = document.querySelector("[data-nav-dropdown].open");
    if (!openDropdown) {
      return;
    }
    const focusWasInside = openDropdown.contains(document.activeElement);
    closeDropdowns();
    if (focusWasInside) {
      openDropdown.querySelector(".nav-dropdown-trigger")?.focus();
    }
  });
  document.addEventListener("focusin", (event) => {
    const target = event.target;
    if (!target?.matches?.(":focus-visible")) {
      return;
    }
    const dropdown = target.closest("[data-nav-dropdown]");
    if (!dropdown) {
      closeDropdowns();
      return;
    }
    closeDropdowns(dropdown);
    setDropdownOpen(dropdown, true);
  });
  document.addEventListener("focusout", () => {
    requestAnimationFrame(() => {
      if (!document.activeElement?.closest?.("[data-nav-dropdown]")) {
        closeDropdowns();
      }
    });
  });
  if (canHover.matches) {
    document.addEventListener("pointerover", (event) => {
      const target = event.target;
      const dropdown = target?.closest("[data-nav-dropdown]");
      if (!dropdown) {
        return;
      }
      closeDropdowns(dropdown);
      setDropdownOpen(dropdown, true);
    });
    document.addEventListener("pointerout", (event) => {
      const target = event.target;
      const dropdown = target?.closest("[data-nav-dropdown]");
      if (!dropdown) {
        return;
      }
      if (event.relatedTarget instanceof Node && dropdown.contains(event.relatedTarget)) {
        return;
      }
      setDropdownOpen(dropdown, false);
    });
  }
  /* ------------------------[Shared account sidebar]------------------------ */
  const ACCOUNT_NAV = [
    {label: "Overview", file: "dashboard.html"},
    {label: "Profile", file: "profile.html"},
    {label: "Desk Room", file: "desk.html"},
    {label: "Settings", file: "settings.html"}
  ];
  let accountOverlay = null;
  let accountDrawerReturnFocus = null;
  /**
   * Account pages share one navigation model. The renderer only needs the
   * current file, so it adds no authentication check of its own; session.js
   * passes the already-verified session to the root nav separately.
   */
  function renderAccountSidebar(activeFile = currentPageFile()) {
    const side = document.getElementById("account-side");
    if (!side) {
      return;
    }
    const links = ACCOUNT_NAV.map((item) => {
      const active = item.file === activeFile;
      return `<a class="dash-nav-link${active ? " active" : ""}" href="${item.file}"${active ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a>`;
    }).join("");
    side.innerHTML = `
      <div class="mark">ARIES</div>
      <nav class="dash-nav account-nav" aria-label="Account navigation">
        ${links}
      </nav>
      <button class="dash-side-close" type="button" aria-label="Close account navigation">×</button>
    `;
  }
  function isAccountDrawerOpen() {
    return Boolean(document.querySelector(".account-drawer-toggle.open"));
  }
  function closeAccountDrawer(restoreFocus = false) {
    const toggle = document.querySelector(".account-drawer-toggle");
    const side = document.getElementById("account-side");
    toggle?.classList.remove("open");
    toggle?.setAttribute("aria-expanded", "false");
    side?.classList.remove("open");
    accountOverlay?.classList.remove("open");
    setScrollLock("account-nav", false);
    if (restoreFocus && isCompactViewport() && accountDrawerReturnFocus?.isConnected) {
      accountDrawerReturnFocus.focus();
    }
    accountDrawerReturnFocus = null;
  }
  function openAccountDrawer() {
    const toggle = document.querySelector(".account-drawer-toggle");
    const side = document.getElementById("account-side");
    if (!toggle || !side) {
      return;
    }
    accountDrawerReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!accountOverlay) {
      accountOverlay = document.createElement("div");
      accountOverlay.className = "mobile-nav-overlay account-nav-overlay";
      accountOverlay.addEventListener("click", () => closeAccountDrawer(true));
      document.body.appendChild(accountOverlay);
    }
    toggle.classList.add("open");
    toggle.setAttribute("aria-expanded", "true");
    side.classList.add("open");
    accountOverlay.classList.add("open");
    setScrollLock("account-nav", true);
    requestAnimationFrame(() => side.querySelector("a, button")?.focus());
  }
  /* Delegated so re-rendering the sidebar never duplicates handlers. */
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (target?.closest?.(".account-drawer-toggle")) {
      isAccountDrawerOpen() ? closeAccountDrawer() : openAccountDrawer();
      return;
    }
    if (target?.closest?.(".dash-side-close")) {
      closeAccountDrawer(true);
      return;
    }
    if (isAccountDrawerOpen() && target?.closest?.("#account-side a") && isCompactViewport()) {
      closeAccountDrawer();
    }
  });
  document.addEventListener("keydown", (event) => {
    const side = document.getElementById("account-side");
    if (!isAccountDrawerOpen() || !side) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeAccountDrawer(true);
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const focusables = Array.from(side.querySelectorAll("a[href], button:not([disabled])")).filter(
      (node) => node.getClientRects().length
    );
    if (!focusables.length) {
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const focusOutside = !side.contains(document.activeElement);
    if (event.shiftKey && (document.activeElement === first || focusOutside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || focusOutside)) {
      event.preventDefault();
      first.focus();
    }
  });
  window.addEventListener("resize", () => {
    if (!isCompactViewport() && isAccountDrawerOpen()) {
      closeAccountDrawer();
    }
  });
  window.AriesNavigation = {
    renderSiteNav,
    renderAccountSidebar
  };
})();

"use strict";
(function () {
  "use strict";
  /* ------------------------[Modal / Focus]------------------------ */
  const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const modalStack = [];
  const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function focusableIn(container) {
    return Array.from(container.querySelectorAll(FOCUSABLE)).filter(
      (el) => !el.hidden && el.getAttribute("aria-hidden") !== "true"
    );
  }
  function openModal(overlay, options = {}) {
    if (modalStack.some((entry) => entry.overlay === overlay)) {
      return {close: () => closeModal(overlay)};
    }
    const entry = {
      overlay,
      previousFocus: document.activeElement,
      options
    };
    modalStack.push(entry);
    overlay.setAttribute("role", options.role || "dialog");
    overlay.setAttribute("aria-modal", "true");
    if (options.labelledBy) {
      overlay.setAttribute("aria-labelledby", options.labelledBy);
    }
    overlay.style.display = "";
    overlay.classList.remove("open");
    if (!overlay.dataset.ariesBackdrop) {
      overlay.dataset.ariesBackdrop = "true";
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
          closeModal(overlay, "backdrop");
        }
      });
    }
    requestAnimationFrame(() => {
      overlay.classList.add("open");
      const target = options.initialFocus || focusableIn(overlay)[0];
      if (target) {
        target.focus();
      }
    });
    return {close: () => closeModal(overlay)};
  }
  function closeModal(overlay, reason = "api") {
    const index = modalStack.findIndex((entry) => entry.overlay === overlay);
    if (index === -1) {
      return;
    }
    const [entry] = modalStack.splice(index, 1);
    overlay.classList.remove("open");
    const finalize = () => {
      // A rapid re-open cancels the pending hide/remove.
      if (modalStack.some((existing) => existing.overlay === overlay)) {
        return;
      }
      overlay.style.display = "none";
      if (entry.options.removeOnClose && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      const previous = entry.previousFocus;
      if (previous && previous.isConnected && typeof previous.focus === "function") {
        previous.focus();
      }
      if (entry.options.onClosed) {
        entry.options.onClosed(reason);
      }
    };
    if (prefersReducedMotion()) {
      finalize();
    } else {
      setTimeout(finalize, 180);
    }
    if (reason === "escape" || reason === "backdrop") {
      if (entry.options.onDismiss) {
        entry.options.onDismiss(reason);
      }
    }
  }
  document.addEventListener("keydown", (event) => {
    const top = modalStack[modalStack.length - 1];
    if (!top) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal(top.overlay, "escape");
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const items = focusableIn(top.overlay);
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  function confirmDialog(title, message, options = {}) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "modal-overlay aries-confirm-overlay";
      const box = document.createElement("div");
      box.className = "modal";
      const head = document.createElement("div");
      head.className = "modal-head";
      const heading = document.createElement("h3");
      heading.id = `aries-confirm-${Date.now()}`;
      heading.textContent = String(title || "Are you sure?");
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "modal-close";
      dismiss.setAttribute("aria-label", "Close");
      dismiss.textContent = "×";
      head.append(heading, dismiss);
      const body = document.createElement("p");
      body.className = "toast-message";
      body.textContent = String(message || "");
      const actions = document.createElement("div");
      actions.className = "modal-actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "btn";
      cancel.textContent = options.cancelLabel || "Cancel";
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = options.danger ? "btn btn-danger" : "btn";
      accept.textContent = options.confirmLabel || "Confirm";
      actions.append(cancel, accept);
      box.append(head, body, actions);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      let settled = false;
      const finish = (value) => {
        if (settled) {
          return;
        }
        settled = true;
        closeModal(overlay);
        resolve(value);
      };
      dismiss.addEventListener("click", () => finish(false));
      cancel.addEventListener("click", () => finish(false));
      accept.addEventListener("click", () => finish(true));
      openModal(overlay, {
        initialFocus: cancel,
        labelledBy: heading.id,
        removeOnClose: true,
        onDismiss: () => finish(false)
      });
    });
  }
  /* ------------------------[Toast]------------------------ */
  function showToast(type, title, message, options = {}) {
    let root = document.getElementById("aries-toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "aries-toast-root";
      root.setAttribute("aria-live", "polite");
      root.setAttribute("aria-atomic", "false");
      document.body.appendChild(root);
    }
    const isError = type !== "ok";
    const duration = options.duration ?? (isError ? 0 : 1600);
    const overlay = document.createElement("div");
    overlay.className = `modal-overlay aries-toast-overlay ${isError ? "toast-error-overlay" : "toast-success-overlay"}`;
    const modal = document.createElement("div");
    modal.className = `modal aries-toast ${isError ? "toast-err" : "toast-ok"}`;
    const head = document.createElement("div");
    head.className = "modal-head";
    const heading = document.createElement("h3");
    heading.textContent = String(title ?? "");
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "modal-close";
    dismiss.setAttribute("aria-label", "Close");
    dismiss.textContent = "×";
    head.append(heading, dismiss);
    const body = document.createElement("p");
    body.className = "toast-message";
    body.textContent = String(message ?? "");
    modal.append(head, body);
    overlay.appendChild(modal);
    root.appendChild(overlay);
    let timer = null;
    let closed = false;
    const close = () => {
      if (closed) {
        return;
      }
      closed = true;
      if (timer) {
        clearTimeout(timer);
      }
      if (isError) {
        closeModal(overlay);
      } else {
        overlay.classList.remove("open");
        setTimeout(() => overlay.remove(), prefersReducedMotion() ? 0 : 180);
      }
    };
    dismiss.addEventListener("click", close);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        close();
      }
    });
    if (isError) {
      openModal(overlay, {initialFocus: dismiss, onDismiss: close});
    } else {
      requestAnimationFrame(() => overlay.classList.add("open"));
    }
    if (duration > 0) {
      timer = setTimeout(close, duration);
    }
    // Keep the stack short without wiping unrelated toasts.
    while (root.children.length > 3) {
      const oldest = root.firstElementChild;
      if (oldest.classList.contains("toast-error-overlay")) {
        closeModal(oldest);
        setTimeout(() => oldest.remove(), prefersReducedMotion() ? 0 : 200);
      } else {
        oldest.remove();
      }
    }
    return {close};
  }
  window.AriesModal = {
    showToast,
    openModal,
    closeModal,
    confirmDialog
  };
})();

"use strict";
(function () {
  "use strict";
  const {
    API_URL,
    WS_URL,
    ONBOARD_KEY,
    DRAFT_KEY,
    api,
    checkSession,
    getSession,
    currentLocation,
    safeNext,
    loginHref,
    redirectToLogin,
    protectPage,
    signOut
  } = window.AriesServices || {};
  const {formatNum, escapeHtml, getParam, setScrollLock, isCompactViewport, toggleSiteNav} =
    window.AriesUtils || {};
  const {renderSiteNav, renderAccountSidebar} = window.AriesNavigation || {};
  const {showToast, openModal, closeModal, confirmDialog} = window.AriesModal || {};
  window.Aries = {
    API_URL,
    WS_URL,
    ONBOARD_KEY,
    DRAFT_KEY,
    api,
    checkSession,
    getSession,
    protectPage,
    currentLocation,
    safeNext,
    loginHref,
    redirectToLogin,
    setScrollLock,
    isCompactViewport,
    signOut,
    showToast,
    openModal,
    closeModal,
    confirmDialog,
    formatNum,
    escapeHtml,
    getParam,
    toggleSiteNav,
    renderSiteNav,
    renderAccountSidebar
  };
  window.Aries.protectPage();
})();

"use strict";
(function () {
  "use strict";
  const {getSession, signOut, renderSiteNav, renderAccountSidebar} = window.Aries;
  async function initNav() {
    const user = await getSession();
    renderSiteNav(user);
    renderAccountSidebar();
  }
  initNav();
  window.AriesSession = {getSession, signOut};
})();

/**
 * Speed Insights initialization
 * Vercel Speed Insights for page performance tracking
 * @see https://vercel.com/docs/speed-insights
 *
 * This module initializes the Speed Insights queue and dynamically loads
 * the tracking script from the @vercel/speed-insights package.
 */
// Dummy export to make this a module (will be removed from bundle)
export const __moduleMarker = true;
(function () {
  "use strict";
  // Skip if running on the server
  if (typeof window === "undefined") {
    return;
  }
  /**
   * Initialize the Speed Insights queue
   * This sets up the window.si function that queues events before the library loads
   */
  function initQueue() {
    if (window.si) {
      return;
    }
    window.si = function (...params) {
      window.siq = window.siq || [];
      window.siq.push(params);
    };
  }
  /**
   * Dynamically inject the Speed Insights script
   */
  function injectScript() {
    // Check if already loaded
    if (window.sil) {
      return;
    }
    const isDev =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    // Create and append the script element
    const script = document.createElement("script");
    script.defer = true;
    // Use the debug script in development, production script otherwise
    if (isDev) {
      script.src = "https://va.vercel-scripts.com/v1/speed-insights/script.debug.js";
    } else {
      script.src = "/_vercel/speed-insights/script.js";
    }
    // Mark as loaded
    window.sil = true;
    // Insert before the first script tag or append to head
    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }
  // Initialize the queue first
  initQueue();
  // Load the script when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectScript);
  } else {
    injectScript();
  }
})();
