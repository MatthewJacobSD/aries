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
    {label: "Organisations", file: "organisations.html", description: "Manage agencies and members."},
    {label: "Buy & Sell", file: "marketplace.html", description: "Trade across agencies."}
  ];

  const PRODUCT_NAV = [
    {label: "Platform", anchor: "platform"},
    {label: "How it works", anchor: "how"},
    {label: "Trust", anchor: "trust"},
    {label: "Partners", anchor: "partners"}
  ];

  interface NavItem {
    label: string;
    file?: string;
    description?: string;
    anchor?: string;
  }

  interface SetupSuggestion {
    title: string;
    detail: string;
    href: string;
  }

  function currentPageFile() {
    return window.location.pathname.split("/").pop() || "index.html";
  }

  function navItem(item: NavItem, href: string, file: string, withDescription = false) {
    const active = file === item.file ? ' aria-current="page"' : "";
    const description = withDescription
      ? `<span class="nav-item-desc">${escapeHtml(item.description)}</span>`
      : "";
    return `<a href="${href}"${active}><span class="nav-item-label">${escapeHtml(item.label)}</span>${description}</a>`;
  }

  const THEME_ICONS = {
    dark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" /></svg>`,
    light: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></svg>`
  } as const;

  type ThemeName = keyof typeof THEME_ICONS;

  function activeTheme(): ThemeName {
    return window.AriesTheme.get() === "light" ? "light" : "dark";
  }

  function targetTheme(current: ThemeName): ThemeName {
    return current === "dark" ? "light" : "dark";
  }

  function themeToggleMarkup(): string {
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

  function syncThemeToggle(button: HTMLButtonElement): void {
    const target = targetTheme(activeTheme());
    const label = `Switch to ${target} theme`;
    button.setAttribute("data-theme-target", target);
    button.setAttribute("aria-label", label);
    button.title = label;
    const icon = button.querySelector<HTMLElement>(".nav-theme-icon");
    if (icon) {
      icon.innerHTML = THEME_ICONS[target];
    }
    const text = button.querySelector<HTMLElement>(".nav-theme-label");
    if (text) {
      text.textContent = target === "light" ? "Light" : "Dark";
    }
  }

  /**
   * Return setup items an account has not completed. Read-only on purpose:
   * the user decides what to change when they open the setup page.
   */
  function setupSuggestions(user: AriesUser): SetupSuggestion[] {
    const reviewHref = (focus: string) =>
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

    const suggestions: SetupSuggestion[] = [];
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

  function renderNotificationBell(user: AriesUser) {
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
  function renderSiteNav(user: AriesUser | null) {
    const nav = document.getElementById("primary-nav");
    if (!nav) {
      return;
    }

    const file = currentPageFile();
    const homeFile = file === "" || file === "index.html";
    const home = (href: string) => (homeFile ? href : `index.html${href}`);
    const current = (name: string) => (file === name ? ' aria-current="page"' : "");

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
                  ? `<span class="role-badge">${escapeHtml(
                      user.role.charAt(0).toUpperCase() + user.role.slice(1)
                    )}</span>`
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

  async function loadOrgSwitcher(user: AriesUser): Promise<void> {
    const dropdown = document.querySelector<HTMLElement>("[data-org-switcher]");
    const menu = document.getElementById("org-switcher-menu");
    const label = document.getElementById("org-switcher-label");
    if (!dropdown || !menu || !window.Aries?.api) {
      return;
    }
    try {
      const orgs = (await window.Aries.api("/api/organisations")) as Record<string, unknown>[];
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
            (org: any) => `<button type="button" class="nav-notification-item" data-org-activate="${escapeHtml(org.id)}">
              <strong>${escapeHtml(org.name)}</strong>
              <span>${escapeHtml(org.role)}</span>
            </button>`
          )
          .join("")}
        <a class="nav-notifications-footer" href="organisations.html">Manage organisations</a>
        <a class="nav-notifications-footer" href="marketplace.html">Buy &amp; sell</a>
      `;
      menu.querySelectorAll<HTMLButtonElement>("[data-org-activate]").forEach((button) => {
        button.addEventListener("click", async () => {
          try {
            await window.Aries.api(`/api/organisations/${encodeURIComponent(button.dataset.orgActivate || "")}/activate`, {method: "POST"});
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

  document.addEventListener("click", (event: MouseEvent) => {
    const target = event.target as Element | null;
    const button = target?.closest?.("[data-sign-out]");
    if (!button) {
      return;
    }
    event.preventDefault();
    window.Aries?.signOut?.();
  });

  /* Guests can switch themes from the shared header; the choice persists. */
  document.addEventListener("click", (event: MouseEvent) => {
    const target = event.target as Element | null;
    const toggle = target?.closest?.("[data-theme-toggle]");
    if (!toggle) {
      return;
    }
    event.preventDefault();
    window.AriesTheme.apply(targetTheme(activeTheme()));
    document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]").forEach(syncThemeToggle);
  });

  /* Root dropdowns use delegation so the shared nav renderer can replace them. */
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)");

  const setDropdownOpen = (dropdown: HTMLElement, open: boolean) => {
    dropdown.classList.toggle("open", open);
    dropdown.querySelector(".nav-dropdown-trigger")?.setAttribute("aria-expanded", String(open));
  };

  const closeDropdowns = (except: Element | null = null) => {
    document.querySelectorAll<HTMLElement>("[data-nav-dropdown]").forEach((dropdown) => {
      if (dropdown !== except) {
        setDropdownOpen(dropdown, false);
      }
    });
  };

  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const trigger = target?.closest?.(".nav-dropdown-trigger");
    if (trigger && trigger.tagName === "BUTTON") {
      event.stopPropagation();
      const dropdown = trigger.closest<HTMLElement>("[data-nav-dropdown]");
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

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }
    const openDropdown = document.querySelector<HTMLElement>("[data-nav-dropdown].open");
    if (!openDropdown) {
      return;
    }
    const focusWasInside = openDropdown.contains(document.activeElement);
    closeDropdowns();
    if (focusWasInside) {
      openDropdown.querySelector<HTMLElement>(".nav-dropdown-trigger")?.focus();
    }
  });

  document.addEventListener("focusin", (event) => {
    const target = event.target as Element | null;
    if (!target?.matches?.(":focus-visible")) {
      return;
    }
    const dropdown = target.closest<HTMLElement>("[data-nav-dropdown]");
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
      const target = event.target as Element | null;
      const dropdown = target?.closest<HTMLElement>("[data-nav-dropdown]");
      if (!dropdown) {
        return;
      }
      closeDropdowns(dropdown);
      setDropdownOpen(dropdown, true);
    });

    document.addEventListener("pointerout", (event) => {
      const target = event.target as Element | null;
      const dropdown = target?.closest<HTMLElement>("[data-nav-dropdown]");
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

  let accountOverlay: HTMLDivElement | null = null;
  let accountDrawerReturnFocus: HTMLElement | null = null;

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
    requestAnimationFrame(() => side.querySelector<HTMLElement>("a, button")?.focus());
  }

  /* Delegated so re-rendering the sidebar never duplicates handlers. */
  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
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
    const focusables = Array.from(
      side.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")
    ).filter((node) => node.getClientRects().length);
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
