"use strict";
(function () {
  "use strict";
  /**
   * Shared, curated Aries assistant knowledge.
   *
   * Answers live in data/aries-knowledge.json, separately from the chat UI.
   * This loader performs local phrase matching only; it is not an AI backend,
   * does not query private records, and does not perform actions.
   */
  const DATA_URL = "data/aries-knowledge.json";
  /* The assistant is paused until its own design is finished. */
  const ASSISTANT_PAUSED = true;
  const PAUSED_MESSAGE =
    "The Aries assistant is temporarily unavailable while we finish its design. For help with your account, please email contact@aries.example.";
  const DEFAULT_EMAIL = "contact@aries.example";
  const DEFAULT_FALLBACK =
    "I don't currently have verified information about that Aries feature. I don't want to give you incorrect instructions. Please contact Aries support for further assistance.";
  const DEFAULT_ALIASES = {
    overview: "Overview",
    revenue: "Revenue",
    creator: "Creators",
    creators: "Creators",
    campaign: "Campaigns",
    campaigns: "Campaigns",
    task: "Tasks",
    tasks: "Tasks",
    client: "Clients",
    clients: "Clients",
    device: "Devices",
    devices: "Devices",
    automation: "Automations",
    automations: "Automations",
    integration: "Integrations",
    integrations: "Integrations",
    setting: "Settings",
    settings: "Settings",
    profile: "Profile"
  };
  const asRecord = (value) => (value && typeof value === "object" ? value : {});
  let data = null;
  let attempted = false;
  let pending = null;
  function normalize(value) {
    return String(value || "")
      .replace(/[’‘]/g, "'")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }
  function toArray(value) {
    if (Array.isArray(value)) {
      return value;
    }
    return value === undefined || value === null ? [] : [value];
  }
  function fallback(name) {
    const fallbacks = asRecord(data?.fallbacks);
    const value = fallbacks[String(name)];
    return typeof value === "string" ? value : DEFAULT_FALLBACK;
  }
  function load() {
    if (attempted) {
      return pending || Promise.resolve(data);
    }
    attempted = true;
    pending = fetch(DATA_URL, {credentials: "same-origin", cache: "no-cache"})
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Knowledge request failed: ${response.status}`);
        }
        return response.json();
      })
      .then((parsed) => {
        if (!parsed || typeof parsed !== "object") {
          return null;
        }
        data = parsed;
        return data;
      })
      .catch(() => {
        data = null;
        return null;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }
  function allQuestions(categoryIds) {
    const categories = asRecord(data?.categories);
    const ids =
      Array.isArray(categoryIds) && categoryIds.length ? categoryIds : Object.keys(categories);
    return ids.flatMap((id) => {
      const category = asRecord(categories[String(id)]);
      return toArray(category.questions).map((question) => {
        const item = asRecord(question);
        return {...item, id: item.id || id};
      });
    });
  }
  function resolveContext(raw) {
    const key = normalize(raw);
    const aliases = {...DEFAULT_ALIASES, ...asRecord(asRecord(data?.contexts).aliases)};
    if (!key) {
      const fallbackContext = asRecord(data?.contexts).default;
      return typeof fallbackContext === "string" ? fallbackContext : "Overview";
    }
    const value = aliases[key] || aliases[key.replace(/[-_]+/g, " ")] || key;
    return String(value);
  }
  function interpolate(text, context) {
    return String(text || "").replace(/\{context\}/g, context || "current dashboard section");
  }
  function scoreQuestion(item, query, context) {
    const question = normalize(item.question);
    let score = 0;
    let keywordMatched = false;
    if (query === question) {
      score += 120;
    } else if (question.length > 8 && query.includes(question)) {
      score += 80;
    }
    toArray(item.keywords).forEach((rawKeyword) => {
      const keyword = normalize(rawKeyword);
      if (!keyword || !query.includes(keyword)) {
        return;
      }
      keywordMatched = true;
      score += Math.min(30, 12 + keyword.length * 2);
    });
    if (keywordMatched && typeof item.priority === "number") {
      score += item.priority;
    }
    if (score > 0 && context && toArray(item.contexts).includes(context)) {
      score += 15;
    }
    return score;
  }
  async function answerFor(text, options = {}) {
    if (ASSISTANT_PAUSED) {
      return {
        answer: PAUSED_MESSAGE,
        known: false,
        id: "assistant.paused",
        category: null
      };
    }
    await load();
    const query = normalize(text);
    const categories = toArray(options.categories);
    const context = options.context ? resolveContext(options.context) : "";
    const miss = {
      answer: fallback("unknown"),
      known: false,
      id: "fallback.unknown",
      category: null
    };
    if (!query) {
      return miss;
    }
    let best;
    let bestScore = 0;
    allQuestions(categories).forEach((item) => {
      const score = scoreQuestion(item, query, context);
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    });
    const matched = best;
    if (!matched || bestScore < 15) {
      return miss;
    }
    const categoriesRecord = asRecord(data?.categories);
    const category =
      Object.keys(categoriesRecord).find((id) =>
        toArray(asRecord(categoriesRecord[id]).questions).some(
          (item) => asRecord(item).id === matched.id
        )
      ) || null;
    return {
      answer: interpolate(matched.answer, context),
      known: true,
      id: String(matched.id),
      question: String(matched.question || ""),
      category
    };
  }
  function questions(options = {}) {
    if (!data) {
      return [];
    }
    const categories = toArray(options.categories);
    const context = options.context ? resolveContext(options.context) : "";
    const wantedIds = toArray(options.ids);
    const pool = allQuestions(categories);
    const byId = new Map(pool.map((item) => [item.id, item]));
    const selected = [];
    const seen = new Set();
    const add = (item) => {
      if (!item || seen.has(String(item.id))) {
        return;
      }
      seen.add(String(item.id));
      selected.push(item);
    };
    wantedIds.forEach((id) => add(byId.get(String(id))));
    if (context) {
      pool
        .filter((item) => Boolean(item.featured) && toArray(item.contexts).includes(context))
        .forEach(add);
    }
    pool.filter((item) => Boolean(item.featured)).forEach(add);
    pool.forEach(add);
    const limitOption = options.limit;
    const limit =
      typeof limitOption === "number" && Number.isInteger(limitOption) && limitOption >= 0
        ? limitOption
        : selected.length;
    return selected.slice(0, limit).map((item) => ({
      id: item.id,
      question: item.question,
      answer: interpolate(item.answer, context),
      contexts: toArray(item.contexts)
    }));
  }
  function contextConfig(name) {
    const key = name ? resolveContext(name) : asRecord(data?.contexts).default || "Overview";
    const config = asRecord(asRecord(asRecord(data?.contexts).labels)[String(key)]);
    return Object.keys(config).length ? config : null;
  }
  window.AriesKnowledge = {
    DATA_URL,
    load,
    ready: load,
    answerFor,
    questions,
    resolveContext,
    contextConfig,
    get supportEmail() {
      const email = data?.supportEmail;
      return typeof email === "string" ? email : DEFAULT_EMAIL;
    },
    get fallback() {
      return fallback("unknown");
    },
    get status() {
      return {loaded: Boolean(data), attempted, url: DATA_URL};
    }
  };
})();

"use strict";
(function () {
  "use strict";
  /**
   * Automated Aries support.
   *
   * Answers come from the curated knowledge file loaded by knowledge.js. When
   * nothing matches, the assistant says so and offers a direct email handoff.
   * There is no live agent, ticket queue, or message persistence in this
   * frontend.
   */
  const DEFAULT_EMAIL = "contact@aries.example";
  const UNKNOWN_FALLBACK =
    "I don't currently have verified information about that Aries feature. I don't want to give you incorrect instructions. Please contact Aries support for further assistance.";
  const SUPPORT_EMAIL = window.AriesKnowledge?.supportEmail || DEFAULT_EMAIL;
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = String(text);
    }
    return node;
  }
  async function answerFor(text) {
    const knowledge = window.AriesKnowledge;
    if (!knowledge) {
      return {answer: UNKNOWN_FALLBACK, known: false, id: "fallback.unknown", category: null};
    }
    return knowledge.answerFor(text, {categories: ["website", "support"]});
  }
  function addBubble(log, text, type, author) {
    const bubble = element("div", `bubble ${type}`);
    if (author) {
      bubble.appendChild(element("span", "bubble-author", author));
    }
    bubble.appendChild(element("p", "bubble-text", text));
    log.appendChild(bubble);
    log.scrollTop = log.scrollHeight;
  }
  function mount(container, options) {
    if (!container) {
      return null;
    }
    const settings = options || {};
    const compact = Boolean(settings.compact);
    let quickVersion = 0;
    let escalateButton = null;
    container.replaceChildren();
    container.classList.add("support-panel");
    const head = element("div", "support-head");
    const dot = element("span", "live-dot");
    dot.setAttribute("aria-hidden", "true");
    const title = element("div", "support-title");
    title.appendChild(element("strong", "", "Aries Desk"));
    title.appendChild(element("small", "", "Automated assistant"));
    head.append(dot, title);
    if (typeof settings.onClose === "function") {
      const close = element("button", "support-close", "×");
      close.type = "button";
      close.setAttribute("aria-label", "Close support panel");
      close.addEventListener("click", settings.onClose);
      head.appendChild(close);
    }
    container.appendChild(head);
    container.appendChild(
      element(
        "p",
        "support-notice",
        "Automated answers come from Aries documentation. No live agent is connected."
      )
    );
    const quick = element("div", "support-quick");
    quick.setAttribute("aria-label", "Suggested questions");
    container.appendChild(quick);
    const log = element("div", "support-log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.setAttribute("aria-relevant", "additions");
    addBubble(
      log,
      "Hi. I’m the automated Aries assistant. Ask me about the workspace, account, or integrations.",
      "in",
      "Automated assistant"
    );
    container.appendChild(log);
    const form = element("form", "composer support-composer");
    const input = element("input");
    input.type = "text";
    input.placeholder = "Ask a question…";
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Ask the automated assistant");
    const submit = element("button", "", "Ask");
    submit.type = "submit";
    form.append(input, submit);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      ask(input.value);
    });
    container.appendChild(form);
    const escalation = element("div", "support-escalation");
    escalation.hidden = true;
    const escalationClose = element("button", "support-escalation-close", "×");
    escalationClose.type = "button";
    escalationClose.setAttribute("aria-label", "Close human support");
    escalationClose.addEventListener("click", () => {
      escalation.hidden = true;
      if (escalateButton?.isConnected) {
        escalateButton.focus();
      }
    });
    escalation.append(escalationClose, element("strong", "", "Human support"));
    escalation.appendChild(
      element(
        "p",
        "",
        "I could not resolve that from the documented answers. There is no live agent or ticket system connected here. You can email Aries support directly."
      )
    );
    const mail = element("a", "cta", `Email ${SUPPORT_EMAIL}`);
    mail.href = `mailto:${SUPPORT_EMAIL}`;
    escalation.appendChild(mail);
    container.appendChild(escalation);
    function showEscalation() {
      escalation.hidden = false;
    }
    async function renderQuick() {
      const version = ++quickVersion;
      await window.AriesKnowledge?.ready();
      if (version !== quickVersion) {
        return;
      }
      const items =
        window.AriesKnowledge?.questions({
          categories: ["website", "support"],
          limit: compact ? 4 : 6
        }) || [];
      quick.replaceChildren();
      items.forEach((item) => {
        const button = element("button", "support-quick-btn", item.question);
        button.type = "button";
        button.addEventListener("click", () => ask(item.question));
        quick.appendChild(button);
      });
      escalateButton = element("button", "support-escalate", "Need a person?");
      escalateButton.type = "button";
      escalateButton.addEventListener("click", () => {
        showEscalation();
        escalation.scrollIntoView?.({block: "nearest"});
      });
      quick.appendChild(escalateButton);
    }
    async function ask(text) {
      const question = String(text || "").trim();
      if (!question) {
        return;
      }
      addBubble(log, question, "out");
      input.value = "";
      const result = await answerFor(question);
      addBubble(log, result.answer, "in", "Automated assistant");
      if (!result.known) {
        showEscalation();
      }
      if (compact && input.isConnected) {
        input.focus();
      }
    }
    renderQuick();
    return {ask, showEscalation, focus: () => input.focus()};
  }
  window.AriesSupport = {answerFor, mount, SUPPORT_EMAIL};
})();

"use strict";
(function () {
  "use strict";
  /**
   * Authenticated dashboard workspace guide.
   *
   * This is deliberately separate from the public Aries Desk. Answers come
   * from the shared, curated knowledge file. There is no AI backend, no
   * private-record access, and no action capability.
   */
  const DEFAULT_EMAIL = "contact@aries.example";
  const UNKNOWN_FALLBACK =
    "I don't currently have verified information about that Aries feature. I don't want to give you incorrect instructions. Please contact Aries support for further assistance.";
  const SUPPORT_EMAIL = window.AriesKnowledge?.supportEmail || DEFAULT_EMAIL;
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
    settings: "Settings"
  };
  const PAGE_LABELS = {
    "dashboard.html": "Overview",
    "settings.html": "Settings",
    "profile.html": "Profile",
    "invoices.html": "Revenue",
    "payouts.html": "Revenue",
    "campaign-detail.html": "Campaigns",
    "creator-detail.html": "Creators",
    "client-detail.html": "Clients",
    "device-detail.html": "Devices",
    "job-detail.html": "Automations",
    "onboarding.html": "Settings"
  };
  let context = "Overview";
  let api = null;
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = String(text);
    }
    return node;
  }
  function resolveContext(value) {
    return window.AriesKnowledge?.resolveContext(value) || String(value || "") || "Overview";
  }
  function detectContext() {
    const active = document.querySelector(".dash-nav button[data-pane].active");
    if (active) {
      const raw =
        PANE_LABELS[active.getAttribute("data-pane") || ""] ||
        active.textContent?.trim() ||
        "Overview";
      return resolveContext(raw);
    }
    const hash = window.location.hash.replace("#", "");
    if (hash && PANE_LABELS[hash]) {
      return resolveContext(PANE_LABELS[hash]);
    }
    const file = window.location.pathname.split("/").pop();
    return resolveContext(PAGE_LABELS[file || ""] || "Overview");
  }
  async function answerFor(text, currentContext = context) {
    const knowledge = window.AriesKnowledge;
    if (!knowledge) {
      return {answer: UNKNOWN_FALLBACK, known: false, id: "fallback.unknown", category: null};
    }
    return knowledge.answerFor(text, {
      categories: ["dashboard", "support", "website"],
      context: currentContext
    });
  }
  function addBubble(log, text, type, author) {
    const bubble = element("div", `bubble ${type}`);
    if (author) {
      bubble.appendChild(element("span", "bubble-author", author));
    }
    bubble.appendChild(element("p", "bubble-text", text));
    log.appendChild(bubble);
    log.scrollTop = log.scrollHeight;
  }
  function mount() {
    if (api || !document.body) {
      return api;
    }
    if (document.body.dataset.protected !== "true") {
      return null;
    }
    const root = element("div", "workspace-assistant");
    const backdrop = element("div", "workspace-assistant-backdrop");
    backdrop.setAttribute("aria-hidden", "true");
    const panel = element("section", "workspace-assistant-panel");
    panel.id = "workspaceAssistantPanel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-labelledby", "workspaceAssistantTitle");
    panel.setAttribute("aria-hidden", "true");
    const head = element("div", "support-head workspace-assistant-head");
    const dot = element("span", "live-dot");
    dot.setAttribute("aria-hidden", "true");
    const title = element("div", "support-title");
    const heading = element("strong", "", "Workspace guide");
    heading.id = "workspaceAssistantTitle";
    title.appendChild(heading);
    const contextLabel = element("small", "workspace-assistant-context", `Section: ${context}`);
    contextLabel.setAttribute("aria-live", "polite");
    title.appendChild(contextLabel);
    const closeButton = element("button", "support-close", "×");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close workspace assistant");
    head.append(dot, title, closeButton);
    const notice = element(
      "p",
      "support-notice",
      "Automated navigation guide. No AI backend is connected; I can’t access private records or make changes."
    );
    const quick = element("div", "support-quick");
    quick.setAttribute("aria-label", "Suggested workspace questions");
    const log = element("div", "support-log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.setAttribute("aria-relevant", "additions");
    addBubble(
      log,
      "I can explain the section you’re in and point you to the right workspace control. I don’t read account data or take actions.",
      "in",
      "Automated guide"
    );
    const form = element("form", "composer support-composer");
    const input = element("input");
    input.type = "text";
    input.placeholder = "Ask about this section…";
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Ask the workspace guide about the current section");
    const submit = element("button", "", "Ask");
    submit.type = "submit";
    form.append(input, submit);
    const escalation = element("div", "support-escalation");
    escalation.hidden = true;
    const escalationClose = element("button", "support-escalation-close", "×");
    escalationClose.type = "button";
    escalationClose.setAttribute("aria-label", "Close human support");
    escalationClose.addEventListener("click", () => {
      escalation.hidden = true;
      if (escalateButton?.isConnected) {
        escalateButton.focus();
      }
    });
    escalation.append(escalationClose, element("strong", "", "Human support"));
    escalation.appendChild(
      element(
        "p",
        "",
        "There is no live agent or ticket system connected here. This guide is not a customer-support channel."
      )
    );
    const mail = element("a", "cta", `Email ${SUPPORT_EMAIL}`);
    mail.href = `mailto:${SUPPORT_EMAIL}`;
    escalation.appendChild(mail);
    panel.append(head, notice, quick, log, form, escalation);
    const launcher = element("button", "workspace-assistant-launcher", "Workspace guide");
    launcher.type = "button";
    launcher.id = "workspaceAssistantLauncher";
    launcher.setAttribute("aria-controls", panel.id);
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-label", "Open workspace guide");
    root.append(backdrop, panel, launcher);
    document.body.appendChild(root);
    const compactQuery = window.matchMedia("(max-width: 800px)");
    let lastFocus = null;
    let quickVersion = 0;
    let escalateButton = null;
    const updateScrollLock = () => {
      window.Aries.setScrollLock(
        "workspace-assistant",
        root.classList.contains("open") && compactQuery.matches
      );
    };
    async function renderQuick() {
      const version = ++quickVersion;
      await window.AriesKnowledge?.ready();
      if (version !== quickVersion) {
        return;
      }
      const config = window.AriesKnowledge?.contextConfig(context);
      const ids = config?.quickQuestionIds || [];
      const items =
        window.AriesKnowledge?.questions({
          categories: ["dashboard", "support", "website"],
          context,
          ids,
          limit: 2
        }) || [];
      quick.replaceChildren();
      items.forEach((item) => {
        const button = element("button", "support-quick-btn", item.question);
        button.type = "button";
        button.addEventListener("click", () => ask(item.question));
        quick.appendChild(button);
      });
      escalateButton = element("button", "support-escalate", "Need a person?");
      escalateButton.type = "button";
      escalateButton.addEventListener("click", () => {
        escalation.hidden = false;
        escalation.scrollIntoView?.({block: "nearest"});
      });
      quick.appendChild(escalateButton);
    }
    async function initialize() {
      await window.AriesKnowledge?.ready();
      context = detectContext();
      contextLabel.textContent = `Section: ${context}`;
      renderQuick();
    }
    function open() {
      if (root.classList.contains("open")) {
        return;
      }
      lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      root.classList.add("open");
      panel.setAttribute("aria-hidden", "false");
      launcher.setAttribute("aria-expanded", "true");
      launcher.setAttribute("aria-label", "Close workspace guide");
      updateScrollLock();
      window.setTimeout(() => input.focus(), 100);
    }
    function close(restoreFocus = true) {
      if (!root.classList.contains("open")) {
        return;
      }
      root.classList.remove("open");
      panel.setAttribute("aria-hidden", "true");
      launcher.setAttribute("aria-expanded", "false");
      launcher.setAttribute("aria-label", "Open workspace guide");
      updateScrollLock();
      if (restoreFocus && lastFocus?.isConnected && typeof lastFocus.focus === "function") {
        lastFocus.focus();
      }
    }
    async function ask(text) {
      const question = String(text || "").trim();
      if (!question) {
        return;
      }
      addBubble(log, question, "out");
      input.value = "";
      const result = await answerFor(question, context);
      addBubble(log, result.answer, "in", "Automated guide");
      log.scrollTop = log.scrollHeight;
      input.focus();
    }
    function setContext(label) {
      const next = resolveContext(label);
      if (next === context) {
        return;
      }
      context = next;
      contextLabel.textContent = `Section: ${context}`;
      renderQuick();
    }
    launcher.addEventListener("click", () => {
      root.classList.contains("open") ? close() : open();
    });
    closeButton.addEventListener("click", () => close());
    backdrop.addEventListener("click", () => close());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      ask(input.value);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && root.classList.contains("open")) {
        close();
      }
    });
    if (compactQuery.addEventListener) {
      compactQuery.addEventListener("change", updateScrollLock);
    } else {
      compactQuery.addListener?.(updateScrollLock);
    }
    api = {
      open,
      close,
      ask,
      setContext,
      get context() {
        return context;
      }
    };
    initialize();
    return api;
  }
  window.AriesWorkspaceAssistant = {
    mount,
    answerFor,
    setContext: (label) => api?.setContext(label),
    open: () => api?.open(),
    close: () => api?.close(),
    PANE_LABELS,
    SUPPORT_EMAIL
  };
  mount();
})();

"use strict";
(function () {
  "use strict";
  const {api, getParam, formatNum, escapeHtml} = window.Aries;
  window.AriesDetail = {
    api,
    getParam,
    formatNum,
    escapeHtml,
    // Empty/loading state for a detail page: show the requested region and
    // hide the loaded record so stale content is never left on screen.
    showEmpty: (id) => {
      const el = document.getElementById(id);
      const content = document.getElementById("content");
      if (el) {
        el.style.display = "";
      }
      if (content && content !== el) {
        content.style.display = "none";
      }
    },
    // Loaded state: remove the loading region and reveal the record.
    showContent: (id) => {
      const el = document.getElementById(id);
      const loading = document.getElementById("loading");
      if (loading) {
        loading.style.display = "none";
      }
      if (el) {
        el.style.display = "";
      }
    }
  };
})();
