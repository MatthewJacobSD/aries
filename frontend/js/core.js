(function () {
  "use strict";

  // API_URL/WS_URL come from js/config.js. Empty values mean same-origin
  // proxy; a page served from localhost falls back to the local backend.
  const config = window.AriesConfig || {};
  const isLocalPage =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const trimSlash = (value) => (value || "").replace(/\/+$/, "");
  const API_URL = trimSlash(
    config.API_URL || (isLocalPage ? config.LOCAL_API_URL || "http://localhost:8000" : "")
  );
  const WS_URL = config.WS_URL || (isLocalPage
    ? config.LOCAL_WS_URL || "ws://localhost:8000/ws"
    : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`);
  const ONBOARD_KEY = "aries_onboarding";
  const DRAFT_KEY = "aries_onboarding_draft";

  // One owner can hold a scroll lock without unlocking another owner's lock.
  const scrollLocks = new Set();
  let sessionPromise = null;

  /* ------------------------[API]------------------------ */
  async function api(endpoint, opts = {}) {
    try {
      // Let the browser set the multipart boundary for FormData uploads.
      const isFormData = typeof FormData !== "undefined" && opts.body instanceof FormData;
      const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "include",
        ...opts,
        headers: {
          ...(isFormData ? {} : { "Content-Type": "application/json" }),
          ...opts.headers,
        },
      });

      if (response.status === 401) {
        // Only protected pages should bounce on an expired/invalid session.
        // Login failures stay on the form so the user sees the error.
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
          message = data.detail || message;
          code = data.code || "";
        } catch {}
        const error = new Error(message);
        error.status = response.status;
        error.code = code;
        throw error;
      }

      if (response.status === 204) {return true;}
      return response.json();
    } catch (err) {
      if (err.status) {throw err;} // rethrow API errors
      return null; // network failure
    }
  }

  async function checkSession() {
    try {
      const res = await fetch(`${API_URL}/api/auth/me`, {
        credentials: "include",
      });
      if (res.ok) {return await res.json();}
    } catch {}
    return null;
  }

  /** Cache one backend session lookup per page load. */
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

  /**
   * Accept only same-origin page paths as a post-login destination. Auth pages
   * are rejected to avoid login -> login loops.
   */
  function safeNext(value) {
    if (!value || typeof value !== "string") {return null;}
    if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {return null;}
    try {
      const url = new URL(value, window.location.origin);
      if (url.origin !== window.location.origin) {return null;}
      const file = url.pathname.split("/").pop();
      if (["login.html", "register.html", "forgot-password.html", "reset-password.html"].includes(file)) {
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
    if (window.location.pathname.endsWith("/login.html")) {return;}
    window.location.replace(loginHref(next || currentLocation()));
  }

  /**
   * Gate protected static pages on the real backend session. The page shell is
   * hidden while the lookup runs; the backend remains the source of truth.
   */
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
        credentials: "include",
      });
    } catch {}
    localStorage.removeItem(ONBOARD_KEY);
    localStorage.removeItem(DRAFT_KEY);
    sessionPromise = Promise.resolve(null);
    window.location.href = "login.html";
  }

  /* ------------------------[Modal / Focus]------------------------ */
  const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const modalStack = [];

  const prefersReducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function focusableIn(container) {
    return Array.from(container.querySelectorAll(FOCUSABLE)).filter(
      (el) => !el.hidden && el.getAttribute("aria-hidden") !== "true"
    );
  }

  function openModal(overlay, options = {}) {
    if (modalStack.some((entry) => entry.overlay === overlay)) {
      return { close: () => closeModal(overlay) };
    }
    const entry = {
      overlay,
      previousFocus: document.activeElement,
      options,
    };
    modalStack.push(entry);

    overlay.setAttribute("role", options.role || "dialog");
    overlay.setAttribute("aria-modal", "true");
    if (options.labelledBy) {overlay.setAttribute("aria-labelledby", options.labelledBy);}
    overlay.style.display = "";
    overlay.classList.remove("open");

    if (!overlay.dataset.ariesBackdrop) {
      overlay.dataset.ariesBackdrop = "true";
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {closeModal(overlay, "backdrop");}
      });
    }

    requestAnimationFrame(() => {
      overlay.classList.add("open");
      const target = options.initialFocus || focusableIn(overlay)[0];
      if (target) {target.focus();}
    });

    return { close: () => closeModal(overlay) };
  }

  function closeModal(overlay, reason = "api") {
    const index = modalStack.findIndex((entry) => entry.overlay === overlay);
    if (index === -1) {return;}
    const [entry] = modalStack.splice(index, 1);
    overlay.classList.remove("open");

    const finalize = () => {
      // A rapid re-open cancels the pending hide/remove.
      if (modalStack.some((entry) => entry.overlay === overlay)) {return;}
      overlay.style.display = "none";
      if (entry.options.removeOnClose && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      const previous = entry.previousFocus;
      if (previous && previous.isConnected && typeof previous.focus === "function") {
        previous.focus();
      }
      if (entry.options.onClosed) {entry.options.onClosed(reason);}
    };

    if (prefersReducedMotion()) {finalize();}
    else {setTimeout(finalize, 180);}

    if (reason === "escape" || reason === "backdrop") {
      if (entry.options.onDismiss) {entry.options.onDismiss(reason);}
    }
  }

  document.addEventListener("keydown", (event) => {
    const top = modalStack[modalStack.length - 1];
    if (!top) {return;}

    if (event.key === "Escape") {
      event.preventDefault();
      closeModal(top.overlay, "escape");
      return;
    }
    if (event.key !== "Tab") {return;}

    const items = focusableIn(top.overlay);
    if (!items.length) {event.preventDefault(); return;}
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
        if (settled) {return;}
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
        onDismiss: () => finish(false),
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
    overlay.className = `modal-overlay aries-toast-overlay ${
      isError ? "toast-error-overlay" : "toast-success-overlay"
    }`;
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
      if (closed) {return;}
      closed = true;
      if (timer) {clearTimeout(timer);}
      if (isError) {
        closeModal(overlay);
      } else {
        overlay.classList.remove("open");
        setTimeout(() => overlay.remove(), prefersReducedMotion() ? 0 : 180);
      }
    };

    dismiss.addEventListener("click", close);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {close();}
    });

    if (isError) {
      openModal(overlay, { initialFocus: dismiss, onDismiss: close });
    } else {
      requestAnimationFrame(() => overlay.classList.add("open"));
    }
    if (duration > 0) {timer = setTimeout(close, duration);}

    // Keep the stack short without wiping unrelated toasts.
    while (root.children.length > 3) {
      const oldest = root.firstElementChild;
      if (oldest.classList.contains("toast-error-overlay")) {
        closeModal(oldest);
        setTimeout(() => oldest.remove(), prefersReducedMotion() ? 0 : 200);
      } else {oldest.remove();}
    }

    return { close };
  }

  /* ------------------------[Helpers]------------------------ */
  function formatNum(n) {
    if (n === undefined || n === null) {return "0";}
    return Number(n).toLocaleString("en-US", { minimumFractionDigits: 0 });
  }

  function escapeHtml(str) {
    if (!str) {return "";}
    const div = document.createElement("div");
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }

  function getParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function setScrollLock(owner, locked) {
    if (locked) {scrollLocks.add(owner);}
    else {scrollLocks.delete(owner);}
    document.body.style.overflow = scrollLocks.size ? "hidden" : "";
  }

  function isCompactViewport() {
    return window.matchMedia("(max-width: 800px)").matches;
  }

  function toggleSiteNav(button) {
    const nav = button.parentElement?.querySelector("nav.primary") || document.querySelector("nav.primary");
    const isOpen = button.classList.toggle("open");
    if (nav) {nav.classList.toggle("open", isOpen);}
    button.setAttribute("aria-expanded", String(isOpen));
  }

  /* ------------------------[Shared root navigation]------------------------ */
  const FEATURE_NAV = [
    { label: "Integration", file: "integration.html", description: "Connect external tools." },
    { label: "Tasks", file: "tasks.html", description: "Plan and track work." },
    { label: "Clients", file: "clients.html", description: "Manage client workspaces." },
    { label: "Revenue", file: "revenue.html", description: "Review invoices and payouts." },
    { label: "Campaigns", file: "campaigns.html", description: "Organise campaign work." },
  ];

  const PRODUCT_NAV = [
    { label: "Platform", anchor: "platform" },
    { label: "How it works", anchor: "how" },
    { label: "Trust", anchor: "trust" },
    { label: "Partners", anchor: "partners" },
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

  /**
   * Return setup items an account has not completed. Read-only on purpose:
   * the user decides what to change when they open the setup page.
   */
  function setupSuggestions(user) {
    const reviewHref = (focus) =>
      `onboarding.html?review=1${focus ? `&focus=${encodeURIComponent(focus)}` : ""}`;

    if (!user.onboarding_completed) {
      return [{
        title: "Finish first-time setup",
        detail: "Choose the options that shape your Aries workspace.",
        href: "onboarding.html",
      }];
    }

    const suggestions = [];
    if (!user.onboarding_role) {
      suggestions.push({
        title: "Choose your role",
        detail: "Tell Aries how you plan to use the workspace.",
        href: reviewHref("role"),
      });
    }
    if (!user.onboarding_workspace) {
      suggestions.push({
        title: "Name your workspace",
        detail: "Give this desk a name your team will recognize.",
        href: reviewHref("workspace"),
      });
    }
    if (!Array.isArray(user.onboarding_platforms) || user.onboarding_platforms.length === 0) {
      suggestions.push({
        title: "Add your channels",
        detail: "Mark the channels you already use today.",
        href: reviewHref("platforms"),
      });
    }
    if (!user.onboarding_team) {
      suggestions.push({
        title: "Set your team size",
        detail: "Help Aries keep your starting desk simple.",
        href: reviewHref("team"),
      });
    }
    return suggestions;
  }

  function renderNotificationBell(user) {
    const suggestions = setupSuggestions(user);
    const count = suggestions.length;
    const items = count
      ? suggestions.map((item) => `
          <a class="nav-notification-item" href="${item.href}">
            <strong>${escapeHtml(item.title)}</strong>
            <span>${escapeHtml(item.detail)}</span>
          </a>`).join("")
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
    if (!nav) {return;}

    const file = currentPageFile();
    const homeFile = file === "" || file === "index.html";
    const home = (href) => (homeFile ? href : `index.html${href}`);
    const current = (name) => (file === name ? ' aria-current="page"' : "");

    const productItems = PRODUCT_NAV.map((item) =>
      navItem(item, home(`#${item.anchor}`), file)
    ).join("");

    const featureItems = FEATURE_NAV.map((item) =>
      navItem(item, item.file, file, true)
    ).join("");

    const notifications = user ? renderNotificationBell(user) : "";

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
                  ? `<span class="role-badge">${escapeHtml(
                      user.role.charAt(0).toUpperCase() + user.role.slice(1)
                    )}</span>`
                  : ""
              }
            </div>
            ${navItem({ label: "Profile", file: "profile.html" }, "profile.html", file)}
            ${navItem({ label: "Settings", file: "settings.html" }, "settings.html", file)}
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
      ${notifications}
      ${account}
    `;
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-sign-out]");
    if (!button) {return;}
    event.preventDefault();
    signOut();
  });

  /* Root dropdowns use delegation so the shared nav renderer can replace them. */
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)");

  const setDropdownOpen = (dropdown, open) => {
    dropdown.classList.toggle("open", open);
    dropdown
      .querySelector(".nav-dropdown-trigger")
      ?.setAttribute("aria-expanded", String(open));
  };

  const closeDropdowns = (except = null) => {
    document.querySelectorAll("[data-nav-dropdown]").forEach((dropdown) => {
      if (dropdown !== except) {setDropdownOpen(dropdown, false);}
    });
  };

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest?.(".nav-dropdown-trigger");
    if (trigger && trigger.tagName === "BUTTON") {
      event.stopPropagation();
      const dropdown = trigger.closest("[data-nav-dropdown]");
      if (!dropdown) {return;}
      const wasOpen = dropdown.classList.contains("open");
      closeDropdowns(dropdown);
      setDropdownOpen(dropdown, !wasOpen);
      return;
    }

    if (event.target.closest?.(".nav-account-trigger")) {
      closeDropdowns();
      return;
    }

    if (event.target.closest?.(".nav-dropdown-menu a")) {
      closeDropdowns();
      return;
    }

    if (!event.target.closest?.("[data-nav-dropdown]")) {
      closeDropdowns();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") {return;}
    const openDropdown = document.querySelector("[data-nav-dropdown].open");
    if (!openDropdown) {return;}
    const focusWasInside = openDropdown.contains(document.activeElement);
    closeDropdowns();
    if (focusWasInside) {
      openDropdown.querySelector(".nav-dropdown-trigger")?.focus();
    }
  });

  document.addEventListener("focusin", (event) => {
    if (!event.target.matches?.(":focus-visible")) {return;}
    const dropdown = event.target.closest?.("[data-nav-dropdown]");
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
      const dropdown = event.target.closest?.("[data-nav-dropdown]");
      if (!dropdown) {return;}
      closeDropdowns(dropdown);
      setDropdownOpen(dropdown, true);
    });

    document.addEventListener("pointerout", (event) => {
      const dropdown = event.target.closest?.("[data-nav-dropdown]");
      if (!dropdown) {return;}
      if (event.relatedTarget && dropdown.contains(event.relatedTarget)) {return;}
      setDropdownOpen(dropdown, false);
    });
  }

  /* ------------------------[Shared account sidebar]------------------------ */
  const ACCOUNT_NAV = [
    { label: "Overview", file: "dashboard.html" },
    { label: "Profile", file: "profile.html" },
    { label: "Desk Room", file: "desk.html" },
    { label: "Settings", file: "settings.html" },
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
    if (!side) {return;}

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
    if (!toggle || !side) {return;}

    accountDrawerReturnFocus = document.activeElement;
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
    if (event.target.closest?.(".account-drawer-toggle")) {
      isAccountDrawerOpen() ? closeAccountDrawer() : openAccountDrawer();
      return;
    }
    if (event.target.closest?.(".dash-side-close")) {
      closeAccountDrawer(true);
      return;
    }
    if (isAccountDrawerOpen() && event.target.closest?.("#account-side a") && isCompactViewport()) {
      closeAccountDrawer();
    }
  });

  document.addEventListener("keydown", (event) => {
    const side = document.getElementById("account-side");
    if (!isAccountDrawerOpen() || !side) {return;}

    if (event.key === "Escape") {
      event.preventDefault();
      closeAccountDrawer(true);
      return;
    }

    if (event.key !== "Tab") {return;}
    const focusables = Array.from(side.querySelectorAll("a[href], button:not([disabled])"))
      .filter((node) => node.getClientRects().length);
    if (!focusables.length) {return;}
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
    if (!isCompactViewport() && isAccountDrawerOpen()) {closeAccountDrawer();}
  });

  /* ------------------------[Public API]------------------------ */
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
    renderAccountSidebar,
  };

  // Protected pages opt in with data-protected="true" on <body>.
  window.Aries.protectPage();
})();
