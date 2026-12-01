/**
 * Aries dashboard controller.
 *
 * TypeScript migration of dashboard.js.
 * Runtime behaviour and existing API contracts are intentionally preserved.
 */

type DashboardRecord = AriesRecord;
type DashboardListState = AriesListState;

(function () {
  "use strict";

  const {api, getSession, formatNum, escapeHtml, setScrollLock} = window.Aries;

  const asRecord = (value: unknown): AriesRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? (value as AriesRecord) : {};

  const asRecordOrNull = (value: unknown): AriesRecord | null =>
    value && typeof value === "object" && !Array.isArray(value) ? (value as AriesRecord) : null;

  const asUser = (value: unknown): AriesUser | null => {
    const record = asRecord(value);
    return Object.keys(record).length ? (record as AriesUser) : null;
  };

  const num = (value: unknown): number => Number(value) || 0;

  const totalOf = (value: unknown): number | null => {
    const total = asRecord(value).total;
    return typeof total === "number" ? total : null;
  };

  const idParam = (value: unknown): string => encodeURIComponent(String(value || ""));

  const dateTime = (value: unknown): number =>
    new Date((value as string | number | Date | undefined) || 0).getTime();

  const showFilled = (pane: string) => {
    const empty = document.getElementById(`${pane}-empty`);
    const filled = document.getElementById(`${pane}-filled`);
    if (empty) {
      empty.style.display = "none";
    }
    if (filled) {
      filled.style.display = "";
    }
  };

  const showEmpty = (pane: string) => {
    const empty = document.getElementById(`${pane}-empty`);
    const filled = document.getElementById(`${pane}-filled`);
    if (empty) {
      empty.style.display = "";
    }
    if (filled) {
      filled.style.display = "none";
    }
  };

  const setPaneBusy = (id: string, busy: boolean) => {
    const pane = document.getElementById(`pane-${id}`);
    if (pane) {
      if (busy) {
        pane.setAttribute("aria-busy", "true");
      } else {
        pane.removeAttribute("aria-busy");
      }
    }
  };

  window.AriesDashboardUI = {showFilled, showEmpty, setPaneBusy};
  const createListController = window.AriesListController;

  const PANE_LABELS: Record<string, string> = {
    overview: "Overview",
    revenue: "Revenue",
    creators: "Creators",
    campaigns: "Campaigns",
    tasks: "Tasks",
    clients: "Clients",
    devices: "Devices",
    automation: "Automations",
    integrations: "Integrations",
    settings: "Settings"
  };

  const setWorkspaceContext = (id: string) => {
    if (!PANE_LABELS[id]) {
      return;
    }
    window.AriesWorkspaceAssistant?.setContext(PANE_LABELS[id]);
  };

  /**
   * Wire one dashboard list to its toolbar and pager.
   * Unknown sort values are passed through to the API, which allowlists them.
   */
  let userData: AriesUser | null = null;

  async function initDashboard() {
    // core.js already redirects unauthenticated visitors using this same
    // backend-verified session; no separate localStorage flag is trusted.
    userData = await getSession();
    if (!userData) {
      return;
    }

    const workspaceName = userData.full_name || "Workspace";
    const userRole = userData.role || "buyer";
    const ROLE_HIERARCHY = ["buyer", "creator", "admin"];

    const hasMinRole = (required: string) => {
      return ROLE_HIERARCHY.indexOf(userRole) >= ROLE_HIERARCHY.indexOf(required);
    };

    document
      .querySelectorAll<HTMLAnchorElement>("nav.primary a[data-min-role], .dash-nav-secondary a[data-min-role]")
      .forEach((link) => {
        const minRole = link.getAttribute("data-min-role");
        if (minRole && !hasMinRole(minRole)) {
          link.hidden = true;
        }
      });

    const buttons = document.querySelectorAll<HTMLButtonElement>(".dash-nav button[data-pane]");
    const panes = document.querySelectorAll<HTMLElement>(".pane");
    const title = document.getElementById("deskTitle");
    const loaded: Record<string, boolean> = {};
    let firstVisiblePane: string | null = null;

    buttons.forEach((btn) => {
      const minRole = btn.getAttribute("data-min-role");
      if (minRole && !hasMinRole(minRole)) {
        btn.hidden = true;
        const pane = document.getElementById(`pane-${btn.getAttribute("data-pane") ?? ""}`);
        if (pane) {
          pane.hidden = true;
        }
        return;
      }
      if (!firstVisiblePane) {
        firstVisiblePane = btn.getAttribute("data-pane") ?? null;
      }

      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pane") ?? "";
        buttons.forEach((b) => b.classList.toggle("active", b === btn));
        panes.forEach((p) => p.classList.toggle("on", p.id === `pane-${id}`));
        if (title) {
          title.textContent = `${workspaceName} · ${(btn.textContent ?? "").trim()}`;
        }
        setWorkspaceContext(id);
        history.pushState(null, "", `#${id}`);
        if (!loaded[id]) {
          loaded[id] = true;
          loadPane(id);
        }
      });
    });

    document.querySelectorAll<HTMLElement>(".dash-nav-group").forEach((group) => {
      const hasVisibleButton = Boolean(group.querySelector<HTMLButtonElement>("button[data-pane]:not([hidden])"));
      group.hidden = !hasVisibleButton;
      const label = document.getElementById(group.getAttribute("aria-labelledby") ?? "");
      if (label) {
        label.hidden = !hasVisibleButton;
      }
    });

    const openPane = (id: string): boolean => {
      const match = document.querySelector<HTMLButtonElement>(`.dash-nav button[data-pane="${id}"]`);
      if (match && !match.hidden) {
        match.click();
        return true;
      }
      return false;
    };

    // Overview shortcuts only point at panes the current role can actually open.
    document.querySelectorAll<HTMLElement>("[data-overview-link]").forEach((link) => {
      const required = link.getAttribute("data-min-role");
      if (required && !hasMinRole(required)) {
        link.hidden = true;
      }
    });
    document.addEventListener("click", (event) => {
      const target = event.target;
      const link = target instanceof Element ? target.closest<HTMLElement>("[data-overview-link]") : null;
      if (!link || link.hidden) {
        return;
      }
      event.preventDefault();
      openPane(link.getAttribute("data-overview-link") ?? "");
    });

    /* Pane loaders */
    const listFrom = (data: unknown): DashboardRecord[] => {
      if (Array.isArray(data)) {
        return data;
      }
      const items = asRecord(data).items;
      return Array.isArray(items) ? items : [];
    };

    const statusBadge = (status: unknown) => `<span class="badge">${escapeHtml(status || "—")}</span>`;

    const humanLabel = (value: unknown) => escapeHtml(String(value || "—").replace(/_/g, " "));

    const displayDate = (value: unknown) => {
      if (!value) {
        return "—";
      }
      const raw = String(value);
      const date = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
      if (Number.isNaN(date.getTime())) {
        return escapeHtml(raw);
      }
      return date.toLocaleDateString("en-US", {month: "short", day: "numeric"});
    };

    const displayTimestamp = (value: unknown) => {
      if (!value) {
        return "—";
      }
      const raw = String(value);
      const date = new Date(raw);
      if (Number.isNaN(date.getTime())) {
        return raw;
      }
      return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
      });
    };

    const moneyWithCurrency = (value: unknown, currency?: unknown) => {
      const code = String(currency || "usd").toUpperCase();
      return code === "USD" ? `$${formatNum(value || 0)}` : `${code} ${formatNum(value || 0)}`;
    };

    const shortId = (value: unknown) => {
      const id = String(value || "");
      return id.length > 8 ? `${id.slice(0, 8)}…` : id || "—";
    };

    const loadOverview = async () => {
      const [revenueData, tasksData, creatorsData, campaignsData] = await Promise.all([
        api("/api/payments/revenue?period=monthly"),
        api("/api/tasks?page=1&limit=20"),
        api("/api/creators?page=1&limit=20"),
        api("/api/campaigns?page=1&limit=20")
      ]);
      const revenue = asRecordOrNull(revenueData);
      const tasks = listFrom(tasksData);
      const creators = listFrom(creatorsData);
      const campaigns = listFrom(campaignsData);
      const firstName = (workspaceName || "").trim().split(/\s+/)[0] || "there";
      const hour = new Date().getHours();
      const salutation = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
      const greeting = document.getElementById("overview-greeting");
      if (greeting) {
        greeting.textContent = `${salutation}, ${firstName}`;
      }

      const hasData = Boolean(
        (revenue && (num(revenue.gross) > 0 || num(revenue.outstanding) > 0)) ||
        tasks.length ||
        creators.length ||
        campaigns.length
      );
      if (!hasData) {
        showEmpty("overview");
      }
      showFilled("overview");

      const updated = document.getElementById("overview-updated");
      if (updated) {
        updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
      }

      const money = (value: unknown) => `$${formatNum(value || 0)}`;
      const activeCampaigns = campaigns.filter(
        (c) => c.status === "active" || c.status === "review"
      ).length;
      const openTasks = tasks.filter((t) => t.status !== "completed" && t.status !== "cancelled");
      const blockedTasks = openTasks.filter((t) => t.status === "blocked").length;
      const activeCreators = creators.filter((c) => c.status === "active").length;
      const netValue =
        revenue && revenue?.net !== null && revenue?.net !== undefined
          ? money(revenue?.net)
          : "Not calculated";
      const metrics = document.getElementById("overview-metrics");
      if (metrics) {
        metrics.innerHTML = `
          <div class="metric">
            <span>Gross this period</span>
            <strong>${money(revenue?.gross)}</strong>
            <small>${formatNum(revenue?.invoice_count || 0)} invoices</small>
          </div>
          <div class="metric">
            <span>Net this period</span>
            <strong class="${netValue === "Not calculated" ? "is-text" : ""}">${netValue}</strong>
            <small>${revenue?.source ? escapeHtml(revenue.source) : "From connected billing"}</small>
          </div>
          <div class="metric">
            <span>Outstanding</span>
            <strong>${money(revenue?.outstanding)}</strong>
            <small>${formatNum(revenue?.payout_count || 0)} payouts</small>
          </div>
          <div class="metric">
            <span>Campaigns in flight</span>
            <strong>${formatNum(activeCampaigns)}</strong>
            <small>${formatNum(campaigns.length)} total</small>
          </div>
          <div class="metric">
            <span>Tasks to do</span>
            <strong>${formatNum(openTasks.length)}</strong>
            <small class="${blockedTasks ? "warning" : ""}">${blockedTasks ? `${formatNum(blockedTasks)} blocked` : "None blocked"}</small>
          </div>
          <div class="metric">
            <span>Active creators</span>
            <strong>${formatNum(activeCreators)}</strong>
            <small>${formatNum(creators.length)} total</small>
          </div>`;
      }

      const focus = document.getElementById("overview-focus");
      if (focus) {
        const priorityRank: Record<string, number> = {high: 0, urgent: 0, medium: 1, low: 2};
        const rankStatus = (task: DashboardRecord) => (task.status === "blocked" ? 0 : 1);
        const queue = [...openTasks]
          .sort(
            (a, b) =>
              rankStatus(a) - rankStatus(b) ||
              (priorityRank[String(a.priority ?? "")] ?? 3) - (priorityRank[String(b.priority ?? "")] ?? 3)
          )
          .slice(0, 4);
        focus.innerHTML = queue.length
          ? queue
              .map(
                (task) => `
              <div class="overview-item">
                <div class="overview-item-main">
                  <strong>${escapeHtml(task.title)}</strong>
                  <span>${statusBadge(task.status)}${task.blocked_reason ? `<span class="overview-note">${escapeHtml(task.blocked_reason)}</span>` : ""}</span>
                </div>
                <time>${displayDate(task.due_date)}</time>
              </div>`
              )
              .join("")
          : `<p class="overview-empty-note">No open tasks. The queue is clear.</p>`;
      }

      const pulse = document.getElementById("overview-campaigns");
      if (pulse) {
        const rankCampaign = (campaign: DashboardRecord) =>
          campaign.status === "active" ? 0 : campaign.status === "review" ? 1 : 2;
        const ranked = [...campaigns].sort((a, b) => rankCampaign(a) - rankCampaign(b)).slice(0, 4);
        pulse.innerHTML = ranked.length
          ? ranked
              .map((campaign) => {
                const name = hasMinRole("creator")
                  ? `<a href="campaign-detail.html?id=${idParam(campaign.id)}">${escapeHtml(campaign.name)}</a>`
                  : escapeHtml(campaign.name);
                return `
              <div class="overview-item">
                <div class="overview-item-main">
                  <strong>${name}</strong>
                  <span>${statusBadge(campaign.status)}${num(campaign.budget) > 0 ? `<span class="overview-note">${money(campaign.budget)}</span>` : ""}</span>
                </div>
                <time>${displayDate(campaign.end_date || campaign.start_date)}</time>
              </div>`;
              })
              .join("")
          : `<p class="overview-empty-note">No campaigns yet.</p>`;
      }

      const activity = document.getElementById("overview-activity");
      if (activity) {
        const byWhen = (a: DashboardRecord, b: DashboardRecord) =>
          dateTime(b.sortDate) - dateTime(a.sortDate);
        const rows = [
          ...tasks.map((task) => ({
            area: "Tasks",
            label: task.title,
            detail: task.blocked_reason,
            status: task.status,
            when: displayDate(task.due_date),
            sortDate: task.due_date
          })),
          ...campaigns.map((campaign) => ({
            area: "Campaigns",
            label: campaign.name,
            detail: "",
            status: campaign.status,
            when: displayDate(campaign.end_date || campaign.start_date),
            sortDate: campaign.end_date || campaign.start_date
          }))
        ]
          .sort(byWhen)
          .slice(0, 6);
        activity.innerHTML = rows.length
          ? rows
              .map(
                (row) => `<tr>
              <td>${escapeHtml(row.area)}</td>
              <td>${escapeHtml(row.label)}${row.detail ? ` <span class="overview-note">(${escapeHtml(row.detail)})</span>` : ""}</td>
              <td>${statusBadge(row.status)}</td>
              <td>${row.when}</td>
            </tr>`
              )
              .join("")
          : `<tr><td colspan="4">No recent activity</td></tr>`;
      }
    };

    const loadRevenue = async () => {
      const [revenueData, invoicesData, payoutsData] = await Promise.all([
        api("/api/payments/revenue?period=monthly"),
        api("/api/payments/invoices?page=1&limit=5&sort=-created_at"),
        api("/api/payments/payouts?page=1&limit=5&sort=-created_at")
      ]);
      const data = asRecordOrNull(revenueData);
      const invoices = listFrom(invoicesData);
      const payouts = listFrom(payoutsData);
      const hasData = Boolean(
        (data &&
          (num(data.gross) > 0 ||
            num(data.outstanding) > 0 ||
            num(data.invoice_count) > 0 ||
            num(data.payout_count) > 0)) ||
        invoices.length ||
        payouts.length
      );
      if (!hasData) {
        showEmpty("revenue");
      }
      showFilled("revenue");

      const timestamp = (value: unknown) => {
        const date = new Date(value as string | number | Date);
        return Number.isNaN(date.getTime()) ? escapeHtml(String(value)) : date.toLocaleString();
      };
      const updated = document.getElementById("revenue-updated");
      if (updated) {
        updated.textContent = data?.as_of
          ? `As of ${timestamp(data.as_of)}`
          : `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
      }

      const revenueRecord = data ?? {};
      const fees = revenueRecord.fees;
      const net = revenueRecord.net;
      const feesCalculated =
        Boolean(asRecord(revenueRecord.calculated).fees) && fees !== null && fees !== undefined;
      const netCalculated =
        Boolean(asRecord(revenueRecord.calculated).net) && net !== null && net !== undefined;
      const feesValue = feesCalculated ? moneyWithCurrency(fees, "usd") : "Not calculated";
      const netValue = netCalculated ? moneyWithCurrency(net, "usd") : "Not calculated";
      const invoiceTotal =
        num(revenueRecord.invoice_count) || totalOf(invoicesData) || invoices.length;
      const payoutTotal = num(revenueRecord.payout_count) || totalOf(payoutsData) || payouts.length;

      const metrics = document.getElementById("revenue-metrics");
      if (metrics) {
        metrics.innerHTML = `
          <div class="metric">
            <span>Gross invoiced</span>
            <strong>$${formatNum(data?.gross)}</strong>
            <small>${formatNum(invoiceTotal)} invoices</small>
          </div>
          <div class="metric">
            <span>Fees</span>
            <strong class="${feesCalculated ? "" : "is-text"}">${feesValue}</strong>
            <small>${feesCalculated ? "From workspace fee rate" : "Set a fee rate in Settings"}</small>
          </div>
          <div class="metric">
            <span>Net</span>
            <strong class="${netCalculated ? "" : "is-text"}">${netValue}</strong>
            <small>${netCalculated ? "After fees" : "Set a fee rate in Settings"}</small>
          </div>
          <div class="metric">
            <span>Outstanding payouts</span>
            <strong>$${formatNum(data?.outstanding)}</strong>
            <small>${formatNum(payoutTotal)} payouts on record</small>
          </div>
          <div class="metric">
            <span>Invoices</span>
            <strong>${formatNum(invoiceTotal)}</strong>
            <small>All-time records</small>
          </div>
          <div class="metric">
            <span>Payouts</span>
            <strong>${formatNum(payoutTotal)}</strong>
            <small>All-time records</small>
          </div>`;
      }

      const note = document.getElementById("revenue-note-text");
      if (note) {
        note.textContent =
          feesCalculated && netCalculated
            ? "Fees and net come from your connected billing data. Gross is the sum of recorded invoices; outstanding is the sum of payouts that have not cleared or been paid."
            : "Fees and net are not calculated yet because no workspace fee rate is set. Add one under Settings → Revenue settings. Gross is the sum of recorded invoices; outstanding is the sum of payouts that have not cleared or been paid.";
      }

      const invoiceBody = document.getElementById("revenue-invoices");
      if (invoiceBody) {
        invoiceBody.innerHTML = invoices.length
          ? invoices
              .map(
                (invoice) => `<tr>
            <td>
              <span class="mono">${escapeHtml(shortId(invoice.id))}</span>
              <span class="revenue-row-note">Client ${escapeHtml(shortId(invoice.client_id))}</span>
            </td>
            <td>${moneyWithCurrency(invoice.amount, invoice.currency)}</td>
            <td>${statusBadge(invoice.status)}</td>
            <td>${displayDate(invoice.due_date || invoice.created_at)}</td>
          </tr>`
              )
              .join("")
          : `<tr><td colspan="4">No invoices recorded</td></tr>`;
      }
      const payoutBody = document.getElementById("revenue-payouts");
      if (payoutBody) {
        payoutBody.innerHTML = payouts.length
          ? payouts
              .map((payout) => {
                const noteText = payout.description
                  ? escapeHtml(String(payout.description).slice(0, 48))
                  : `Creator ${escapeHtml(shortId(payout.creator_id))}`;
                return `<tr>
            <td>
              <span class="mono">${escapeHtml(shortId(payout.id))}</span>
              <span class="revenue-row-note">${noteText}</span>
            </td>
            <td>${moneyWithCurrency(payout.amount, payout.currency)}</td>
            <td>${statusBadge(payout.status)}</td>
            <td>${displayDate(payout.created_at)}</td>
          </tr>`;
              })
              .join("")
          : `<tr><td colspan="4">No payouts recorded</td></tr>`;
      }

      const setCount = (id: string, shown: number, total: number) => {
        const el = document.getElementById(id);
        if (el) {
          el.textContent =
            total > shown ? `Latest ${shown} of ${formatNum(total)}` : `${formatNum(total)} total`;
        }
      };
      setCount("revenue-invoice-count", invoices.length, invoiceTotal);
      setCount("revenue-payout-count", payouts.length, payoutTotal);
    };

    const loadCreatorsSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("creators-metrics");
      if (!metrics) {
        return;
      }

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status);
      const hasFilters =
        statusFiltered ||
        Object.keys(state.preset).length > 0 ||
        Object.entries(state.filters).some(([key, value]) => key !== "status" && Boolean(value));

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (value && key !== "status") {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      let activeTotal: number | null = null;
      let inactiveTotal: number | null = null;
      try {
        const [activeData, inactiveData] = await Promise.all([
          api(`/api/creators?${countQuery()}&status=active`),
          api(`/api/creators?${countQuery()}&status=inactive`)
        ]);
        activeTotal = totalOf(activeData);
        inactiveTotal = totalOf(inactiveData);
      } catch {
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage = activeTotal === null || inactiveTotal === null;
      const activeCount =
        activeTotal === null ? items.filter((c) => c.status === "active").length : activeTotal ?? 0;
      const inactiveCount =
        inactiveTotal === null
          ? items.filter((c) => c.status === "inactive").length
          : inactiveTotal ?? 0;
      const countNote = (value: number) => {
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all profiles";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No profiles";
      };

      const updated = document.getElementById("creators-updated");
      if (updated) {
        updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
      }
      metrics.innerHTML = `
        <div class="metric">
          <span>${hasFilters ? "Matching creators" : "Total creators"}</span>
          <strong>${formatNum(total)}</strong>
          <small>${hasFilters ? "Current filters" : "All-time records"}</small>
        </div>
        <div class="metric">
          <span>Active</span>
          <strong>${formatNum(activeCount)}</strong>
          <small>${countNote(activeCount)}</small>
        </div>
        <div class="metric">
          <span>Inactive</span>
          <strong>${formatNum(inactiveCount)}</strong>
          <small>${countNote(inactiveCount)}</small>
        </div>`;

      const scope = document.getElementById("creators-scope");
      if (scope) {
        scope.textContent = hasFilters ? "Filtered view" : "All-time records";
      }
      const count = document.getElementById("creators-count");
      if (count) {
        count.textContent = total
          ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
          : "0 shown";
      }
      const note = document.getElementById("creators-note-text");
      if (note) {
        note.textContent = fromPage
          ? "Counts come from the creator records currently loaded. Full status totals were unavailable, so active and inactive numbers reflect this page only. Revenue share is the percentage stored on each profile."
          : `Counts come from the creator records${hasFilters ? " and reflect the current filters" : ""}. ${statusFiltered ? "Active and inactive totals ignore the status filter so they stay comparable; other statuses remain in the total." : "Other statuses remain in the total."} Revenue share is the percentage stored on each profile.`;
      }
    };

    const creatorsList = createListController({
      name: "creators",
      endpoint: "/api/creators",
      listId: "creators-list",
      onLoad: (data, items, state) => {
        loadCreatorsSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("creators-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map((c) => {
            const handle = c.handle
              ? String(c.handle).startsWith("@")
                ? String(c.handle)
                : `@${c.handle}`
              : "";
            const secondary = handle || c.email || shortId(c.id);
            const share = Math.round((Number(c.revenue_share) || 0) * 100);
            return `<tr>
            <td>
              <a href="creator-detail.html?id=${idParam(c.id || "")}">${escapeHtml(c.name)}</a>
              <span class="creators-row-note">${escapeHtml(secondary)}</span>
            </td>
            <td>
              <strong>${escapeHtml(c.platform || "—")}</strong>
              <span class="creators-row-note mono">${escapeHtml(shortId(c.id))}</span>
            </td>
            <td>${statusBadge(c.status)}</td>
            <td><span class="creators-share">${share}%</span></td>
          </tr>`;
          })
          .join("");
      }
    });

    const loadCampaignsSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("campaigns-metrics");
      if (!metrics) {
        return;
      }

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status);
      const hasFilters =
        statusFiltered ||
        Object.keys(state.preset).length > 0 ||
        Object.entries(state.filters).some(([key, value]) => key !== "status" && Boolean(value));

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (value && key !== "status") {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      let activeTotal: number | null = null;
      let reviewTotal: number | null = null;
      let completedTotal: number | null = null;
      try {
        const [activeData, reviewData, completedData] = await Promise.all([
          api(`/api/campaigns?${countQuery()}&status=active`),
          api(`/api/campaigns?${countQuery()}&status=review`),
          api(`/api/campaigns?${countQuery()}&status=completed`)
        ]);
        activeTotal = totalOf(activeData);
        reviewTotal = totalOf(reviewData);
        completedTotal = totalOf(completedData);
      } catch {
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage = activeTotal === null || reviewTotal === null || completedTotal === null;
      const fromItems = (statuses: string[]) => items.filter((item) => statuses.includes(String(item.status))).length;
      const inFlightCount = fromPage ? fromItems(["active", "review"]) : (activeTotal ?? 0) + (reviewTotal ?? 0);
      const completedCount = fromPage ? fromItems(["completed"]) : completedTotal ?? 0;
      const countNote = (value: number) => {
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all campaigns";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No campaigns";
      };

      const updated = document.getElementById("campaigns-updated");
      if (updated) {
        updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
      }
      metrics.innerHTML = `
        <div class="metric">
          <span>${hasFilters ? "Matching campaigns" : "Total campaigns"}</span>
          <strong>${formatNum(total)}</strong>
          <small>${hasFilters ? "Current filters" : "Current scope"}</small>
        </div>
        <div class="metric">
          <span>In flight</span>
          <strong>${formatNum(inFlightCount)}</strong>
          <small>${countNote(inFlightCount)}</small>
        </div>
        <div class="metric">
          <span>Completed</span>
          <strong>${formatNum(completedCount)}</strong>
          <small>${countNote(completedCount)}</small>
        </div>`;

      const scope = document.getElementById("campaigns-scope");
      if (scope) {
        scope.textContent = hasFilters ? "Filtered view" : "Current scope";
      }
      const count = document.getElementById("campaigns-count");
      if (count) {
        count.textContent = total
          ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
          : "0 shown";
      }
      const note = document.getElementById("campaigns-note-text");
      if (note) {
        note.textContent = fromPage
          ? "Counts come from the campaign records currently loaded. Full status totals were unavailable, so in-flight and completed numbers reflect this page only. In flight combines active and review; budget is the amount stored on each campaign."
          : `Counts come from the campaign records visible to your role${hasFilters ? " and reflect the current filters" : ""}. In flight combines active and review. ${statusFiltered ? "Status totals ignore the status filter so they stay comparable; other statuses remain in the total." : "Other statuses remain in the total."} Budget is the amount stored on each campaign.`;
      }
    };

    const campaignsList = createListController({
      name: "campaigns",
      endpoint: "/api/campaigns",
      listId: "campaigns-list",
      onLoad: (data, items, state) => {
        loadCampaignsSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("campaigns-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map((c) => {
            const brief = c.brief ? String(c.brief) : "";
            const briefNote = brief.length > 80 ? `${brief.slice(0, 80)}…` : brief;
            const clientNote = c.client_id ? `Client ${shortId(c.client_id)}` : "Client not set";
            const secondary = [clientNote, briefNote].filter(Boolean).join(" · ");
            const budget = Number(c.budget) > 0 ? moneyWithCurrency(c.budget, "usd") : "—";
            const start = displayDate(c.start_date);
            const end = displayDate(c.end_date);
            const window = start === "—" && end === "—" ? "—" : `${start} – ${end}`;
            return `<tr>
            <td>
              <a href="campaign-detail.html?id=${idParam(c.id || "")}">${escapeHtml(c.name)}</a>
              <span class="campaigns-row-note">${escapeHtml(secondary)}</span>
            </td>
            <td>${statusBadge(c.status)}</td>
            <td><span class="campaigns-money">${budget}</span></td>
            <td><span class="campaigns-window">${window}</span></td>
          </tr>`;
          })
          .join("");
      }
    });

    const loadTasksSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("tasks-metrics");
      if (!metrics) {
        return;
      }

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status || state.preset.status);
      const hasFilters =
        statusFiltered ||
        Object.keys(state.preset).some((key) => key !== "status") ||
        Object.entries(state.filters).some(([key, value]) => key !== "status" && Boolean(value));

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (value && key !== "status") {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      let pendingTotal: number | null = null;
      let inProgressTotal: number | null = null;
      let blockedTotal: number | null = null;
      let completedTotal: number | null = null;
      try {
        const [pendingData, inProgressData, blockedData, completedData] = await Promise.all([
          api(`/api/tasks?${countQuery()}&status=pending`),
          api(`/api/tasks?${countQuery()}&status=in_progress`),
          api(`/api/tasks?${countQuery()}&status=blocked`),
          api(`/api/tasks?${countQuery()}&status=completed`)
        ]);
        pendingTotal = totalOf(pendingData);
        inProgressTotal = totalOf(inProgressData);
        blockedTotal = totalOf(blockedData);
        completedTotal = totalOf(completedData);
      } catch {
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage =
        pendingTotal === null ||
        inProgressTotal === null ||
        blockedTotal === null ||
        completedTotal === null;
      const fromItems = (statuses: string[]) => items.filter((item) => statuses.includes(String(item.status))).length;
      const activeCount = fromPage
        ? fromItems(["pending", "in_progress"])
        : (pendingTotal ?? 0) + (inProgressTotal ?? 0);
      const blockedCount = fromPage ? fromItems(["blocked"]) : blockedTotal ?? 0;
      const completedCount = fromPage ? fromItems(["completed"]) : completedTotal ?? 0;
      const countNote = (value: number) => {
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all statuses";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No tasks";
      };

      const updated = document.getElementById("tasks-updated");
      if (updated) {
        updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
      }
      metrics.innerHTML = `
        <div class="metric">
          <span>${hasFilters ? "Matching tasks" : "Total tasks"}</span>
          <strong>${formatNum(total)}</strong>
          <small>${hasFilters ? "Current filters" : "Current scope"}</small>
        </div>
        <div class="metric">
          <span>Active</span>
          <strong>${formatNum(activeCount)}</strong>
          <small>${countNote(activeCount)}</small>
        </div>
        <div class="metric">
          <span>Blocked</span>
          <strong>${formatNum(blockedCount)}</strong>
          <small>${countNote(blockedCount)}</small>
        </div>
        <div class="metric">
          <span>Completed</span>
          <strong>${formatNum(completedCount)}</strong>
          <small>${countNote(completedCount)}</small>
        </div>`;

      const scope = document.getElementById("tasks-scope");
      if (scope) {
        scope.textContent = hasFilters ? "Filtered view" : "Current scope";
      }
      const count = document.getElementById("tasks-count");
      if (count) {
        count.textContent = total
          ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
          : "0 shown";
      }
      const note = document.getElementById("tasks-note-text");
      if (note) {
        note.textContent = fromPage
          ? "Counts come from the task records currently loaded. Full status totals were unavailable, so these numbers reflect this page only. Active combines pending and in progress; blocked and completed are separate statuses."
          : `Counts come from the task records returned by the API${hasFilters ? " and reflect the current filters" : ""}. Active combines pending and in progress. ${statusFiltered ? "Status totals ignore the status filter or preset so they stay comparable; " : ""}Cancelled tasks remain in the total. Owner is the stored assigned ID; unassigned tasks show Unassigned.`;
      }
    };

    const tasksList = createListController({
      name: "tasks",
      endpoint: "/api/tasks",
      listId: "tasks-list",
      onLoad: (data, items, state) => {
        loadTasksSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("tasks-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map((t) => {
            const description = t.description ? String(t.description) : "";
            const descriptionNote =
              description.length > 72 ? `${description.slice(0, 72)}…` : description;
            const campaignNote = t.campaign_id
              ? `<a href="campaign-detail.html?id=${idParam(t.campaign_id)}">Campaign ${escapeHtml(shortId(t.campaign_id))}</a>`
              : "";
            const secondary = [campaignNote, descriptionNote ? escapeHtml(descriptionNote) : ""]
              .filter(Boolean)
              .join(" · ");
            const owner = t.assigned_to ? shortId(t.assigned_to) : "Unassigned";
            const blockedNote =
              t.status === "blocked" && t.blocked_reason
                ? `<span class="tasks-blocked-note">${escapeHtml(t.blocked_reason)}</span>`
                : "";
            return `<tr>
            <td>
              <span class="tasks-task-title">${escapeHtml(t.title) || "—"}</span>
              ${secondary ? `<span class="tasks-row-note">${secondary}</span>` : ""}
              ${blockedNote}
            </td>
            <td><span class="badge">${humanLabel(t.status)}</span></td>
            <td><span class="tasks-owner">${escapeHtml(owner)}</span></td>
            <td><span class="tasks-priority">${humanLabel(t.priority)}</span></td>
            <td><span class="tasks-due">${displayDate(t.due_date)}</span></td>
          </tr>`;
          })
          .join("");
      }
    });

    const setTaskPreset = (filter: string) => {
      document.querySelectorAll<HTMLButtonElement>(".task-filter-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.preset === filter);
      });
      const today = new Date().toISOString().split("T")[0];
      let preset: AriesRecord = {};
      if (filter === "mine" && userData?.id) {
        preset = {assigned_to: userData.id};
      } else if (filter === "due_today") {
        preset = {due_after: today, due_before: today};
      } else if (filter === "upcoming") {
        preset = {due_after: today};
      } else if (filter === "blocked") {
        preset = {status: "blocked"};
      } else if (filter === "completed") {
        preset = {status: "completed"};
      }
      tasksList.setPreset(preset);
    };

    document.querySelectorAll<HTMLButtonElement>(".task-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTaskPreset(btn.dataset.preset ?? ""));
    });
    window.loadTasksFilter = setTaskPreset;

    let clientsSnapshotSeq = 0;
    const loadClientsSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("clients-metrics");
      if (!metrics) {
        return;
      }
      const seq = ++clientsSnapshotSeq;

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status);
      const isFilter = ([key, value]: [string, unknown]) => value && key !== "status" && key !== "sort";
      const hasFilters =
        statusFiltered ||
        Object.entries(state.preset).some(isFilter) ||
        Object.entries(state.filters).some(isFilter);

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (isFilter([key, value])) {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      const countNote = (value: number | null, fromPage: boolean | null) => {
        if (value === null) {
          return "Loading…";
        }
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all clients";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No clients";
      };

      const render = (activeValue: number | null, inactiveValue: number | null, fromPage: boolean | null) => {
        const updated = document.getElementById("clients-updated");
        if (updated) {
          updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
        }
        metrics.innerHTML = `
          <div class="metric">
            <span>${hasFilters ? "Matching clients" : "Total clients"}</span>
            <strong>${formatNum(total)}</strong>
            <small>${hasFilters ? "Current filters" : "Current scope"}</small>
          </div>
          <div class="metric">
            <span>Active</span>
            <strong>${activeValue === null ? "—" : formatNum(activeValue)}</strong>
            <small>${countNote(activeValue, fromPage)}</small>
          </div>
          <div class="metric">
            <span>Inactive</span>
            <strong>${inactiveValue === null ? "—" : formatNum(inactiveValue)}</strong>
            <small>${countNote(inactiveValue, fromPage)}</small>
          </div>`;

        const scope = document.getElementById("clients-scope");
        if (scope) {
          scope.textContent = hasFilters ? "Filtered view" : "Current scope";
        }
        const count = document.getElementById("clients-count");
        if (count) {
          count.textContent = total
            ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
            : "0 shown";
        }
        const note = document.getElementById("clients-note-text");
        if (note) {
          note.textContent =
            fromPage === null
              ? `Counts come from the client records${hasFilters ? " and reflect the current filters" : ""}. Loading full status totals… Contact and industry come from each client record.`
              : fromPage
                ? "Counts come from the client records currently loaded. Full status totals were unavailable, so active and inactive numbers reflect this page only. Contact and industry come from each client record."
                : `Counts come from the client records${hasFilters ? " and reflect the current filters" : ""}. ${statusFiltered ? "Active and inactive totals ignore the status filter so they stay comparable; other statuses remain in the total." : "Other statuses remain in the total."} Contact and industry come from each client record.`;
        }
      };

      render(null, null, null);

      let activeTotal: number | null = null;
      let inactiveTotal: number | null = null;
      try {
        const [activeData, inactiveData] = await Promise.all([
          api(`/api/clients?${countQuery()}&status=active`),
          api(`/api/clients?${countQuery()}&status=inactive`)
        ]);
        if (seq !== clientsSnapshotSeq) {
          return;
        }
        activeTotal = totalOf(activeData);
        inactiveTotal = totalOf(inactiveData);
      } catch {
        if (seq !== clientsSnapshotSeq) {
          return;
        }
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage = activeTotal === null || inactiveTotal === null;
      const activeCount = fromPage
        ? items.filter((c) => c.status === "active").length
        : activeTotal ?? 0;
      const inactiveCount = fromPage
        ? items.filter((c) => c.status === "inactive").length
        : inactiveTotal ?? 0;
      render(activeCount, inactiveCount, fromPage);
    };

    const clientsList = createListController({
      name: "clients",
      endpoint: "/api/clients",
      listId: "clients-list",
      onLoad: (data, items, state) => {
        loadClientsSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("clients-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map((c) => {
            const email = c.contact_email ? String(c.contact_email) : "";
            const industry = c.industry ? String(c.industry) : "";
            return `<tr>
            <td>
              <a href="client-detail.html?id=${idParam(c.id || "")}">${escapeHtml(c.name || "—")}</a>
              <span class="clients-row-note mono">${escapeHtml(shortId(c.id))}</span>
            </td>
            <td><span class="clients-contact">${email ? escapeHtml(email) : "—"}</span></td>
            <td><span class="clients-industry">${industry ? escapeHtml(industry) : "—"}</span></td>
            <td>${statusBadge(c.status)}</td>
          </tr>`;
          })
          .join("");
      }
    });

    let devicesSnapshotSeq = 0;
    const loadDevicesSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("devices-metrics");
      if (!metrics) {
        return;
      }
      const seq = ++devicesSnapshotSeq;

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status);
      const isFilter = ([key, value]: [string, unknown]) => value && key !== "status" && key !== "sort";
      const hasFilters =
        statusFiltered ||
        Object.entries(state.preset).some(isFilter) ||
        Object.entries(state.filters).some(isFilter);

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (isFilter([key, value])) {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      const countNote = (value: number | null, fromPage: boolean | null) => {
        if (value === null) {
          return "Loading…";
        }
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all devices";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No devices";
      };

      const render = (onlineValue: number | null, offlineValue: number | null, fromPage: boolean | null) => {
        const updated = document.getElementById("devices-updated");
        if (updated) {
          updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
        }
        metrics.innerHTML = `
          <div class="metric">
            <span>${hasFilters ? "Matching devices" : "Total devices"}</span>
            <strong>${formatNum(total)}</strong>
            <small>${hasFilters ? "Current filters" : "Current scope"}</small>
          </div>
          <div class="metric">
            <span>Online</span>
            <strong>${onlineValue === null ? "—" : formatNum(onlineValue)}</strong>
            <small>${countNote(onlineValue, fromPage)}</small>
          </div>
          <div class="metric">
            <span>Offline</span>
            <strong>${offlineValue === null ? "—" : formatNum(offlineValue)}</strong>
            <small>${countNote(offlineValue, fromPage)}</small>
          </div>`;

        const scope = document.getElementById("devices-scope");
        if (scope) {
          scope.textContent = hasFilters ? "Filtered view" : "Current scope";
        }
        const count = document.getElementById("devices-count");
        if (count) {
          count.textContent = total
            ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
            : "0 shown";
        }
        const note = document.getElementById("devices-note-text");
        if (note) {
          note.textContent =
            fromPage === null
              ? `Counts come from the device records${hasFilters ? " and reflect the current filters" : ""}. Loading full status totals… Serial, platform, and last seen come from each device record.`
              : fromPage
                ? "Counts come from the device records currently loaded. Full status totals were unavailable, so online and offline numbers reflect this page only. Serial, platform, and last seen come from each device record."
                : `Counts come from the device records${hasFilters ? " and reflect the current filters" : ""}. ${statusFiltered ? "Online and offline totals ignore the status filter so they stay comparable; other statuses remain in the total." : "Other statuses remain in the total."} Serial, platform, and last seen come from each device record.`;
        }
      };

      render(null, null, null);

      let onlineTotal: number | null = null;
      let offlineTotal: number | null = null;
      try {
        const [onlineData, offlineData] = await Promise.all([
          api(`/api/devices?${countQuery()}&status=online`),
          api(`/api/devices?${countQuery()}&status=offline`)
        ]);
        if (seq !== devicesSnapshotSeq) {
          return;
        }
        onlineTotal = totalOf(onlineData);
        offlineTotal = totalOf(offlineData);
      } catch {
        if (seq !== devicesSnapshotSeq) {
          return;
        }
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage = onlineTotal === null || offlineTotal === null;
      const onlineCount = fromPage
        ? items.filter((d) => d.status === "online").length
        : onlineTotal ?? 0;
      const offlineCount = fromPage
        ? items.filter((d) => d.status === "offline").length
        : offlineTotal ?? 0;
      render(onlineCount, offlineCount, fromPage);
    };

    const devicesList = createListController({
      name: "devices",
      endpoint: "/api/devices",
      listId: "devices-list",
      onLoad: (data, items, state) => {
        loadDevicesSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("devices-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map((d) => {
            const serial = d.serial ? String(d.serial) : "";
            const platform = d.platform ? String(d.platform) : "";
            return `<tr>
              <td>
                <a href="device-detail.html?id=${idParam(d.id || "")}">${escapeHtml(d.name || "—")}</a>
                <span class="devices-row-note mono">${escapeHtml(shortId(d.id))}</span>
              </td>
              <td><span class="devices-serial">${serial ? escapeHtml(serial) : "—"}</span></td>
              <td><span class="devices-platform">${platform ? escapeHtml(platform) : "—"}</span></td>
              <td>${statusBadge(d.status)}</td>
              <td><span class="devices-seen">${escapeHtml(displayTimestamp(d.last_seen_at))}</span></td>
            </tr>`;
          })
          .join("");
      }
    });

    let automationSnapshotSeq = 0;
    const loadAutomationSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("automation-metrics");
      if (!metrics) {
        return;
      }
      const seq = ++automationSnapshotSeq;

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status);
      const isFilter = ([key, value]: [string, unknown]) => value && key !== "status" && key !== "sort";
      const hasFilters =
        statusFiltered ||
        Object.entries(state.preset).some(isFilter) ||
        Object.entries(state.filters).some(isFilter);

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (isFilter([key, value])) {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      const countNote = (value: number | null, fromPage: boolean | null) => {
        if (value === null) {
          return "Loading…";
        }
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all jobs";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No jobs";
      };

      const render = (runningValue: number | null, pausedValue: number | null, fromPage: boolean | null) => {
        const updated = document.getElementById("automation-updated");
        if (updated) {
          updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
        }
        metrics.innerHTML = `
          <div class="metric">
            <span>${hasFilters ? "Matching jobs" : "Total jobs"}</span>
            <strong>${formatNum(total)}</strong>
            <small>${hasFilters ? "Current filters" : "Current scope"}</small>
          </div>
          <div class="metric">
            <span>Running</span>
            <strong>${runningValue === null ? "—" : formatNum(runningValue)}</strong>
            <small>${countNote(runningValue, fromPage)}</small>
          </div>
          <div class="metric">
            <span>Paused</span>
            <strong>${pausedValue === null ? "—" : formatNum(pausedValue)}</strong>
            <small>${countNote(pausedValue, fromPage)}</small>
          </div>`;

        const scope = document.getElementById("automation-scope");
        if (scope) {
          scope.textContent = hasFilters ? "Filtered view" : "Current scope";
        }
        const count = document.getElementById("automation-count");
        if (count) {
          count.textContent = total
            ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
            : "0 shown";
        }
        const note = document.getElementById("automation-note-text");
        if (note) {
          note.textContent =
            fromPage === null
              ? `Counts come from the automation job records${hasFilters ? " and reflect the current filters" : ""}. Loading full status totals… Type, schedule, creator, and device come from each job record; IDs are shortened.`
              : fromPage
                ? "Counts come from the automation job records currently loaded. Full status totals were unavailable, so running and paused numbers reflect this page only. Type, schedule, creator, and device come from each job record; IDs are shortened."
                : `Counts come from the automation job records${hasFilters ? " and reflect the current filters" : ""}. ${statusFiltered ? "Running and paused totals ignore the status filter so they stay comparable; other statuses remain in the total." : "Other statuses remain in the total."} Type, schedule, creator, and device come from each job record; IDs are shortened.`;
        }
      };

      render(null, null, null);

      let runningTotal: number | null = null;
      let pausedTotal: number | null = null;
      try {
        const [runningData, pausedData] = await Promise.all([
          api(`/api/automation/jobs?${countQuery()}&status=running`),
          api(`/api/automation/jobs?${countQuery()}&status=paused`)
        ]);
        if (seq !== automationSnapshotSeq) {
          return;
        }
        runningTotal = totalOf(runningData);
        pausedTotal = totalOf(pausedData);
      } catch {
        if (seq !== automationSnapshotSeq) {
          return;
        }
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage = runningTotal === null || pausedTotal === null;
      const runningCount = fromPage
        ? items.filter((j) => j.status === "running").length
        : runningTotal ?? 0;
      const pausedCount = fromPage
        ? items.filter((j) => j.status === "paused").length
        : pausedTotal ?? 0;
      render(runningCount, pausedCount, fromPage);
    };

    const automationList = createListController({
      name: "automation",
      endpoint: "/api/automation/jobs",
      listId: "automation-list",
      onLoad: (data, items, state) => {
        loadAutomationSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("automation-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map((j) => {
            const schedule = j.schedule ? String(j.schedule) : "";
            return `<tr>
              <td>
                <a href="job-detail.html?id=${idParam(j.id || "")}">${escapeHtml(j.name || "—")}</a>
                <span class="automation-row-note mono">${escapeHtml(shortId(j.id))}</span>
              </td>
              <td><span class="automation-type">${humanLabel(j.type)}</span></td>
              <td><span class="automation-schedule">${schedule ? escapeHtml(schedule) : "—"}</span></td>
              <td>${statusBadge(j.status)}</td>
              <td><span class="automation-ref mono">${escapeHtml(shortId(j.creator_id))}</span></td>
              <td><span class="automation-ref mono">${escapeHtml(shortId(j.device_id))}</span></td>
            </tr>`;
          })
          .join("");
      }
    });

    let integrationsSnapshotSeq = 0;
    const loadIntegrationsSnapshot = async (data: DashboardRecord, items: DashboardRecord[], state: DashboardListState) => {
      const metrics = document.getElementById("integrations-metrics");
      if (!metrics) {
        return;
      }
      const seq = ++integrationsSnapshotSeq;

      const total = Number(data?.total ?? items.length) || 0;
      const statusFiltered = Boolean(state.filters.status);
      const isFilter = ([key, value]: [string, unknown]) => value && key !== "status" && key !== "sort";
      const hasFilters =
        statusFiltered ||
        Object.entries(state.preset).some(isFilter) ||
        Object.entries(state.filters).some(isFilter);

      const countQuery = () => {
        const params = new URLSearchParams();
        params.set("page", "1");
        params.set("limit", "1");
        Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
          if (isFilter([key, value])) {
            params.set(key, String(value));
          }
        });
        return params.toString();
      };

      const countNote = (value: number | null, fromPage: boolean | null) => {
        if (value === null) {
          return "Loading…";
        }
        if (fromPage) {
          return "Current page";
        }
        if (statusFiltered) {
          return "Across all connections";
        }
        return total ? `${Math.round((value / total) * 100)}% of total` : "No connections";
      };

      const render = (connectedValue: number | null, errorValue: number | null, fromPage: boolean | null) => {
        const updated = document.getElementById("integrations-updated");
        if (updated) {
          updated.textContent = `Updated ${new Date().toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;
        }
        metrics.innerHTML = `
          <div class="metric">
            <span>${hasFilters ? "Matching connections" : "Total connections"}</span>
            <strong>${formatNum(total)}</strong>
            <small>${hasFilters ? "Current filters" : "Current scope"}</small>
          </div>
          <div class="metric">
            <span>Connected</span>
            <strong>${connectedValue === null ? "—" : formatNum(connectedValue)}</strong>
            <small>${countNote(connectedValue, fromPage)}</small>
          </div>
          <div class="metric">
            <span>Error</span>
            <strong>${errorValue === null ? "—" : formatNum(errorValue)}</strong>
            <small>${countNote(errorValue, fromPage)}</small>
          </div>`;

        const scope = document.getElementById("integrations-scope");
        if (scope) {
          scope.textContent = hasFilters ? "Filtered view" : "Current scope";
        }
        const count = document.getElementById("integrations-count");
        if (count) {
          count.textContent = total
            ? `${formatNum(items.length)} shown${total > items.length ? ` of ${formatNum(total)}` : ""}`
            : "0 shown";
        }
        const note = document.getElementById("integrations-note-text");
        if (note) {
          note.textContent =
            fromPage === null
              ? `Counts come from the integration records${hasFilters ? " and reflect the current filters" : ""}. Loading full status totals… The table shows the stored type, status, creator, and number of config fields; values are never displayed and IDs are shortened.`
              : fromPage
                ? "Counts come from the integration records currently loaded. Full status totals were unavailable, so connected and error numbers reflect this page only. The table shows the stored type, status, creator, and number of config fields; values are never displayed and IDs are shortened."
                : `Counts come from the integration records${hasFilters ? " and reflect the current filters" : ""}. ${statusFiltered ? "Connected and error totals ignore the status filter so they stay comparable; other statuses remain in the total." : "Other statuses remain in the total."} The table shows the stored type, status, creator, and number of config fields; values are never displayed and IDs are shortened.`;
        }
      };

      render(null, null, null);

      let connectedTotal: number | null = null;
      let errorTotal: number | null = null;
      try {
        const [connectedData, errorData] = await Promise.all([
          api(`/api/integrations?${countQuery()}&status=connected`),
          api(`/api/integrations?${countQuery()}&status=error`)
        ]);
        if (seq !== integrationsSnapshotSeq) {
          return;
        }
        connectedTotal = totalOf(connectedData);
        errorTotal = totalOf(errorData);
      } catch {
        if (seq !== integrationsSnapshotSeq) {
          return;
        }
        // Fall back to the loaded page below if count lookups are unavailable.
      }

      const fromPage = connectedTotal === null || errorTotal === null;
      const connectedCount = fromPage
        ? items.filter((i) => i.status === "connected").length
        : connectedTotal ?? 0;
      const errorCount = fromPage ? items.filter((i) => i.status === "error").length : errorTotal ?? 0;
      render(connectedCount, errorCount, fromPage);
    };

    const configFieldCount = (config: unknown) => {
      try {
        const parsed: unknown = JSON.parse(String(config || "{}"));
        const fields =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? Object.keys(parsed).length
            : 0;
        return fields ? `${formatNum(fields)} field${fields === 1 ? "" : "s"}` : "—";
      } catch {
        return "—";
      }
    };

    const integrationsList = createListController({
      name: "integrations",
      endpoint: "/api/integrations",
      listId: "integrations-list",
      onLoad: (data, items, state) => {
        loadIntegrationsSnapshot(data, items, state).catch(() => {});
      },
      render: (items) => {
        const list = document.getElementById("integrations-list");
        if (!list) {
          return;
        }
        list.innerHTML = items
          .map(
            (i) => `<tr>
            <td>
              <b>${humanLabel(i.type)}</b>
              <span class="integrations-row-note mono">${escapeHtml(shortId(i.id))}</span>
            </td>
            <td>${statusBadge(i.status)}</td>
            <td><span class="integrations-ref mono">${escapeHtml(shortId(i.creator_id))}</span></td>
            <td><span class="integrations-config">${escapeHtml(configFieldCount(i.config))}</span></td>
          </tr>`
          )
          .join("");
      }
    });

    let integrationDeliverySeq = 0;
    const loadIntegrationDeliveries = async () => {
      const container = document.getElementById("integrations-deliveries");
      if (!container) {
        return;
      }
      const seq = ++integrationDeliverySeq;
      const count = document.getElementById("integrations-delivery-count");
      const note = document.getElementById("integrations-delivery-note");
      container.innerHTML = '<div class="integrations-delivery-empty">Loading deliveries…</div>';
      if (count) {
        count.textContent = "Loading…";
      }
      if (note) {
        note.textContent = "";
      }

      let deliveries = null;
      try {
        deliveries = await api("/api/integrations/deliveries");
      } catch {
        deliveries = null;
      }
      if (seq !== integrationDeliverySeq) {
        return;
      }

      if (deliveries === null) {
        container.innerHTML =
          '<div class="integrations-delivery-empty">Delivery status not available.</div>';
        if (count) {
          count.textContent = "Unavailable";
        }
        if (note) {
          note.textContent = "The delivery endpoint did not return a response.";
        }
        return;
      }

      const records = Array.isArray(deliveries) ? deliveries : [];
      if (count) {
        count.textContent = `${formatNum(records.length)} recorded`;
      }
      if (note) {
        note.textContent =
          "Delivery records come from the integration delivery endpoint. Status, destination, attempt, HTTP result, and time are shown as recorded.";
      }
      if (!records.length) {
        container.innerHTML =
          '<div class="integrations-delivery-empty">No delivery records found.</div>';
        return;
      }

      container.innerHTML = records
        .map((d) => {
          const http =
            d.http_status === null || d.http_status === undefined
              ? ""
              : `<span>HTTP ${escapeHtml(String(d.http_status))}</span>`;
          return `<div class="integrations-delivery">
            <div class="integrations-delivery-main">
              ${statusBadge(d.status)}
              <span class="integrations-destination">${escapeHtml(d.destination || "—")}</span>
            </div>
            <div class="integrations-delivery-meta">
              <span>Attempt ${formatNum(d.attempt ?? 0)}</span>
              ${http}
              <span>${escapeHtml(displayTimestamp(d.created_at))}</span>
            </div>
            ${d.last_error ? `<p class="integrations-delivery-error">${escapeHtml(d.last_error)}</p>` : ""}
          </div>`;
        })
        .join("");
    };

    const refreshIntegrations = async () => {
      await Promise.all([
        Promise.resolve(integrationsList.refresh()),
        loadIntegrationDeliveries().catch(() => {})
      ]);
    };

    const loadSettings = async () => {
      const user = userData || asUser(await api("/api/auth/me"));
      const el = document.getElementById("settings-metrics");
      if (el && user) {
        el.innerHTML = `
          <div class="metric"><span>Signed in as</span><strong class="is-text">${escapeHtml(user.full_name)}</strong></div>
          <div class="metric"><span>Role</span><strong class="is-text">${escapeHtml(user.role)}</strong></div>`;
      }
    };

    // Function declaration (not const) so the initial pane load can call it
    // before this point in initDashboard is reached.
    function loadPane(id: string): void {
      const map: Record<string, () => unknown> = {
        overview: loadOverview,
        revenue: loadRevenue,
        creators: creatorsList.refresh,
        campaigns: campaignsList.refresh,
        tasks: tasksList.refresh,
        clients: clientsList.refresh,
        devices: devicesList.refresh,
        automation: automationList.refresh,
        integrations: refreshIntegrations,
        settings: loadSettings
      };
      const loader = map[id];
      if (!loader) {
        return;
      }
      setPaneBusy(id, true);
      Promise.resolve()
        .then(loader)
        .catch(() => {
          const notice = document.querySelector(
            `#pane-${id} .no-results, #pane-${id} .empty-state`
          );
          if (notice) {
            notice.textContent = "Data not available right now.";
          }
        })
        .finally(() => setPaneBusy(id, false));
    }

    // Start the initial pane only after every loader above is initialized.
    if (location.hash) {
      const hashPane = location.hash.replace("#", "");
      const hashBtn = document.querySelector<HTMLButtonElement>(`.dash-nav button[data-pane="${hashPane}"]`);
      if (hashBtn && !hashBtn.hidden) {
        openPane(hashPane);
      } else if (firstVisiblePane) {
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
    const websocket = window.AriesWS;
    if (websocket) {
      const refreshLoadedPanes = (ids: string[]) => {
        ids.forEach((id) => {
          if (loaded[id]) {
            loadPane(id);
          }
        });
      };
      const subscriptions = {
        "device.status": ["devices", "overview"],
        "campaigns.changed": ["campaigns", "overview"],
        "tasks.changed": ["tasks", "overview"]
      };
      Object.entries(subscriptions).forEach(([type, ids]) => {
        websocket.on(type, () => refreshLoadedPanes(ids));
      });
      websocket.connect();
    }

    window.addEventListener("hashchange", () => {
      const id = location.hash.replace("#", "");
      if (openPane(id)) {
        return;
      }
      const active = document.querySelector<HTMLButtonElement>(".dash-nav button[data-pane].active:not([hidden])");
      if (active) {
        setWorkspaceContext(active.getAttribute("data-pane") ?? "");
      }
    });
  }

  initDashboard();

  /* Mobile menu */
  const menuToggle = document.querySelector<HTMLButtonElement>(".dash-drawer-toggle");
  const dashSide = document.querySelector<HTMLElement>(".dash-side");
  let overlay: HTMLDivElement | null = null;
  let drawerReturnFocus: HTMLElement | null = null;

  const closeMobileMenu = (restoreFocus = false): void => {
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

  const openMobileMenu = (): void => {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "mobile-nav-overlay";
      document.body.appendChild(overlay);
      overlay.addEventListener("click", () => closeMobileMenu(true));
    }
    drawerReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    menuToggle?.classList.add("open");
    menuToggle?.setAttribute("aria-expanded", "true");
    dashSide?.classList.add("open");
    overlay.classList.add("open");
    setScrollLock("dashboard-nav", true);
    requestAnimationFrame(() =>
      dashSide?.querySelector<HTMLButtonElement>(".dash-nav button[data-pane]:not([hidden])")?.focus()
    );
  };

  menuToggle?.addEventListener("click", () => {
    menuToggle.classList.contains("open") ? closeMobileMenu() : openMobileMenu();
  });

  document.querySelectorAll(".dash-nav button[data-pane]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.innerWidth <= 800) {
        closeMobileMenu();
      }
    });
  });

  document.querySelectorAll<HTMLAnchorElement>(".dash-nav-secondary a").forEach((link) => {
    link.addEventListener("click", () => {
      if (window.innerWidth <= 800) {
        closeMobileMenu();
      }
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 800 && dashSide?.classList.contains("open")) {
      closeMobileMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && dashSide?.classList.contains("open")) {
      closeMobileMenu(true);
    }
  });
})();
