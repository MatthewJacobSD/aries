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
  const DEFAULT_ALIASES: AriesRecord = {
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

  const asRecord = (value: unknown): AriesRecord =>
    value && typeof value === "object" ? (value as AriesRecord) : {};

  let data: AriesRecord | null = null;
  let attempted = false;
  let pending: Promise<AriesRecord | null> | null = null;

  function normalize(value: unknown): string {
    return String(value || "")
      .replace(/[’‘]/g, "'")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function toArray(value: unknown): unknown[] {
    if (Array.isArray(value)) {
      return value;
    }
    return value === undefined || value === null ? [] : [value];
  }

  function fallback(name: unknown): string {
    const fallbacks = asRecord(data?.fallbacks);
    const value = fallbacks[String(name)];
    return typeof value === "string" ? value : DEFAULT_FALLBACK;
  }

  function load(): Promise<AriesRecord | null> {
    if (attempted) {
      return pending || Promise.resolve(data);
    }
    attempted = true;
    pending = fetch(DATA_URL, {credentials: "same-origin", cache: "no-cache"})
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Knowledge request failed: ${response.status}`);
        }
        return response.json() as Promise<unknown>;
      })
      .then((parsed) => {
        if (!parsed || typeof parsed !== "object") {
          return null;
        }
        data = parsed as AriesRecord;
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

  function allQuestions(categoryIds: unknown): AriesKnowledgeQuestion[] {
    const categories = asRecord(data?.categories);
    const ids: unknown[] =
      Array.isArray(categoryIds) && categoryIds.length ? categoryIds : Object.keys(categories);
    return ids.flatMap((id) => {
      const category = asRecord(categories[String(id)]);
      return toArray(category.questions).map((question) => {
        const item = asRecord(question);
        return {...item, id: item.id || id} as AriesKnowledgeQuestion;
      });
    });
  }

  function resolveContext(raw: unknown): string {
    const key = normalize(raw);
    const aliases = {...DEFAULT_ALIASES, ...asRecord(asRecord(data?.contexts).aliases)};
    if (!key) {
      const fallbackContext = asRecord(data?.contexts).default;
      return typeof fallbackContext === "string" ? fallbackContext : "Overview";
    }
    const value = aliases[key] || aliases[key.replace(/[-_]+/g, " ")] || key;
    return String(value);
  }

  function interpolate(text: unknown, context: string): string {
    return String(text || "").replace(/\{context\}/g, context || "current dashboard section");
  }

  function scoreQuestion(item: AriesRecord, query: string, context: string): number {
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

  async function answerFor(
    text: unknown,
    options: AriesKnowledgeOptions = {}
  ): Promise<AriesKnowledgeAnswer> {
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
    const miss: AriesKnowledgeAnswer = {
      answer: fallback("unknown"),
      known: false,
      id: "fallback.unknown",
      category: null
    };
    if (!query) {
      return miss;
    }

    let best: AriesKnowledgeQuestion | undefined;
    let bestScore = 0;
    allQuestions(categories).forEach((item) => {
      const score = scoreQuestion(item, query, context);
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    });

    const matched = best as AriesKnowledgeQuestion | undefined;
    if (!matched || bestScore < 15) {
      return miss;
    }
    const categoriesRecord = asRecord(data?.categories);
    const category =
      Object.keys(categoriesRecord).find((id) =>
        toArray(asRecord(categoriesRecord[id]).questions).some((item) => asRecord(item).id === matched.id)
      ) || null;
    return {
      answer: interpolate(matched.answer, context),
      known: true,
      id: String(matched.id),
      question: String(matched.question || ""),
      category
    };
  }

  function questions(options: AriesKnowledgeQueryOptions = {}): AriesKnowledgeQuestion[] {
    if (!data) {
      return [];
    }
    const categories = toArray(options.categories);
    const context = options.context ? resolveContext(options.context) : "";
    const wantedIds = toArray(options.ids);
    const pool = allQuestions(categories);
    const byId = new Map(pool.map((item) => [item.id, item]));
    const selected: AriesKnowledgeQuestion[] = [];
    const seen = new Set<string>();

    const add = (item?: AriesKnowledgeQuestion) => {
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

  function contextConfig(name: unknown): AriesContextConfig | null {
    const key = name ? resolveContext(name) : asRecord(data?.contexts).default || "Overview";
    const config = asRecord(asRecord(asRecord(data?.contexts).labels)[String(key)]);
    return Object.keys(config).length ? (config as AriesContextConfig) : null;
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
