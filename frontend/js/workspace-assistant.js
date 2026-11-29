(function () {
  "use strict";

  /**
   * Authenticated dashboard workspace guide.
   *
   * This is deliberately separate from the public Aries Desk. It has no AI
   * backend, no private-record access, and no action capability; answers are
   * limited to navigation guidance from the current dashboard section.
   */
  const SUPPORT_EMAIL = "contact@aries.example";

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
    settings: "Settings",
  };

  const PAGE_LABELS = {
    "dashboard.html": "Overview",
    "settings.html": "Settings",
    "profile.html": "Profile",
    "invoices.html": "Revenue",
    "payouts.html": "Revenue",
    "campaign-detail.html": "Campaigns",
    "campaign-atlas.html": "Campaigns",
    "creator-detail.html": "Creators",
    "creator-voss.html": "Creators",
    "client-detail.html": "Clients",
    "device-detail.html": "Devices",
    "job-detail.html": "Automations",
    "onboarding.html": "Settings",
  };

  const SECTION_GUIDANCE = {
    Overview:
      "Overview summarizes records already returned by your signed-in account: recent tasks, creators, and revenue. It does not calculate or change anything on its own.",
    Revenue:
      "Revenue shows figures derived from your account's invoices and payouts. Fees or net show 'Not calculated' when the backend does not provide them.",
    Creators:
      "Creators are loaded from the authenticated creators API. Search, status, and sort controls filter the records your role is allowed to read.",
    Campaigns:
      "Campaigns are loaded from the authenticated campaigns API. Open a campaign row for its detail view; this guide cannot edit or create records.",
    Tasks:
      "Tasks are loaded from the authenticated tasks API. Presets such as Mine, Due today, and Blocked change the request; this guide cannot assign or close a task.",
    Clients:
      "Client records are loaded from the authenticated clients API. This guide cannot invite a client or read messages outside the records shown on this page.",
    Devices:
      "Devices are loaded from the authenticated devices API. Live status updates arrive over the authenticated WebSocket when the connection is available.",
    Automations:
      "A workspace-wide automation list is not available yet. Individual job records are opened from their detail pages; this guide cannot schedule or pause jobs.",
    Integrations:
      "Integrations show recorded connection and delivery state. Telegram outbound delivery is still Partial, and this guide cannot connect a service.",
    Settings:
      "Settings manage your own account details, password, and social sign-in links. Changes save on that page; this guide cannot change them for you.",
    Profile:
      "The profile page describes your account and the automated guides available in Aries. The people shown there are navigation aids, not live staff.",
  };

  const QUICK_BY_SECTION = {
    Overview: ["What does Overview show?", "Can you change my data?"],
    Revenue: ["Where do revenue figures come from?", "Can you create an invoice?"],
    Creators: ["Who can see creators?", "Can you add a creator?"],
    Campaigns: ["Where do campaigns come from?", "Can you brief a campaign?"],
    Tasks: ["What do task presets do?", "Can you assign a task?"],
    Clients: ["What are client records?", "Can you message a client?"],
    Devices: ["Where do device states come from?", "Can you register a device?"],
    Integrations: ["What is the integration status?", "Can you connect Telegram?"],
    Settings: ["What can I change in Settings?", "Can you reset my password?"],
    Profile: ["Are the guides real people?", "Where is human support?"],
  };

  const FALLBACK =
    "I don’t have a documented answer for that, and no AI backend is connected here. I can’t read private records or perform actions. For account-specific help, email " +
    SUPPORT_EMAIL +
    ".";

  let context = "Overview";
  let api = null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {node.className = className;}
    if (text !== undefined) {node.textContent = text;}
    return node;
  }

  function detectContext() {
    const active = document.querySelector('.dash-nav button[data-pane].active');
    if (active) {
      return PANE_LABELS[active.getAttribute("data-pane")] || active.textContent.trim() || "Overview";
    }
    const hash = window.location.hash.replace("#", "");
    if (hash && PANE_LABELS[hash]) {return PANE_LABELS[hash];}
    const file = window.location.pathname.split("/").pop();
    return PAGE_LABELS[file] || "Overview";
  }

  function answerFor(text, currentContext = context) {
    const normalized = String(text || "").toLowerCase().trim();
    if (!normalized) {return FALLBACK;}

    const canChange =
      /(create|add|assign|update|edit|delete|remove|send|connect|pause|resume|close|change my)/.test(normalized);
    if (canChange) {
      return "I can’t make changes from this guide. Use the relevant workspace pane or settings page; the change will be saved by the authenticated backend, not by me.";
    }

    if (/(human|person|agent|support|email|desk room)/.test(normalized)) {
      return "The public Desk Room is separate customer-support help. It is automated too; there is no live agent or ticket queue. For account-specific help, email " +
        SUPPORT_EMAIL +
        ".";
    }

    if (/(who are you|what are you|help|what can you do|ai|model)/.test(normalized)) {
      return "I’m an automated workspace guide, not a live AI model. I use documented navigation guidance for your current section only. No AI backend or private-record integration is connected.";
    }

    if (/private|my data|my records|personal|another user|someone else/.test(normalized)) {
      return "I can’t access another user’s workspace or private records. The dashboard only loads your account’s records through authenticated APIs; this guide does not query them.";
    }

    const sectionKey = Object.keys(SECTION_GUIDANCE).find((key) =>
      normalized.includes(key.toLowerCase())
    );
    if (sectionKey) {return SECTION_GUIDANCE[sectionKey];}

    if (/(overview|summar|activity)/.test(normalized)) {return SECTION_GUIDANCE.Overview;}
    if (/(revenue|payout|invoice|money|fee)/.test(normalized)) {return SECTION_GUIDANCE.Revenue;}
    if (/creator/.test(normalized)) {return SECTION_GUIDANCE.Creators;}
    if (/campaign/.test(normalized)) {return SECTION_GUIDANCE.Campaigns;}
    if (/task/.test(normalized)) {return SECTION_GUIDANCE.Tasks;}
    if (/client/.test(normalized)) {return SECTION_GUIDANCE.Clients;}
    if (/device|heartbeat/.test(normalized)) {return SECTION_GUIDANCE.Devices;}
    if (/automation|job|schedule/.test(normalized)) {return SECTION_GUIDANCE.Automations;}
    if (/integration|telegram|stripe|redis|webhook/.test(normalized)) {return SECTION_GUIDANCE.Integrations;}
    if (/setting|password|profile|role|account/.test(normalized)) {
      return SECTION_GUIDANCE.Settings;
    }

    if (/(this (section|pane)|where am i|what is this)/.test(normalized)) {
      return SECTION_GUIDANCE[currentContext] || FALLBACK;
    }
    return FALLBACK;
  }

  function addBubble(log, text, type, author) {
    const bubble = element("div", `bubble ${type}`);
    if (author) {bubble.appendChild(element("span", "bubble-author", author));}
    bubble.appendChild(element("p", "bubble-text", text));
    log.appendChild(bubble);
    log.scrollTop = log.scrollHeight;
  }

  function mount() {
    if (api || !document.body) {return api;}
    if (document.body.dataset.protected !== "true") {return null;}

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
    escalation.appendChild(element("strong", "", "Human support"));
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

    const updateScrollLock = () => {
      window.Aries.setScrollLock(
        "workspace-assistant",
        root.classList.contains("open") && compactQuery.matches
      );
    };

    function renderQuick() {
      quick.replaceChildren();
      (QUICK_BY_SECTION[context] || QUICK_BY_SECTION.Overview).forEach((question) => {
        const button = element("button", "support-quick-btn", question);
        button.type = "button";
        button.addEventListener("click", () => ask(question));
        quick.appendChild(button);
      });
      const human = element("button", "support-escalate", "Need a person?");
      human.type = "button";
      human.addEventListener("click", () => {
        escalation.hidden = false;
        escalation.scrollIntoView?.({ block: "nearest" });
      });
      quick.appendChild(human);
    }

    function open() {
      if (root.classList.contains("open")) {return;}
      lastFocus = document.activeElement;
      root.classList.add("open");
      panel.setAttribute("aria-hidden", "false");
      launcher.setAttribute("aria-expanded", "true");
      launcher.setAttribute("aria-label", "Close workspace guide");
      updateScrollLock();
      window.setTimeout(() => input.focus(), 100);
    }

    function close(restoreFocus = true) {
      if (!root.classList.contains("open")) {return;}
      root.classList.remove("open");
      panel.setAttribute("aria-hidden", "true");
      launcher.setAttribute("aria-expanded", "false");
      launcher.setAttribute("aria-label", "Open workspace guide");
      updateScrollLock();
      if (restoreFocus && lastFocus?.isConnected && typeof lastFocus.focus === "function") {
        lastFocus.focus();
      }
    }

    function ask(text) {
      const question = String(text || "").trim();
      if (!question) {return;}
      addBubble(log, question, "out");
      input.value = "";
      const result = answerFor(question, context);
      addBubble(log, result, "in", "Automated guide");
      log.scrollTop = log.scrollHeight;
      input.focus();
    }

    function setContext(label) {
      const next = String(label || "").trim() || "Overview";
      if (next === context) {return;}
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

    context = detectContext();
    contextLabel.textContent = `Section: ${context}`;
    renderQuick();

    api = { open, close, ask, setContext, get context() {return context;} };
    return api;
  }

  window.AriesWorkspaceAssistant = {
    mount,
    answerFor,
    setContext: (label) => api?.setContext(label),
    open: () => api?.open(),
    close: () => api?.close(),
    PANE_LABELS,
    SUPPORT_EMAIL,
  };
  mount();
})();
