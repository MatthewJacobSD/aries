(function () {
  "use strict";

  /**
   * Public home-page demo.
   *
   * Renders a miniature Aries desk from a separate sample fixture. Every change
   * stays in memory for the lifetime of the page load: no backend calls, no
   * browser storage, and a refresh restores the fixture exactly as shipped.
   */
  const DATA_URL = "data/home-demo.json";

  interface SnapshotMetric {
    label: string;
    value: string;
    detail: string;
  }

  interface SampleItem {
    id: string;
    title: string;
    area: string;
    status: string;
  }

  interface FlowStep {
    label: string;
    detail: string;
  }

  interface LedgerRow {
    label: string;
    status: string;
  }

  interface DemoFixture {
    version: number;
    notice: string;
    snapshot: SnapshotMetric[];
    statuses: string[];
    areas: string[];
    items: SampleItem[];
    flow: FlowStep[];
    ledger: LedgerRow[];
  }

  const asObject = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const asString = (value: unknown, fallback = ""): string =>
    typeof value === "string" ? value : fallback;

  function parseSnapshotMetric(value: unknown): SnapshotMetric | null {
    const raw = asObject(value);
    const label = asString(raw.label).trim();
    if (!label) {
      return null;
    }
    return {
      label,
      value: asString(raw.value),
      detail: asString(raw.detail)
    };
  }

  function parseItem(value: unknown): SampleItem | null {
    const raw = asObject(value);
    const id = asString(raw.id).trim();
    if (!id) {
      return null;
    }
    return {
      id,
      title: asString(raw.title, "Untitled sample item"),
      area: asString(raw.area, "Campaigns"),
      status: asString(raw.status, "Open")
    };
  }

  function parseFlowStep(value: unknown): FlowStep | null {
    const raw = asObject(value);
    const label = asString(raw.label).trim();
    if (!label) {
      return null;
    }
    return {label, detail: asString(raw.detail)};
  }

  function parseLedgerRow(value: unknown): LedgerRow | null {
    const raw = asObject(value);
    const label = asString(raw.label).trim();
    if (!label) {
      return null;
    }
    return {label, status: asString(raw.status, "Recorded")};
  }

  function parseStringList(value: unknown): string[] {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
  }

  function parseFixture(value: unknown): DemoFixture {
    const raw = asObject(value);
    const parseList = <T>(entries: unknown, parser: (entry: unknown) => T | null): T[] =>
      Array.isArray(entries)
        ? entries.map(parser).filter((entry): entry is T => entry !== null)
        : [];

    return {
      version: typeof raw.version === "number" ? raw.version : 1,
      notice: asString(raw.notice),
      snapshot: parseList(raw.snapshot, parseSnapshotMetric),
      statuses: parseStringList(raw.statuses),
      areas: parseStringList(raw.areas),
      items: parseList(raw.items, parseItem),
      flow: parseList(raw.flow, parseFlowStep),
      ledger: parseList(raw.ledger, parseLedgerRow)
    };
  }

  function cloneFixture(fixture: DemoFixture): DemoFixture {
    return {
      version: fixture.version,
      notice: fixture.notice,
      snapshot: fixture.snapshot.map((metric) => ({...metric})),
      statuses: [...fixture.statuses],
      areas: [...fixture.areas],
      items: fixture.items.map((item) => ({...item})),
      flow: fixture.flow.map((step) => ({...step})),
      ledger: fixture.ledger.map((row) => ({...row}))
    };
  }

  function esc(value: unknown): string {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };
    return String(value ?? "").replace(/[&<>"']/g, (char) => entities[char] || char);
  }

  let root: HTMLElement | null = null;
  let original: DemoFixture | null = null;
  let state: DemoFixture | null = null;
  let query = "";

  function setStatus(message: string): void {
    const region = root?.querySelector<HTMLElement>("[data-demo-status]");
    if (region) {
      region.textContent = message;
    }
  }

  function metricValue(index: number, fallback: string): string {
    const metric = state?.snapshot[index];
    return metric && metric.value ? metric.value : fallback;
  }

  function renderMetrics(): void {
    const container = root?.querySelector<HTMLElement>("[data-demo-metrics]");
    if (!container || !state) {
      return;
    }

    const outstanding = state.items.filter((item) => item.status !== "Done").length;
    const values = [
      String(state.items.length),
      String(outstanding),
      metricValue(2, "—")
    ];

    container.innerHTML = state.snapshot
      .map(
        (metric, index) => `
          <article class="home-demo-metric">
            <span>${esc(metric.label)}</span>
            <strong>${esc(values[index] || metric.value || "—")}</strong>
            <small>${esc(metric.detail)}</small>
          </article>
        `
      )
      .join("");
  }

  function renderItems(): void {
    const list = root?.querySelector<HTMLElement>("[data-demo-list]");
    if (!list || !state) {
      return;
    }

    const needle = query.trim().toLowerCase();
    const visible = state.items.filter((item) =>
      `${item.title} ${item.area}`.toLowerCase().includes(needle)
    );

    list.innerHTML = visible
      .map((item) => {
        const isDone = item.status === "Done";
        return `
          <li class="home-demo-item">
            <span class="home-task-mark" aria-hidden="true"></span>
            <span class="home-task-copy">
              <strong>${esc(item.title)}</strong>
              <small>${esc(item.area)}</small>
            </span>
            <span class="home-chip" data-demo-chip="${esc(item.status)}">${esc(item.status)}</span>
            <span class="home-demo-item-actions">
              <button
                type="button"
                class="home-demo-action"
                data-demo-action="advance"
                data-id="${esc(item.id)}"
                ${isDone ? "disabled" : ""}
              >
                ${isDone ? "Done" : "Advance"}
              </button>
              <button
                type="button"
                class="home-demo-action home-demo-action--danger"
                data-demo-action="delete"
                data-id="${esc(item.id)}"
              >
                Remove
              </button>
            </span>
          </li>
        `;
      })
      .join("");

    const empty = root?.querySelector<HTMLElement>("[data-demo-empty]");
    if (empty) {
      empty.hidden = visible.length > 0;
      empty.textContent = needle
        ? "No sample items match this filter."
        : "No sample items need attention.";
    }

    const count = root?.querySelector<HTMLElement>("[data-demo-count]");
    if (count) {
      count.textContent = `${visible.length} of ${state.items.length} sample items`;
    }
  }

  function renderFlow(): void {
    const container = root?.querySelector<HTMLElement>("[data-demo-flow]");
    if (!container || !state) {
      return;
    }
    container.innerHTML = state.flow
      .map(
        (step) => `
          <li>
            <strong>${esc(step.label)}</strong>
            <small>${esc(step.detail)}</small>
          </li>
        `
      )
      .join("");
  }

  function renderLedger(): void {
    const container = root?.querySelector<HTMLElement>("[data-demo-ledger]");
    if (!container || !state) {
      return;
    }
    container.innerHTML = state.ledger
      .map(
        (row) => `
          <div class="home-ledger-row">
            <span>${esc(row.label)}</span>
            <span class="home-chip${row.status === "Pending" ? " home-chip-wait" : ""}">${esc(
              row.status
            )}</span>
          </div>
        `
      )
      .join("");
  }

  function renderAreas(): void {
    const select = root?.querySelector<HTMLSelectElement>("[data-demo-area]");
    if (!select || !state || state.areas.length === 0) {
      return;
    }
    select.innerHTML = state.areas
      .map((area) => `<option value="${esc(area)}">${esc(area)}</option>`)
      .join("");
  }

  function render(): void {
    renderMetrics();
    renderItems();
    renderFlow();
    renderLedger();
  }

  function handleClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element) || !root) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("button[data-demo-action]");
    if (!button || !button.closest("[data-home-demo]") || !state) {
      return;
    }

    const action = button.getAttribute("data-demo-action");
    const id = button.getAttribute("data-id") || "";

    if (action === "reset" && original) {
      state = cloneFixture(original);
      query = "";
      const filter = root.querySelector<HTMLInputElement>("[data-demo-filter]");
      if (filter) {
        filter.value = "";
      }
      render();
      setStatus("Sample data reset. Nothing outside this demo was changed.");
      return;
    }

    if (action === "delete") {
      const removed = state.items.find((item) => item.id === id);
      state.items = state.items.filter((item) => item.id !== id);
      render();
      setStatus(removed ? `Removed “${removed.title}” from the sample desk.` : "Sample item removed.");
      return;
    }

    if (action === "advance") {
      const item = state.items.find((entry) => entry.id === id);
      if (!item) {
        return;
      }
      const index = state.statuses.indexOf(item.status);
      if (index >= 0 && index < state.statuses.length - 1) {
        item.status = state.statuses[index + 1];
      } else if (index < 0) {
        item.status = state.statuses[0] || "Done";
      }
      render();
      setStatus(`“${item.title}” moved to ${item.status}.`);
    }
  }

  function handleSubmit(event: Event): void {
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !root || !state) {
      return;
    }

    const data = new FormData(form);
    const title = asString(data.get("title")).trim();
    const area = asString(data.get("area")).trim() || "Campaigns";
    if (!title) {
      setStatus("Enter a sample item name before adding it.");
      return;
    }

    const item: SampleItem = {
      id: `home-demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: title.slice(0, 80),
      area,
      status: state.statuses[0] || "Open"
    };
    state.items.unshift(item);
    form.reset();
    query = "";
    const filter = root.querySelector<HTMLInputElement>("[data-demo-filter]");
    if (filter) {
      filter.value = "";
    }
    render();
    setStatus(`Added “${item.title}” to the sample desk.`);
  }

  function handleFilter(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.matches("[data-demo-filter]")) {
      return;
    }
    query = input.value;
    renderItems();
  }

  function showLoadError(): void {
    const list = root?.querySelector<HTMLElement>("[data-demo-list]");
    if (list) {
      list.innerHTML =
        '<li class="home-demo-error">The sample desk could not be loaded. Reload the page to try again.</li>';
    }
    setStatus("The sample desk could not be loaded.");
  }

  async function init(): Promise<void> {
    root = document.querySelector<HTMLElement>("[data-home-demo]");
    if (!root) {
      return;
    }

    root.addEventListener("click", handleClick);
    root.addEventListener("submit", handleSubmit);
    root.addEventListener("input", handleFilter);

    try {
      const response = await fetch(DATA_URL, {cache: "no-store"});
      if (!response.ok) {
        throw new Error(`Demo fixture request failed with ${response.status}`);
      }
      original = parseFixture(await response.json());
      state = cloneFixture(original);
      renderAreas();
      render();
    } catch {
      showLoadError();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => void init(), {once: true});
  } else {
    void init();
  }
})();
