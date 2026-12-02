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
