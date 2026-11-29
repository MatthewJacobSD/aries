(function () {
  "use strict";

  /**
   * Automated Aries support.
   *
   * Answers come only from the curated documentation below. When nothing
   * matches, the assistant says so and offers a direct email handoff. There is
   * no live agent, ticket queue, or message persistence in this frontend.
   */
  const SUPPORT_EMAIL = "contact@aries.example";

  const KNOWLEDGE = [
    {
      question: "What is Aries?",
      keywords: ["what is aries", "about aries", "what does aries do", "platform"],
      answer:
        "Aries is an operational workspace for creators, campaigns, tasks, clients, revenue, devices, automations, and integrations. Public marketing figures are demo data; your signed-in workspace uses your own records.",
    },
    {
      question: "Where is the dashboard?",
      keywords: ["dashboard", "sign in", "log in", "home page"],
      answer:
        "Sign in at login.html and open Dashboard. If you are already signed in, the public navigation shows a Dashboard link instead of Sign in.",
    },
    {
      question: "How do I change my name or email?",
      keywords: ["change my name", "change my email", "change name", "change email", "profile", "update account"],
      answer:
        "Open Dashboard → Settings → Your account, or go to settings.html. Profile changes save on the same page; you are not sent back to the dashboard.",
    },
    {
      question: "How do I reset my password?",
      keywords: ["reset", "forgot password", "lost password"],
      answer:
        "Use Forgot password on login.html. Email delivery is disabled until an operator configures SMTP; if no message arrives, email Aries support at contact@aries.example.",
    },
    {
      question: "Can I sign in with Google or Facebook?",
      keywords: ["google", "facebook", "social sign", "oauth"],
      answer:
        "Yes. Both providers are available. Google links a verified matching email automatically. Facebook creates a new account unless you explicitly link it while signed in via Settings → Social sign-in.",
    },
    {
      question: "What roles exist?",
      keywords: ["role", "admin", "creator", "buyer", "permission"],
      answer:
        "Aries uses Admin, Creator, and Buyer roles. Roles control which dashboard panes and API actions are available. Your current role is shown in the account navigation.",
    },
    {
      question: "Are the public figures real?",
      keywords: ["demo", "sample", "fake", "public figures", "real data"],
      answer:
        "No. Figures on the public marketing pages are clearly labelled demo or sample data. The signed-in workspace shows records from your own account.",
    },
    {
      question: "What is the integration status?",
      keywords: ["integration", "telegram", "stripe", "redis", "webhook"],
      answer:
        "Integration delivery events are visible where available. Outbound Telegram delivery is still being completed, and the integration page labels the current state as Partial. Stripe and Redis keys are reserved and not used by current code.",
    },
    {
      question: "Is there an automation list?",
      keywords: ["automation", "job list", "scheduled job"],
      answer:
        "A workspace-wide automation list is coming soon. Individual job records are available from their detail pages; the dashboard says the list is not available yet.",
    },
    {
      question: "Can I message a client in the Desk Room?",
      keywords: ["message", "client room", "chat", "agent", "ticket", "desk room"],
      answer:
        "This Desk Room is an automated support assistant, not a live messaging channel. There is no connected agent, ticket queue, or saved conversation. Use the email handoff below for human support.",
    },
    {
      question: "How do I delete my account?",
      keywords: ["delete my account", "delete account", "deletion", "remove account", "close account"],
      answer:
        "Use Dashboard → Settings → Account actions → Delete account, or read data-deletion.html. Linked Google and Facebook sign-in records are removed with the account.",
    },
    {
      question: "Where are the privacy and terms pages?",
      keywords: ["privacy", "terms", "cookies", "accessibility", "policy"],
      answer:
        "They are linked in the site footer: privacy.html, terms.html, cookies.html, accessibility.html, and data-deletion.html.",
    },
    {
      question: "What can I do with devices?",
      keywords: ["device", "heartbeat", "status", "live update"],
      answer:
        "Workspace members with Creator access can register devices and view their status. Live status changes are delivered over the authenticated WebSocket.",
    },
    {
      question: "What does the Revenue workspace show?",
      keywords: ["revenue", "payout", "gross", "fees", "money"],
      answer:
        "The Revenue workspace shows gross, fees, and outstanding amounts from your account. The public revenue pages use sample workspace data, so do not treat those figures as live records.",
    },
  ];

  const FALLBACK =
    "I don’t have a documented answer for that. For account-specific help, email Aries support at " +
    SUPPORT_EMAIL +
    ".";

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function answerFor(text) {
    const normalized = String(text || "").toLowerCase().trim();
    if (!normalized) {
      return { answer: FALLBACK, known: false };
    }
    for (const item of KNOWLEDGE) {
      if (item.keywords.some((keyword) => normalized.includes(keyword))) {
        return { answer: item.answer, known: true, id: item.question };
      }
    }
    return { answer: FALLBACK, known: false };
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
    const supported = KNOWLEDGE.slice(0, compact ? 4 : 6);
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
    supported.forEach((item) => {
      const button = element("button", "support-quick-btn", item.question);
      button.type = "button";
      button.addEventListener("click", () => ask(item.question));
      quick.appendChild(button);
    });
    const escalateButton = element("button", "support-escalate", "Need a person?");
    escalateButton.type = "button";
    escalateButton.addEventListener("click", () => {
      showEscalation();
      escalation.scrollIntoView?.({ block: "nearest" });
    });
    quick.appendChild(escalateButton);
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
    escalation.appendChild(element("strong", "", "Human support"));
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

    function ask(text) {
      const question = String(text || "").trim();
      if (!question) {
        return;
      }
      addBubble(log, question, "out");
      input.value = "";
      const result = answerFor(question);
      addBubble(log, result.answer, "in", "Automated assistant");
      if (!result.known) {
        showEscalation();
      }
      if (compact && input.isConnected) {
        input.focus();
      }
    }

    return { ask, showEscalation, focus: () => input.focus() };
  }

  window.AriesSupport = { answerFor, mount, KNOWLEDGE, SUPPORT_EMAIL };
})();
