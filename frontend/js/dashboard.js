(function () {
  "use strict";

  const { api, getSession, formatNum, escapeHtml, setScrollLock } = window.Aries;

  const showFilled = (pane) => {
    const empty = document.getElementById(`${pane}-empty`);
    const filled = document.getElementById(`${pane}-filled`);
    if (empty) {empty.style.display = "none";}
    if (filled) {filled.style.display = "";}
  };

  const showEmpty = (pane) => {
    const empty = document.getElementById(`${pane}-empty`);
    const filled = document.getElementById(`${pane}-filled`);
    if (empty) {empty.style.display = "";}
    if (filled) {filled.style.display = "none";}
  };

  const setPaneBusy = (id, busy) => {
    const pane = document.getElementById(`pane-${id}`);
    if (pane) {
      if (busy) {pane.setAttribute("aria-busy", "true");}
      else {pane.removeAttribute("aria-busy");}
    }
  };

  const SEARCH_DEBOUNCE_MS = 300;

  const PANE_LABELS = {
    overview: "Overview",
    revenue: "Revenue",
    creators: "Creators",
    campaigns: "Campaigns",
    tasks: "Tasks",
    clients: "Clients",
    devices: "Devices",
    automation: "Automations",
    integrations: "Integrations",
    settings: "Settings",
  };

  const setWorkspaceContext = (id) => {
    if (!PANE_LABELS[id]) {return;}
    window.AriesWorkspaceAssistant?.setContext(PANE_LABELS[id]);
  };

  /**
   * Wire one dashboard list to its toolbar and pager.
   * Unknown sort values are passed through to the API, which allowlists them.
   */
  function createListController(config) {
    const toolbar = document.querySelector(`[data-list="${config.name}"]`);
    const pager = document.querySelector(`[data-pager="${config.name}"]`);
    const noResults = document.getElementById(`${config.name}-no-results`);
    const noResultsText = noResults?.textContent || "No results found. Try a different search or filter.";
    const list = document.getElementById(config.listId);
    const state = {
      page: 1,
      limit: config.limit || 20,
      sort: "",
      filters: {},
      preset: {},
    };
    let debounceTimer = null;
    let latestRequest = 0;

    const hasFilters = () =>
      Object.values(state.filters).some(Boolean) || Object.keys(state.preset).length > 0;

    const queryString = () => {
      const params = new URLSearchParams();
      params.set("page", String(state.page));
      params.set("limit", String(state.limit));
      if (state.sort) {params.set("sort", state.sort);}
      Object.entries({ ...state.preset, ...state.filters }).forEach(([key, value]) => {
        if (value) {params.set(key, value);}
      });
      return params.toString();
    };

    const updatePager = (data) => {
      if (!pager) {return;}
      const total = data.total || 0;
      const from = total ? (data.page - 1) * data.limit + 1 : 0;
      const to = Math.min(data.page * data.limit, total);
      const summary = pager.querySelector('[data-role="summary"]');
      if (summary) {
        summary.textContent = total ? `Showing ${from}–${to} of ${total}` : "0 results";
      }
      const previous = pager.querySelector('[data-role="prev"]');
      const next = pager.querySelector('[data-role="next"]');
      if (previous) {previous.disabled = !data.has_prev;}
      if (next) {next.disabled = !data.has_next;}
      pager.hidden = !data.has_next && !data.has_prev;
    };

    const load = async () => {
      const requestId = ++latestRequest;
      const filtered = hasFilters();
      setPaneBusy(config.name, true);
      if (list) {list.setAttribute("aria-busy", "true");}
      if (noResults && filtered) {
        noResults.hidden = false;
        noResults.textContent = "Searching…";
      }
      try {
        const data = await api(`${config.endpoint}?${queryString()}`);
        if (requestId !== latestRequest || !data) {return;}
        const items = Array.isArray(data) ? data : data.items || [];
        config.render(items);
        if (!items.length && !filtered) {return showEmpty(config.name);}
        showFilled(config.name);
        if (!items.length) {
          if (noResults) {
            noResults.hidden = false;
            noResults.textContent = noResultsText;
          }
          if (list) {list.hidden = true;}
          if (pager) {pager.hidden = true;}
          return;
        }
        if (noResults) {
          noResults.hidden = true;
          noResults.textContent = noResultsText;
        }
        if (list) {list.hidden = false;}
        updatePager(data);
      } finally {
        if (requestId === latestRequest) {
          setPaneBusy(config.name, false);
          if (list) {list.removeAttribute("aria-busy");}
          if (noResults && noResults.textContent === "Searching…") {
            noResults.textContent = noResultsText;
          }
        }
      }
    };

    const scheduleLoad = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(load, SEARCH_DEBOUNCE_MS);
    };

    if (toolbar) {
      toolbar.querySelectorAll("[data-control]").forEach((control) => {
        const eventName = control.tagName === "INPUT" ? "input" : "change";
        control.addEventListener(eventName, () => {
          const key = control.dataset.control;
          state.filters[key] = typeof control.value === "string" ? control.value.trim() : control.value;
          state.page = 1;
          scheduleLoad();
        });
      });
    }

    if (pager) {
      pager.querySelector('[data-role="prev"]')?.addEventListener("click", () => {
        if (state.page > 1) {state.page -= 1; load();}
      });
      pager.querySelector('[data-role="next"]')?.addEventListener("click", () => {
        state.page += 1; load();
      });
    }

    return {
      refresh: load,
      setPreset(preset) {
        state.preset = preset || {};
        state.page = 1;
        load();
      },
    };
  }

  let userData = null;

  async function initDashboard() {
    // core.js already redirects unauthenticated visitors using this same
    // backend-verified session; no separate localStorage flag is trusted.
    userData = await getSession();
    if (!userData) {return;}

    const workspaceName = userData.full_name || "Workspace";
    const userRole = userData.role || "buyer";
    const ROLE_HIERARCHY = ["buyer", "creator", "admin"];

    const hasMinRole = (required) => {
      return ROLE_HIERARCHY.indexOf(userRole) >= ROLE_HIERARCHY.indexOf(required);
    };

    document.querySelectorAll("nav.primary a[data-min-role], .dash-nav-secondary a[data-min-role]").forEach((link) => {
      const minRole = link.getAttribute("data-min-role");
      if (minRole && !hasMinRole(minRole)) {link.hidden = true;}
    });

    const buttons = document.querySelectorAll(".dash-nav button[data-pane]");
    const panes = document.querySelectorAll(".pane");
    const title = document.getElementById("deskTitle");
    const loaded = {};
    let firstVisiblePane = null;

    buttons.forEach((btn) => {
      const minRole = btn.getAttribute("data-min-role");
      if (minRole && !hasMinRole(minRole)) {
        btn.hidden = true;
        const pane = document.getElementById(`pane-${btn.getAttribute("data-pane")}`);
        if (pane) {pane.hidden = true;}
        return;
      }
      if (!firstVisiblePane) {firstVisiblePane = btn.getAttribute("data-pane");}

      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pane");
        buttons.forEach((b) => b.classList.toggle("active", b === btn));
        panes.forEach((p) => p.classList.toggle("on", p.id === `pane-${id}`));
        if (title) {title.textContent = `${workspaceName} · ${btn.textContent.trim()}`;}
        setWorkspaceContext(id);
        history.pushState(null, "", `#${id}`);
        if (!loaded[id]) {
          loaded[id] = true;
          loadPane(id);
        }
      });
    });

    document.querySelectorAll(".dash-nav-group").forEach((group) => {
      const hasVisibleButton = Boolean(group.querySelector("button[data-pane]:not([hidden])"));
      group.hidden = !hasVisibleButton;
      const label = document.getElementById(group.getAttribute("aria-labelledby"));
      if (label) {label.hidden = !hasVisibleButton;}
    });

    const openPane = (id) => {
      const match = document.querySelector(`.dash-nav button[data-pane="${id}"]`);
      if (match && !match.hidden) {
        match.click();
        return true;
      }
      return false;
    };

    /* Pane loaders */
    const loadOverview = async () => {
      const [revenue, tasks, creators] = await Promise.all([
        api("/api/payments/revenue?period=monthly"),
        api("/api/tasks?page=1&limit=20"),
        api("/api/creators?page=1&limit=20"),
      ]);
      const hasData =
        (revenue && (revenue.gross > 0 || revenue.outstanding > 0)) ||
        tasks?.items?.length > 0 ||
        creators?.items?.length > 0;
      if (!hasData) {return showEmpty("overview");}
      showFilled("overview");
      const metrics = document.getElementById("overview-metrics");
      if (metrics && revenue) {
        metrics.innerHTML = `
          <div class="metric"><span>Net this period</span><strong>$${formatNum(revenue.net)}</strong></div>
          <div class="metric"><span>Outstanding</span><strong>$${formatNum(revenue.outstanding)}</strong></div>`;
      }
      const activity = document.getElementById("overview-activity");
      if (activity) {
        let rows = "";
        (tasks?.items || []).slice(0, 5).forEach((t) => {
          rows += `<tr><td>${escapeHtml(t.title)}${t.blocked_reason ? ' <span style="color:#d8b878;font-size:0.62rem;">(' + escapeHtml(t.blocked_reason) + ')</span>' : ''}</td><td class="mono">${escapeHtml(t.priority)}</td><td>${escapeHtml(t.status)}</td><td>${escapeHtml(t.due_date || "—")}</td></tr>`;
        });
        activity.innerHTML = rows || `<tr><td colspan="4">No recent activity</td></tr>`;
      }
    };

    const loadRevenue = async () => {
      const data = await api("/api/payments/revenue?period=monthly");
      if (!data || (data.gross === 0 && data.outstanding === 0)) {return showEmpty("revenue");}
      showFilled("revenue");
      const el = document.getElementById("revenue-metrics");
      if (el) {
        el.innerHTML = `
          <div class="metric"><span>Gross (from invoices)</span><strong>$${formatNum(data.gross)}</strong></div>
          <div class="metric"><span>Fees</span><strong class="${data.fees !== null ? "" : "is-text"}">${data.fees !== null ? "$" + formatNum(data.fees) : "Not calculated"}</strong></div>
          <div class="metric"><span>Net</span><strong class="${data.net !== null ? "" : "is-text"}">${data.net !== null ? "$" + formatNum(data.net) : "Not calculated"}</strong></div>
          <div class="metric"><span>Outstanding (unpaid payouts)</span><strong>$${formatNum(data.outstanding)}</strong></div>
          <div class="metric"><span>Invoices</span><strong>${data.invoice_count || 0}</strong></div>
          <div class="metric"><span>Payouts</span><strong>${data.payout_count || 0}</strong></div>
          ${data.source ? `<div class="metric"><span>Source</span><strong class="is-text">${escapeHtml(data.source)}</strong></div>` : ""}
          ${data.as_of ? `<div class="metric"><span>As of</span><strong class="is-text">${new Date(data.as_of).toLocaleString()}</strong></div>` : ""}`;
      }
    };

    const creatorsList = createListController({
      name: "creators",
      endpoint: "/api/creators",
      listId: "creators-list",
      render: (items) => {
        const list = document.getElementById("creators-list");
        if (!list) {return;}
        list.innerHTML = items
          .map((c) => `<tr>
            <td><a href="creator-detail.html?id=${c.id}">${escapeHtml(c.name)}</a></td>
            <td>${escapeHtml(c.platform)}</td>
            <td>${escapeHtml(c.status)}</td>
            <td>${Math.round((c.revenue_share || 0) * 100)}%</td>
          </tr>`)
          .join("");
      },
    });

    const campaignsList = createListController({
      name: "campaigns",
      endpoint: "/api/campaigns",
      listId: "campaigns-list",
      render: (items) => {
        const list = document.getElementById("campaigns-list");
        if (!list) {return;}
        list.innerHTML = items
          .map((c) => `<div class="queue-item"><b><a href="campaign-detail.html?id=${c.id}">${escapeHtml(c.name)}</a></b><span>${escapeHtml(c.status)}</span></div>`)
          .join("");
      },
    });

    const tasksList = createListController({
      name: "tasks",
      endpoint: "/api/tasks",
      listId: "tasks-list",
      render: (items) => {
        const list = document.getElementById("tasks-list");
        if (!list) {return;}
        list.innerHTML = items
          .map((t) => `<div class="queue-item"><b>${escapeHtml(t.title)}</b><span class="badge">${escapeHtml(t.priority)}${t.blocked_reason ? " · " + escapeHtml(t.blocked_reason) : ""}${t.description ? " · " + escapeHtml(t.description.slice(0, 40)) : ""}</span></div>`)
          .join("");
      },
    });

    const setTaskPreset = (filter) => {
      document.querySelectorAll(".task-filter-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.preset === filter);
      });
      const today = new Date().toISOString().split("T")[0];
      let preset = {};
      if (filter === "mine" && userData?.id) {preset = { assigned_to: userData.id };}
      else if (filter === "due_today") {preset = { due_after: today, due_before: today };}
      else if (filter === "upcoming") {preset = { due_after: today };}
      else if (filter === "blocked") {preset = { status: "blocked" };}
      else if (filter === "completed") {preset = { status: "completed" };}
      tasksList.setPreset(preset);
    };

    document.querySelectorAll(".task-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTaskPreset(btn.dataset.preset));
    });
    window.loadTasksFilter = setTaskPreset;

    const clientsList = createListController({
      name: "clients",
      endpoint: "/api/clients",
      listId: "clients-list",
      render: (items) => {
        const list = document.getElementById("clients-list");
        if (!list) {return;}
        list.innerHTML = items
          .map((c) => `<div class="queue-item"><b><a href="client-detail.html?id=${c.id}">${escapeHtml(c.name)}</a></b><span>${escapeHtml(c.status)}</span></div>`)
          .join("");
      },
    });

    const devicesList = createListController({
      name: "devices",
      endpoint: "/api/devices",
      listId: "devices-list",
      render: (items) => {
        const list = document.getElementById("devices-list");
        if (!list) {return;}
        list.innerHTML = items
          .map((d) => {
            const lastSeen = d.last_seen_at
              ? new Date(d.last_seen_at).toLocaleString()
              : "Never";
            return `<tr>
              <td><a href="device-detail.html?id=${d.id}">${escapeHtml(d.name)}</a></td>
              <td>${escapeHtml(d.platform)}</td>
              <td><span class="badge">${escapeHtml(d.status)}</span></td>
              <td>${escapeHtml(lastSeen)}</td>
            </tr>`;
          })
          .join("");
      },
    });

    const integrationsList = createListController({
      name: "integrations",
      endpoint: "/api/integrations",
      listId: "integrations-list",
      render: (items) => {
        const list = document.getElementById("integrations-list");
        if (!list) {return;}
        list.innerHTML = items
          .map((i) => `<div class="queue-item"><b>${escapeHtml(i.type)}</b><span class="badge">${escapeHtml(i.status)}</span></div>`)
          .join("");
      },
    });

    const loadSettings = async () => {
      const user = userData || (await api("/api/auth/me"));
      const el = document.getElementById("settings-metrics");
      if (el && user) {
        el.innerHTML = `
          <div class="metric"><span>Signed in as</span><strong class="is-text">${escapeHtml(user.full_name)}</strong></div>
          <div class="metric"><span>Role</span><strong class="is-text">${escapeHtml(user.role)}</strong></div>`;
      }
    };

    // Function declaration (not const) so the initial pane load can call it
    // before this point in initDashboard is reached.
    function loadPane(id) {
      const map = {
        overview: loadOverview,
        revenue: loadRevenue,
        creators: creatorsList.refresh,
        campaigns: campaignsList.refresh,
        tasks: tasksList.refresh,
        clients: clientsList.refresh,
        devices: devicesList.refresh,
        // Automation has no list endpoint exposed in this view yet.
        automation: async () => {},
        integrations: integrationsList.refresh,
        settings: loadSettings,
      };
      const loader = map[id];
      if (!loader) {return;}
      setPaneBusy(id, true);
      Promise.resolve()
        .then(loader)
        .catch(() => {
          const notice = document.querySelector(`#pane-${id} .no-results, #pane-${id} .empty-state`);
          if (notice) {notice.textContent = "Data not available right now.";}
        })
        .finally(() => setPaneBusy(id, false));
    }

    // Start the initial pane only after every loader above is initialized.
    if (location.hash) {
      const hashPane = location.hash.replace("#", "");
      const hashBtn = document.querySelector(`.dash-nav button[data-pane="${hashPane}"]`);
      if (hashBtn && !hashBtn.hidden) {openPane(hashPane);}
      else if (firstVisiblePane) {
        loaded[firstVisiblePane] = true;
        loadPane(firstVisiblePane);
        setWorkspaceContext(firstVisiblePane);
      }
    } else if (firstVisiblePane) {
      loaded[firstVisiblePane] = true;
      loadPane(firstVisiblePane);
      setWorkspaceContext(firstVisiblePane);
    }

    // Live-event handlers only refresh panes that have already been loaded.
    if (window.AriesWS) {
      const refreshLoadedPanes = (ids) => {
        ids.forEach((id) => {
          if (loaded[id]) {loadPane(id);}
        });
      };
      const subscriptions = {
        "device.status": ["devices", "overview"],
        "campaigns.changed": ["campaigns", "overview"],
        "tasks.changed": ["tasks", "overview"],
      };
      Object.entries(subscriptions).forEach(([type, ids]) => {
        window.AriesWS.on(type, () => refreshLoadedPanes(ids));
      });
      window.AriesWS.connect();
    }

    window.addEventListener("hashchange", () => {
      const id = location.hash.replace("#", "");
      if (openPane(id)) {return;}
      const active = document.querySelector('.dash-nav button[data-pane].active:not([hidden])');
      if (active) {setWorkspaceContext(active.getAttribute("data-pane"));}
    });
  }

  initDashboard();

  /* Mobile menu */
  const menuToggle = document.querySelector(".dash-drawer-toggle");
  const dashSide = document.querySelector(".dash-side");
  let overlay = null;
  let drawerReturnFocus = null;

  const closeMobileMenu = (restoreFocus = false) => {
    menuToggle?.classList.remove("open");
    menuToggle?.setAttribute("aria-expanded", "false");
    dashSide?.classList.remove("open");
    overlay?.classList.remove("open");
    setScrollLock("dashboard-nav", false);
    if (restoreFocus && window.innerWidth <= 800 && drawerReturnFocus?.isConnected) {
      drawerReturnFocus.focus();
    }
    drawerReturnFocus = null;
  };

  const openMobileMenu = () => {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "mobile-nav-overlay";
      document.body.appendChild(overlay);
      overlay.addEventListener("click", () => closeMobileMenu(true));
    }
    drawerReturnFocus = document.activeElement;
    menuToggle?.classList.add("open");
    menuToggle?.setAttribute("aria-expanded", "true");
    dashSide?.classList.add("open");
    overlay.classList.add("open");
    setScrollLock("dashboard-nav", true);
    requestAnimationFrame(() => dashSide?.querySelector(".dash-nav button[data-pane]:not([hidden])")?.focus());
  };

  menuToggle?.addEventListener("click", () => {
    menuToggle.classList.contains("open") ? closeMobileMenu() : openMobileMenu();
  });

  document.querySelectorAll(".dash-nav button[data-pane]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.innerWidth <= 800) {closeMobileMenu();}
    });
  });

  document.querySelectorAll(".dash-nav-secondary a").forEach((link) => {
    link.addEventListener("click", () => {
      if (window.innerWidth <= 800) {closeMobileMenu();}
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 800 && dashSide?.classList.contains("open")) {closeMobileMenu();}
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && dashSide?.classList.contains("open")) {closeMobileMenu(true);}
  });
})();