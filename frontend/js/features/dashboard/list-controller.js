(function () {
  "use strict";

  const SEARCH_DEBOUNCE_MS = 300;

  function createListController(config) {
    const {api} = window.Aries || {};
    const ui = window.AriesDashboardUI || {};
    const showFilled = ui.showFilled;
    const showEmpty = ui.showEmpty;
    const setPaneBusy = ui.setPaneBusy;

    const toolbar = document.querySelector(`[data-list="${config.name}"]`);
    const pager = document.querySelector(`[data-pager="${config.name}"]`);
    const noResults = document.getElementById(`${config.name}-no-results`);
    const noResultsText =
      noResults?.textContent || "No results found. Try a different search or filter.";
    const list = document.getElementById(config.listId);
    const state = {
      page: 1,
      limit: config.limit || 20,
      sort: "",
      filters: {},
      preset: {}
    };
    let debounceTimer = null;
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
          params.set(key, value);
        }
      });
      return params.toString();
    };

    const updatePager = (data) => {
      if (!pager) {
        return;
      }
      const total = data.total || 0;
      const from = total ? (data.page - 1) * data.limit + 1 : 0;
      const to = Math.min(data.page * data.limit, total);
      const summary = pager.querySelector('[data-role="summary"]');
      if (summary) {
        summary.textContent = total ? `Showing ${from}–${to} of ${total}` : "0 results";
      }
      const previous = pager.querySelector('[data-role="prev"]');
      const next = pager.querySelector('[data-role="next"]');
      if (previous) {
        previous.disabled = !data.has_prev;
      }
      if (next) {
        next.disabled = !data.has_next;
      }
      pager.hidden = !data.has_next && !data.has_prev;
    };

    const load = async () => {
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
        const data = await api(`${config.endpoint}?${queryString()}`);
        if (requestId !== latestRequest || !data) {
          return;
        }
        const items = Array.isArray(data) ? data : data.items || [];
        config.render(items);
        if (config.onLoad) {
          config.onLoad(data, items, state);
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
      toolbar.querySelectorAll("[data-control]").forEach((control) => {
        const eventName = control.tagName === "INPUT" ? "input" : "change";
        control.addEventListener(eventName, () => {
          const key = control.dataset.control;
          state.filters[key] =
            typeof control.value === "string" ? control.value.trim() : control.value;
          state.page = 1;
          scheduleLoad();
        });
      });
    }

    if (pager) {
      pager.querySelector('[data-role="prev"]')?.addEventListener("click", () => {
        if (state.page > 1) {
          state.page -= 1;
          load();
        }
      });
      pager.querySelector('[data-role="next"]')?.addEventListener("click", () => {
        state.page += 1;
        load();
      });
    }

    return {
      refresh: load,
      setPreset(preset) {
        state.preset = preset || {};
        state.page = 1;
        load();
      }
    };
  }

  window.AriesListController = createListController;
})();
