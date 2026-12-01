(function () {
  "use strict";

  /**
   * Public workspace sandbox.
   *
   * Reads a separate sample fixture and keeps every change in memory for the
   * lifetime of the page. Nothing is written to storage and no backend request
   * is made, so a refresh restores the fixture exactly as shipped.
   */
  const DATA_URL = "data/demo-workspace.json";

  interface DemoRecord {
    id: string;
    title: string;
    detail: string;
    status: string;
  }

  interface DemoCollection {
    id: string;
    label: string;
    records: DemoRecord[];
  }

  interface DemoPageConfig {
    title: string;
    collections: DemoCollection[];
  }

  interface DemoFixture {
    version: number;
    notice: string;
    statuses: string[];
    pages: Record<string, DemoPageConfig>;
  }

  const asObject = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const asString = (value: unknown, fallback = ""): string =>
    typeof value === "string" ? value : fallback;

  function parseRecord(value: unknown): DemoRecord | null {
    const raw = asObject(value);
    const id = asString(raw.id).trim();
    if (!id) {
      return null;
    }
    return {
      id,
      title: asString(raw.title, "Untitled sample record"),
      detail: asString(raw.detail),
      status: asString(raw.status, "open")
    };
  }

  function parseCollection(value: unknown): DemoCollection | null {
    const raw = asObject(value);
    const id = asString(raw.id).trim();
    if (!id) {
      return null;
    }
    const records = Array.isArray(raw.records)
      ? raw.records.map(parseRecord).filter((record): record is DemoRecord => record !== null)
      : [];
    return {id, label: asString(raw.label, id), records};
  }

  function parseFixture(value: unknown): DemoFixture {
    const raw = asObject(value);
    const statuses = Array.isArray(raw.statuses)
      ? raw.statuses.filter((entry): entry is string => typeof entry === "string")
      : [];
    const pagesRaw = asObject(raw.pages);
    const pages: Record<string, DemoPageConfig> = {};
    for (const [key, entry] of Object.entries(pagesRaw)) {
      const page = asObject(entry);
      const collections = Array.isArray(page.collections)
        ? page.collections
            .map(parseCollection)
            .filter((collection): collection is DemoCollection => collection !== null)
        : [];
      pages[key] = {title: asString(page.title, key), collections};
    }
    return {
      version: typeof raw.version === "number" ? raw.version : 1,
      notice: asString(raw.notice),
      statuses,
      pages
    };
  }

  function cloneCollections(collections: DemoCollection[]): DemoCollection[] {
    return collections.map((collection) => ({
      id: collection.id,
      label: collection.label,
      records: collection.records.map((record) => ({...record}))
    }));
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

  let host: HTMLElement | null = null;
  let mountPoint: HTMLElement | null = null;
  let pageKey = "";
  let title = "Workspace sandbox";
  let notice = "";
  let statuses: string[] = [];
  let original: DemoCollection[] = [];
  let collections: DemoCollection[] = [];
  let activeCollection = "";
  let query = "";
  let editing: {collection: string; id: string} | null = null;
  let loading = true;
  let failed = false;

  function currentCollection(): DemoCollection | undefined {
    return collections.find((collection) => collection.id === activeCollection);
  }

  function newId(): string {
    return `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function statusOptions(): string[] {
    const options = [...statuses];
    for (const collection of collections) {
      for (const record of collection.records) {
        if (!options.includes(record.status)) {
          options.push(record.status);
        }
      }
    }
    return options.length ? options : ["open"];
  }

  function renderRecords(): string {
    const collection = currentCollection();
    if (!collection) {
      return '<p class="demo-sandbox__empty">No sample group is available on this page.</p>';
    }
    const needle = query.trim().toLowerCase();
    const records = collection.records.filter((record) =>
      `${record.title} ${record.detail} ${record.status}`.toLowerCase().includes(needle)
    );
    if (!records.length) {
      return '<p class="demo-sandbox__empty">No sample records match this filter.</p>';
    }
    return records
      .map((record) => {
        const isEditing = editing?.collection === collection.id && editing.id === record.id;
        return `
        <article class="demo-sandbox__record${isEditing ? " is-editing" : ""}">
          <div class="demo-sandbox__record-body">
            <strong>${esc(record.title)}</strong>
            <span>${esc(record.detail)}</span>
          </div>
          <span class="demo-sandbox__status" data-status="${esc(record.status)}">${esc(record.status)}</span>
          <div class="demo-sandbox__record-actions">
            <button type="button" class="demo-sandbox__action" data-action="edit" data-id="${esc(record.id)}">Edit</button>
            <button type="button" class="demo-sandbox__action demo-sandbox__action--danger" data-action="delete" data-id="${esc(record.id)}">Delete</button>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderForm(): string {
    const collection = currentCollection();
    const editingId = editing && collection ? editing.id : "";
    const editingRecord = collection
      ? collection.records.find((record) => record.id === editingId)
      : undefined;
    const options = statusOptions()
      .map(
        (status) =>
          `<option value="${esc(status)}"${status === editingRecord?.status ? " selected" : ""}>${esc(status)}</option>`
      )
      .join("");
    return `
      <form class="demo-sandbox__form" data-demo-form>
        <label class="demo-sandbox__field">
          <span>Title</span>
          <input name="title" type="text" maxlength="120" required placeholder="Sample record title" value="${esc(editingRecord?.title || "")}" />
        </label>
        <label class="demo-sandbox__field">
          <span>Detail</span>
          <input name="detail" type="text" maxlength="180" placeholder="Owner, client, or amount" value="${esc(editingRecord?.detail || "")}" />
        </label>
        <label class="demo-sandbox__field">
          <span>Status</span>
          <select name="status">${options}</select>
        </label>
        <div class="demo-sandbox__form-actions">
          <button type="submit" class="demo-sandbox__submit">${editingRecord ? "Save changes" : "Add record"}</button>
          <button type="button" class="demo-sandbox__action" data-action="cancel-edit"${editingRecord ? "" : " hidden"}>Cancel edit</button>
        </div>
      </form>`;
  }

  function render(): void {
    if (!mountPoint) {
      return;
    }
    const collection = currentCollection();
    const count = collection ? collection.records.length : 0;
    const panelId = `demo-sandbox-tab-${esc(activeCollection)}`;
    mountPoint.innerHTML = `
      <p class="demo-sandbox__notice" role="note"><strong>${esc(title)}</strong> ${esc(notice)}</p>
      ${
        failed
          ? '<p class="demo-sandbox__error" role="alert">The sample dataset could not be loaded. Reload the page to try again.</p>'
          : ""
      }
      ${
        loading
          ? `<p class="demo-sandbox__loading">Loading ${esc(title)}…</p>`
          : `
        <div class="demo-sandbox__tabs" role="tablist" aria-label="Sample record groups">
          ${collections
            .map(
              (item) =>
                `<button type="button" id="demo-sandbox-tab-${esc(item.id)}" class="demo-sandbox__tab${item.id === activeCollection ? " is-active" : ""}" role="tab" aria-selected="${item.id === activeCollection}" aria-controls="demo-sandbox-records" data-action="tab" data-id="${esc(item.id)}">${esc(item.label)}</button>`
            )
            .join("")}
        </div>
        <div class="demo-sandbox__workspace">
          ${renderForm()}
          <div class="demo-sandbox__list">
            <div class="demo-sandbox__list-tools">
              <input class="demo-sandbox__search" type="search" data-demo-search placeholder="Filter sample records" aria-label="Filter sample records" value="${esc(query)}" />
              <button type="button" class="demo-sandbox__action" data-action="reset">Reset sample data</button>
            </div>
            <p class="demo-sandbox__count" aria-live="polite">${count} sample record${count === 1 ? "" : "s"}</p>
            <div class="demo-sandbox__records" id="demo-sandbox-records" data-demo-records role="tabpanel" aria-labelledby="${panelId}">${renderRecords()}</div>
          </div>
        </div>`
      }
    `;
  }

  function closestAction(target: EventTarget | null): HTMLElement | null {
    if (!target || typeof (target as Element).closest !== "function") {
      return null;
    }
    return (target as Element).closest<HTMLElement>("[data-action]");
  }

  function handleClick(event: MouseEvent): void {
    const button = closestAction(event.target);
    if (!button || !mountPoint || !button.closest("[data-demo-mount]")) {
      return;
    }
    const action = button.getAttribute("data-action") || "";
    const id = button.getAttribute("data-id") || "";
    if (action === "tab" && id) {
      activeCollection = id;
      query = "";
      editing = null;
      render();
      return;
    }
    if (action === "reset") {
      original = cloneCollections(original);
      collections = cloneCollections(original);
      activeCollection = collections[0]?.id || "";
      query = "";
      editing = null;
      render();
      return;
    }
    if (action === "cancel-edit") {
      editing = null;
      render();
      return;
    }
    const collection = currentCollection();
    if (!collection) {
      return;
    }
    if (action === "delete" && id) {
      collection.records = collection.records.filter((record) => record.id !== id);
      if (editing?.id === id) {
        editing = null;
      }
      render();
      return;
    }
    if (action === "edit" && id && collection.records.some((record) => record.id === id)) {
      editing = {collection: collection.id, id};
      render();
    }
  }

  function handleSubmit(event: Event): void {
    const form = event.target as HTMLFormElement | null;
    if (!form || !form.matches("[data-demo-form]")) {
      return;
    }
    event.preventDefault();
    const collection = currentCollection();
    if (!collection) {
      return;
    }
    const titleInput = form.elements.namedItem("title") as HTMLInputElement | null;
    const detailInput = form.elements.namedItem("detail") as HTMLInputElement | null;
    const statusSelect = form.elements.namedItem("status") as HTMLSelectElement | null;
    const recordTitle = (titleInput?.value || "").trim();
    if (!recordTitle) {
      return;
    }
    const detail = (detailInput?.value || "").trim();
    const status = statusSelect?.value || "open";
    if (editing && editing.collection === collection.id) {
      const record = collection.records.find((item) => item.id === editing?.id);
      if (record) {
        record.title = recordTitle;
        record.detail = detail;
        record.status = status;
      }
    } else {
      collection.records.unshift({id: newId(), title: recordTitle, detail, status});
    }
    editing = null;
    query = "";
    render();
  }

  function handleInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (!input || !input.matches("[data-demo-search]")) {
      return;
    }
    query = input.value;
    const container = mountPoint?.querySelector<HTMLElement>("[data-demo-records]");
    if (container) {
      container.innerHTML = renderRecords();
    }
  }

  function load(): void {
    fetch(DATA_URL, {credentials: "same-origin", cache: "no-store"})
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Sample dataset request failed: ${response.status}`);
        }
        return response.json() as Promise<unknown>;
      })
      .then((parsed) => {
        const fixture = parseFixture(parsed);
        const page = fixture.pages[pageKey];
        notice = fixture.notice;
        statuses = fixture.statuses;
        if (!page || !page.collections.length) {
          failed = true;
          loading = false;
          render();
          return;
        }
        original = cloneCollections(page.collections);
        collections = cloneCollections(original);
        activeCollection = collections[0].id;
        loading = false;
        failed = false;
        render();
      })
      .catch(() => {
        failed = true;
        loading = false;
        render();
      });
  }

  function mount(): void {
    host = document.querySelector<HTMLElement>("[data-demo-page]");
    mountPoint = document.querySelector<HTMLElement>("[data-demo-mount]");
    if (!host || !mountPoint) {
      return;
    }
    pageKey = (host.getAttribute("data-demo-page") || "").trim();
    title = host.getAttribute("aria-label") || "Workspace sandbox";
    render();
    mountPoint.addEventListener("click", handleClick);
    mountPoint.addEventListener("submit", handleSubmit);
    mountPoint.addEventListener("input", handleInput);
    load();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, {once: true});
  } else {
    mount();
  }
})();
