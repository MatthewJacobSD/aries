(function () {
  "use strict";

  /**
   * Shared, curated Aries assistant knowledge.
   *
   * Answers live in data/aries-assistant.json, separately from the chat UI.
   * This loader performs local phrase matching only; it is not an AI backend,
   * does not query private records, and does not perform actions.
   */
  const DATA_URL = "data/aries-assistant.json";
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

  let data: any = null;
  let attempted = false;
  let pending: any = null;

  function normalize(value: any) {
    return String(value || "")
      .replace(/[’‘]/g, "'")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function toArray(value: any): any {
    if (Array.isArray(value)) {
      return value;
    }
    return value === undefined || value === null ? [] : [value];
  }

  function fallback(name: any): any {
    return data?.fallbacks?.[name] || DEFAULT_FALLBACK;
  }

  function load(): any {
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

  function allQuestions(categoryIds: any): any {
    const categories = data?.categories || {};
    const ids = categoryIds && categoryIds.length ? categoryIds : Object.keys(categories);
    return ids.flatMap((id: any) => {
      const category = categories[id];
      return toArray(category?.questions).map((question: any) => ({...question, id: question.id || id}));
    });
  }

  function resolveContext(raw: any): any {
    const key = normalize(raw);
    const aliases = {...DEFAULT_ALIASES, ...(data?.contexts?.aliases || {})};
    if (!key) {
      return data?.contexts?.default || "Overview";
    }
    return aliases[key] || aliases[key.replace(/[-_]+/g, " ")] || key;
  }

  function interpolate(text: any, context: any): any {
    return String(text || "").replace(/\{context\}/g, context || "current dashboard section");
  }

  function scoreQuestion(item: any, query: any, context: any): any {
    const question = normalize(item.question);
    let score = 0;
    let keywordMatched = false;

    if (query === question) {
      score += 120;
    } else if (question.length > 8 && query.includes(question)) {
      score += 80;
    }

    toArray(item.keywords).forEach((rawKeyword: any) => {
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

  async function answerFor(text: any, options: any = {}) {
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

    let best: any = null;
    let bestScore = 0;
    allQuestions(categories).forEach((item: any) => {
      const score = scoreQuestion(item, query, context);
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    });

    if (!best || bestScore < 15) {
      return miss;
    }
    return {
      answer: interpolate(best.answer, context),
      known: true,
      id: best.id,
      question: best.question,
      category:
        Object.keys(data?.categories || {}).find((id) =>
          toArray(data.categories[id]?.questions).some((item: any) => item.id === best.id)
        ) || null
    };
  }

  function questions(options: any = {}) {
    if (!data) {
      return [];
    }
    const categories = toArray(options.categories);
    const context = options.context ? resolveContext(options.context) : "";
    const wantedIds = toArray(options.ids);
    const pool = allQuestions(categories);
    const byId = new Map(pool.map((item: any) => [item.id, item]));
    const selected: any[] = [];
    const seen = new Set();

    const add = (item: any) => {
      if (!item || seen.has(item.id)) {
        return;
      }
      seen.add(item.id);
      selected.push(item);
    };

    wantedIds.forEach((id: any) => add(byId.get(id)));
    if (context) {
      pool.filter((item: any) => item.featured && toArray(item.contexts).includes(context)).forEach(add);
    }
    pool.filter((item: any) => item.featured).forEach(add);
    pool.forEach((item: any) => add(item));

    const limit =
      Number.isInteger((options as any).limit) && (options as any).limit >= 0 ? (options as any).limit : selected.length;
    return selected.slice(0, limit).map((item) => ({
      id: item.id,
      question: item.question,
      answer: interpolate(item.answer, context),
      contexts: toArray(item.contexts)
    }));
  }

  function contextConfig(name: any): any {
    const key = name ? resolveContext(name) : data?.contexts?.default || "Overview";
    return data?.contexts?.labels?.[key] || null;
  }

  (window as any).AriesKnowledge = {
    DATA_URL,
    load,
    ready: load,
    answerFor,
    questions,
    resolveContext,
    contextConfig,
    get supportEmail() {
      return data?.supportEmail || DEFAULT_EMAIL;
    },
    get fallback() {
      return fallback("unknown");
    },
    get status() {
      return {loaded: Boolean(data), attempted, url: DATA_URL};
    }
  };
})();
