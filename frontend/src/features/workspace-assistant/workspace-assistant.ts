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
  const SUPPORT_EMAIL = (window as any).AriesKnowledge?.supportEmail || DEFAULT_EMAIL;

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

  let context: any = "Overview";
  let api: any = null;

  function element(tag: any, className?: any, text?: any) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function resolveContext(value: any) {
    return (window as any).AriesKnowledge?.resolveContext(value) || value || "Overview";
  }

  function detectContext() {
    const active = document.querySelector(".dash-nav button[data-pane].active");
    if (active) {
      const raw =
        (PANE_LABELS as any)[active.getAttribute("data-pane") || ""] || active.textContent.trim() || "Overview";
      return resolveContext(raw);
    }
    const hash = window.location.hash.replace("#", "");
    if (hash && (PANE_LABELS as any)[hash]) {
      return resolveContext((PANE_LABELS as any)[hash]);
    }
    const file = window.location.pathname.split("/").pop();
    return resolveContext((PAGE_LABELS as any)[file || ""] || "Overview");
  }

  async function answerFor(text: any, currentContext: any = context) {
    if (!(window as any).AriesKnowledge) {
      return {answer: UNKNOWN_FALLBACK, known: false, id: "fallback.unknown", category: null};
    }
    return (window as any).AriesKnowledge.answerFor(text, {
      categories: ["dashboard", "support", "website"],
      context: currentContext
    });
  }

  function addBubble(log: any, text: any, type: any, author?: any) {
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
    let lastFocus: any = null;
    let quickVersion = 0;
    let escalateButton: any = null;

    const updateScrollLock = () => {
      (window as any).Aries.setScrollLock(
        "workspace-assistant",
        root.classList.contains("open") && compactQuery.matches
      );
    };

    async function renderQuick() {
      const version = ++quickVersion;
      await (window as any).AriesKnowledge?.ready();
      if (version !== quickVersion) {
        return;
      }
      const config = (window as any).AriesKnowledge?.contextConfig(context);
      const ids = config?.quickQuestionIds || [];
      const items =
        (window as any).AriesKnowledge?.questions({
          categories: ["dashboard", "support", "website"],
          context,
          ids,
          limit: 2
        }) || [];
      quick.replaceChildren();
      items.forEach((item: any) => {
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
      await (window as any).AriesKnowledge?.ready();
      context = detectContext();
      contextLabel.textContent = `Section: ${context}`;
      renderQuick();
    }

    function open() {
      if (root.classList.contains("open")) {
        return;
      }
      lastFocus = document.activeElement;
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

    async function ask(text: any) {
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

    function setContext(label: any) {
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
    form.addEventListener("submit", (event: any) => {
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

  (window as any).AriesWorkspaceAssistant = {
    mount,
    answerFor,
    setContext: (label: any) => api?.setContext(label),
    open: () => api?.open(),
    close: () => api?.close(),
    PANE_LABELS,
    SUPPORT_EMAIL
  };
  mount();
})();
