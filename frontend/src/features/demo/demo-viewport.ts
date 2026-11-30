(function () {
  "use strict";

  interface DemoItem {
    title: string;
    meta: string;
    status: string;
  }

  interface DemoTab {
    id: string;
    label: string;
    items: DemoItem[];
  }

  interface DemoConfig {
    title: string;
    tabs: DemoTab[];
  }

  const page = (window.location.pathname.split("/").pop() || "").toLowerCase();
  const data: Record<string, DemoConfig> = {
    "creators.html": {
      title: "Creators demo viewport",
      tabs: [
        {
          id: "overview",
          label: "Overview",
          items: [
            {title: "M. Voss", meta: "Creator · 3 active campaigns", status: "active"},
            {title: "R. Lane", meta: "Creator · 2 active campaigns", status: "active"},
            {title: "S. Park", meta: "Creator · onboarding complete", status: "ready"}
          ]
        },
        {
          id: "campaigns",
          label: "Campaigns",
          items: [
            {title: "Atlas · September", meta: "Creator: M. Voss · $12,400", status: "approved"},
            {title: "North Atelier launch", meta: "Creator: R. Lane · $8,200", status: "active"}
          ]
        },
        {
          id: "revenue",
          label: "Revenue",
          items: [
            {title: "Gross intake", meta: "Sample period · $20,600", status: "calculated"},
            {title: "Outstanding payouts", meta: "2 creators · $4,820", status: "pending"}
          ]
        }
      ]
    },
    "campaigns.html": {
      title: "Campaigns demo viewport",
      tabs: [
        {
          id: "overview",
          label: "Overview",
          items: [
            {
              title: "Atlas · September",
              meta: "Client: North Atelier · Approved",
              status: "approved"
            },
            {title: "Spring launch", meta: "Client: Meridian · Active", status: "active"}
          ]
        },
        {
          id: "tasks",
          label: "Tasks",
          items: [
            {title: "Confirm payout rail", meta: "Owner: Finance · Open", status: "open"},
            {title: "Final asset review", meta: "Owner: M. Voss · Done", status: "done"}
          ]
        },
        {
          id: "revenue",
          label: "Revenue",
          items: [
            {title: "Campaign value", meta: "$12,400", status: "calculated"},
            {title: "Creator share", meta: "$4,820", status: "ready"}
          ]
        }
      ]
    },
    "tasks.html": {
      title: "Tasks demo viewport",
      tabs: [
        {
          id: "queue",
          label: "Queue",
          items: [
            {
              title: "Confirm Atlas payout rail",
              meta: "Finance · campaign closeout",
              status: "open"
            },
            {title: "Review final assets", meta: "M. Voss · due today", status: "in progress"}
          ]
        },
        {
          id: "blocked",
          label: "Blocked",
          items: [{title: "Client approval", meta: "Waiting on North Atelier", status: "blocked"}]
        },
        {
          id: "done",
          label: "Done",
          items: [{title: "Brief updated", meta: "Completed 15:48", status: "done"}]
        }
      ]
    },
    "clients.html": {
      title: "Clients demo viewport",
      tabs: [
        {
          id: "overview",
          label: "Overview",
          items: [
            {title: "North Atelier", meta: "2 campaigns · active", status: "active"},
            {title: "Meridian", meta: "1 campaign · active", status: "active"}
          ]
        },
        {
          id: "campaigns",
          label: "Campaigns",
          items: [
            {title: "Atlas · September", meta: "North Atelier · approved", status: "approved"}
          ]
        },
        {
          id: "tasks",
          label: "Tasks",
          items: [{title: "Client brief update", meta: "North Atelier · done", status: "done"}]
        }
      ]
    },
    "revenue.html": {
      title: "Revenue demo viewport",
      tabs: [
        {
          id: "summary",
          label: "Summary",
          items: [
            {title: "Gross intake", meta: "Sample period · $20,600", status: "calculated"},
            {title: "Net after fees", meta: "$17,510", status: "calculated"}
          ]
        },
        {
          id: "invoices",
          label: "Invoices",
          items: [{title: "INV-1042", meta: "North Atelier · $12,400", status: "paid"}]
        },
        {
          id: "payouts",
          label: "Payouts",
          items: [{title: "M. Voss", meta: "$4,820 · ready", status: "ready"}]
        }
      ]
    },
    "integration.html": {
      title: "Integrations demo viewport",
      tabs: [
        {
          id: "overview",
          label: "Overview",
          items: [
            {title: "Fanvue", meta: "Credentials stored", status: "not available"},
            {title: "Telegram", meta: "Credentials stored", status: "not available"}
          ]
        },
        {
          id: "deliveries",
          label: "Deliveries",
          items: [
            {title: "campaign.status.changed", meta: "No deliveries recorded", status: "empty"}
          ]
        },
        {
          id: "events",
          label: "Events",
          items: [{title: "campaign.updated", meta: "Audit trail available", status: "recorded"}]
        }
      ]
    }
  };

  const config = data[page];
  if (!config) {
    return;
  }

  function esc(value: unknown): string {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };
    return String(value ?? "").replace(/[&<>"']/g, (char) => entities[char]);
  }

  function renderItems(items: DemoItem[], query: string): string {
    const needle = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (!needle) {
        return true;
      }
      return `${item.title} ${item.meta} ${item.status}`.toLowerCase().includes(needle);
    });
    if (!filtered.length) {
      return "<div class='demo-viewport__item'><strong>No matching demo records</strong><span>Try a different search term.</span></div>";
    }
    return filtered
      .map(
        (item) => `
      <div class="demo-viewport__item" data-status="${esc(item.status)}">
        <div>
          <strong>${esc(item.title)}</strong>
          <span>${esc(item.meta)}</span>
        </div>
        <span class="demo-viewport__status">${esc(item.status)}</span>
      </div>
    `
      )
      .join("");
  }

  function mount() {
    if (document.querySelector(".demo-viewport")) {
      return;
    }
    const anchor = document.querySelector<HTMLElement>("#toast-region") || document.body;
    const section = document.createElement("section");
    section.className = "demo-viewport";
    section.setAttribute("aria-label", config.title);
    section.innerHTML = `
      <div class="demo-viewport__frame">
        <div class="demo-viewport__bar">
          <span class="demo-viewport__title">${esc(config.title)}</span>
          <span class="demo-viewport__badge">Demo / Sample data only</span>
        </div>
        <div class="demo-viewport__tabs" role="tablist">
          ${config.tabs.map((tab, index) => `<button type="button" class="demo-viewport__tab${index === 0 ? " is-active" : ""}" role="tab" aria-selected="${index === 0}" data-tab="${esc(tab.id)}">${esc(tab.label)}</button>`).join("")}
        </div>
        ${config.tabs
          .map(
            (tab, index) => `
          <div class="demo-viewport__panel${index === 0 ? " is-active" : ""}" data-panel="${esc(tab.id)}">
            <div class="demo-viewport__toolbar">
              <input class="demo-viewport__search" type="search" placeholder="Filter demo records" aria-label="Filter demo records" />
            </div>
            <div class="demo-viewport__items">${renderItems(tab.items, "")}</div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
    anchor.parentNode?.insertBefore(section, anchor);

    const tabs = Array.from(section.querySelectorAll<HTMLButtonElement>(".demo-viewport__tab"));
    const panels = Array.from(section.querySelectorAll<HTMLElement>(".demo-viewport__panel"));
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const id = tab.getAttribute("data-tab");
        tabs.forEach((item) => {
          item.classList.toggle("is-active", item === tab);
          item.setAttribute("aria-selected", item === tab ? "true" : "false");
        });
        panels.forEach((panel) => {
          panel.classList.toggle("is-active", panel.getAttribute("data-panel") === id);
        });
      });
    });

    panels.forEach((panel) => {
      const input = panel.querySelector<HTMLInputElement>(".demo-viewport__search");
      const items = panel.querySelector<HTMLElement>(".demo-viewport__items");
      const tab = config.tabs.find((entry) => entry.id === panel.getAttribute("data-panel"));
      if (input && items && tab) {
        input.addEventListener("input", () => {
          items.innerHTML = renderItems(tab.items, input.value);
        });
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
