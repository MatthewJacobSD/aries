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

  function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: unknown
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = String(text);
    }
    return node;
  }

  async function answerFor(text: unknown): Promise<AriesKnowledgeAnswer> {
    const knowledge = window.AriesKnowledge;
    if (!knowledge) {
      return {answer: UNKNOWN_FALLBACK, known: false, id: "fallback.unknown", category: null};
    }
    return knowledge.answerFor(text, {categories: ["website", "support"]});
  }

  function addBubble(log: HTMLElement, text: unknown, type: string, author?: unknown) {
    const bubble = element("div", `bubble ${type}`);
    if (author) {
      bubble.appendChild(element("span", "bubble-author", author));
    }
    bubble.appendChild(element("p", "bubble-text", text));
    log.appendChild(bubble);
    log.scrollTop = log.scrollHeight;
  }

  function mount(
    container: HTMLElement | null,
    options?: AriesSupportMountOptions
  ): AriesSupportController | null {
    if (!container) {
      return null;
    }
    const settings = options || {};
    const compact = Boolean(settings.compact);
    let quickVersion = 0;
    let escalateButton: HTMLButtonElement | null = null;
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

    async function ask(text: unknown) {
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
