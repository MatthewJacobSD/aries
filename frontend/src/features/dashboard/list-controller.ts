(function () {
  "use strict";

  const SEARCH_DEBOUNCE_MS = 300;

  interface ListState {
    page: number;
    limit: number;
    sort: string;
    filters: AriesRecord;
    preset: AriesRecord;
  }

  interface ListResponse extends AriesRecord {
    items?: AriesRecord[];
    total?: number;
    page?: number;
    limit?: number;
    has_prev?: boolean;
    has_next?: boolean;
  }

  type ListData = AriesRecord[] | ListResponse;

  function createListController(config: AriesListControllerOptions): AriesListController {
    const {api} = window.Aries;
    const {showFilled, showEmpty, setPaneBusy} = window.AriesDashboardUI!;

    const toolbar = document.querySelector<HTMLElement>(`[data-list="${config.name}"]`);
    const pager = document.querySelector<HTMLElement>(`[data-pager="${config.name}"]`);
    const noResults = document.getElementById(`${config.name}-no-results`);
    const noResultsText =
      noResults?.textContent || "No results found. Try a different search or filter.";
    const list = document.getElementById(config.listId);
    const state: ListState = {
      page: 1,
      limit: config.limit || 20,
      sort: "",
      filters: {},
      preset: {}
    };
    let debounceTimer: number | undefined;
    let latestRequest = 0;

    const hasFilters = () =>
      Object.values(state.filters).some(Boolean) || Object.keys(state.preset).length > 0;

    const queryString = () => {
      const params = new URLSearchParams();
      params.set("page", String(state.page));
      params.set("limit", String(state.limit));
      if (state.sort) {
        params.set("sort", state.sort);
      }
      Object.entries({...state.preset, ...state.filters}).forEach(([key, value]) => {
        if (value) {
          params.set(key, String(value));
        }
      });
      return params.toString();
    };

    const updatePager = (data: ListData) => {
      if (!pager) {
        return;
      }
      const response = data as ListResponse;
      const total = response.total || 0;
      const from = total ? ((response.page || 1) - 1) * (response.limit || 0) + 1 : 0;
      const to = Math.min((response.page || 1) * (response.limit || 0), total);
      const summary = pager.querySelector('[data-role="summary"]');
      if (summary) {
        summary.textContent = total ? `Showing ${from}–${to} of ${total}` : "0 results";
      }
      const previous = pager.querySelector<HTMLButtonElement>('[data-role="prev"]');
      const next = pager.querySelector<HTMLButtonElement>('[data-role="next"]');
      if (previous) {
        previous.disabled = !response.has_prev;
      }
      if (next) {
        next.disabled = !response.has_next;
      }
      pager.hidden = !response.has_next && !response.has_prev;
    };

    const load = async (): Promise<void> => {
      const requestId = ++latestRequest;
      const filtered = hasFilters();
      setPaneBusy(config.name, true);
      if (list) {
        list.setAttribute("aria-busy", "true");
      }
      if (noResults && filtered) {
        noResults.hidden = false;
        noResults.textContent = "Searching…";
      }
      try {
        const data = (await api(`${config.endpoint}?${queryString()}`)) as ListData | null;
        if (requestId !== latestRequest || !data) {
          return;
        }
        const items = Array.isArray(data) ? data : data.items || [];
        config.render(items);
        if (config.onLoad) {
          config.onLoad(data as AriesRecord, items, state);
        }
        if (!items.length && !filtered) {
          showEmpty(config.name);
          return;
        }
        showFilled(config.name);
        if (!items.length) {
          if (noResults) {
            noResults.hidden = false;
            noResults.textContent = noResultsText;
          }
          if (list) {
            list.hidden = true;
          }
          if (pager) {
            pager.hidden = true;
          }
          return;
        }
        if (noResults) {
          noResults.hidden = true;
          noResults.textContent = noResultsText;
        }
        if (list) {
          list.hidden = false;
        }
        updatePager(data);
      } finally {
        if (requestId === latestRequest) {
          setPaneBusy(config.name, false);
          if (list) {
            list.removeAttribute("aria-busy");
          }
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
      toolbar
        .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
          "[data-control]"
        )
        .forEach((control) => {
          const eventName = control.tagName === "INPUT" ? "input" : "change";
          control.addEventListener(eventName, () => {
            const key = control.dataset.control as string;
            const value: unknown = control.value;
            state.filters[key] = typeof value === "string" ? value.trim() : value;
            state.page = 1;
            scheduleLoad();
          });
        });
    }

    if (pager) {
      pager.querySelector<HTMLButtonElement>('[data-role="prev"]')?.addEventListener("click", () => {
        if (state.page > 1) {
          state.page -= 1;
          load();
        }
      });
      pager.querySelector<HTMLButtonElement>('[data-role="next"]')?.addEventListener("click", () => {
        state.page += 1;
        load();
      });
    }

    return {
      refresh: load,
      setPreset(preset: AriesRecord) {
        state.preset = preset || {};
        state.page = 1;
        load();
      }
    };
  }

  window.AriesListController = createListController;
})();
