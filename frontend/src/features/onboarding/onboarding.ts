(function () {
  "use strict";

  const {api, getSession, safeNext, getParam, showToast, ONBOARD_KEY, DRAFT_KEY} = window.Aries;

  const ROLE_VALUES = ["admin", "creator", "buyer"];
  const PLATFORM_VALUES = ["fanvue", "telegram", "whatsapp", "payments"];
  const TEAM_VALUES = ["solo", "small", "mid", "large"];
  const FOCUS_STEP: Record<string, number> = {role: 0, workspace: 1, platforms: 2, team: 3};

  interface Draft {
    role: string;
    workspace: string;
    platforms: string[];
    team: string;
  }

  const review = getParam("review") === "1";
  const afterOnboarding = () => safeNext(getParam("next")) || "dashboard.html";

  function allowed(value: unknown, values: string[]): string {
    return typeof value === "string" && values.includes(value) ? value : "";
  }

  function emptyDraft(): Draft {
    return {role: "", workspace: "", platforms: [], team: ""};
  }

  function mergeDraft(target: Draft, source: unknown): Draft {
    if (!source || typeof source !== "object") {
      return target;
    }
    const values = source as AriesRecord;

    target.role = allowed(values.role, ROLE_VALUES) || target.role;

    if (typeof values.workspace === "string" && values.workspace.trim()) {
      target.workspace = values.workspace.trim().slice(0, 255);
    }

    if (Array.isArray(values.platforms)) {
      target.platforms = Array.from(
        new Set(
          values.platforms
            .filter((value: unknown) => typeof value === "string" && PLATFORM_VALUES.includes(value))
            .map((value) => String(value))
        )
      );
    }

    target.team = allowed(values.team, TEAM_VALUES) || target.team;
    return target;
  }

  function storedDraft(): Draft {
    const draft = emptyDraft();
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      mergeDraft(draft, parsed);
    } catch {
      // A corrupt draft should never stop setup from loading.
    }
    return draft;
  }

  function draftFromUser(user: AriesUser, fallback: Draft): Draft {
    const draft: Draft = {...fallback, platforms: [...fallback.platforms]};

    if (typeof user.onboarding_role === "string" && user.onboarding_role.trim()) {
      draft.role = allowed(user.onboarding_role, ROLE_VALUES);
    }
    if (typeof user.onboarding_workspace === "string" && user.onboarding_workspace.trim()) {
      draft.workspace = user.onboarding_workspace.trim().slice(0, 255);
    }
    if (Array.isArray(user.onboarding_platforms)) {
      draft.platforms = Array.from(
        new Set(
          user.onboarding_platforms
            .filter((value: unknown) => typeof value === "string" && PLATFORM_VALUES.includes(value))
            .map((value) => String(value))
        )
      );
    }
    if (typeof user.onboarding_team === "string" && user.onboarding_team.trim()) {
      draft.team = allowed(user.onboarding_team, TEAM_VALUES);
    }

    return draft;
  }

  async function init() {
    const user = await getSession();
    if (!user) {
      return;
    }

    const completed =
      typeof user.onboarding_completed === "boolean"
        ? user.onboarding_completed
        : localStorage.getItem(ONBOARD_KEY) === "complete";

    if (completed && !review) {
      window.location.replace(afterOnboarding());
      return;
    }

    const draft = draftFromUser(user, storedDraft());
    const alertEl = document.getElementById("authAlert");
    const workspace = document.getElementById("workspace") as HTMLInputElement | null;
    const stepEls = Array.from(document.querySelectorAll<HTMLElement>("[data-step]"));
    const progressEls = Array.from(document.querySelectorAll("[data-progress]"));
    const asideEls = Array.from(document.querySelectorAll("[data-aside-step]"));
    const nextBtn = document.getElementById("nextBtn") as HTMLButtonElement | null;
    const finishBtn = document.getElementById("finishBtn") as HTMLButtonElement | null;
    const backBtn = document.getElementById("backBtn") as HTMLButtonElement | null;
    let index = 0;

    function setAlert(message: unknown, type = "err") {
      if (!alertEl) {
        return;
      }
      alertEl.textContent = String(message ?? "");
      alertEl.className = `alert show ${type === "ok" ? "ok" : "err"}`;
      alertEl.hidden = false;
      alertEl.setAttribute("role", type === "err" ? "alert" : "status");
    }

    function clearAlert() {
      if (!alertEl) {
        return;
      }
      alertEl.hidden = true;
      alertEl.textContent = "";
      alertEl.className = "alert";
      alertEl.setAttribute("role", "status");
    }

    function persistDraft() {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        // Storage can be disabled; the in-memory draft still works.
      }
    }

    function syncWorkspaceFromInput() {
      draft.workspace = ((workspace && workspace.value) || "").trim().slice(0, 255);
      if (workspace) {
        workspace.value = draft.workspace;
      }
    }

    function syncChoices() {
      document.querySelectorAll(".choice[data-role]").forEach((button) => {
        const selected = button.getAttribute("data-role") === draft.role;
        button.classList.toggle("on", selected);
        button.setAttribute("aria-pressed", String(selected));
      });

      document.querySelectorAll(".choice[data-team]").forEach((button) => {
        const selected = button.getAttribute("data-team") === draft.team;
        button.classList.toggle("on", selected);
        button.setAttribute("aria-pressed", String(selected));
      });

      document.querySelectorAll(".choice[data-platform]").forEach((button) => {
        const selected = draft.platforms.includes(button.getAttribute("data-platform") || "");
        button.classList.toggle("on", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }

    function show(i: number, options: {focus?: boolean} = {}) {
      if (i < 0 || i >= stepEls.length) {
        return;
      }
      index = i;
      clearAlert();

      stepEls.forEach((el, n) => {
        el.hidden = n !== i;
      });
      progressEls.forEach((el, n) => {
        el.classList.toggle("done", n < i);
        if (n === i) {
          el.setAttribute("aria-current", "step");
        } else {
          el.removeAttribute("aria-current");
        }
      });
      asideEls.forEach((el, n) => el.classList.toggle("on", n === i));

      const isLast = i === stepEls.length - 1;
      if (nextBtn) {
        nextBtn.hidden = isLast;
      }
      if (finishBtn) {
        finishBtn.hidden = !isLast;
      }
      if (backBtn) {
        backBtn.disabled = i === 0;
      }

      if (options.focus) {
        const heading = stepEls[i].querySelector<HTMLElement>(".ob-step-title") || stepEls[i];
        heading?.focus?.({preventScroll: true});
        stepEls[i].scrollIntoView?.({block: "nearest"});
      }
    }

    function validationMessage(i: number) {
      syncWorkspaceFromInput();
      if (i === 0 && !draft.role) {
        return "Choose how you plan to use Aries before continuing.";
      }
      if (i === 1 && !draft.workspace) {
        return "Give this workspace a name before continuing.";
      }
      if (i === 2 && draft.platforms.length === 0) {
        return "Select at least one channel you already use.";
      }
      if (i === 3 && !draft.team) {
        return "Select the team size that fits this desk.";
      }
      return "";
    }

    function focusInvalid(i: number) {
      const selectors = [
        ".choice[data-role]",
        "#workspace",
        ".choice[data-platform]",
        ".choice[data-team]"
      ];
      document.querySelector<HTMLElement>(selectors[i])?.focus();
    }

    document.querySelectorAll(".choice[data-role]").forEach((button) => {
      button.addEventListener("click", () => {
        draft.role = button.getAttribute("data-role") || "";
        syncChoices();
        persistDraft();
        clearAlert();
      });
    });

    document.querySelectorAll(".choice[data-team]").forEach((button) => {
      button.addEventListener("click", () => {
        draft.team = button.getAttribute("data-team") || "";
        syncChoices();
        persistDraft();
        clearAlert();
      });
    });

    document.querySelectorAll(".choice[data-platform]").forEach((button) => {
      button.addEventListener("click", () => {
        const value = button.getAttribute("data-platform") || "";
        const at = draft.platforms.indexOf(value);
        if (at === -1) {
          draft.platforms.push(value);
        } else {
          draft.platforms.splice(at, 1);
        }
        syncChoices();
        persistDraft();
        clearAlert();
      });
    });

    if (workspace) {
      workspace.value = draft.workspace;
      workspace.addEventListener("input", () => {
        draft.workspace = workspace.value.slice(0, 255);
        clearAlert();
      });
      workspace.addEventListener("change", persistDraft);
    }

    nextBtn?.addEventListener("click", () => {
      const message = validationMessage(index);
      if (message) {
        setAlert(message);
        focusInvalid(index);
        return;
      }
      persistDraft();
      show(index + 1, {focus: true});
    });

    backBtn?.addEventListener("click", () => {
      if (index > 0) {
        show(index - 1, {focus: true});
      }
    });

    finishBtn?.addEventListener("click", async () => {
      if (finishBtn.disabled) {
        return;
      }

      for (let i = 0; i < stepEls.length; i += 1) {
        const message = validationMessage(i);
        if (message) {
          show(i, {focus: true});
          setAlert(message);
          focusInvalid(i);
          return;
        }
      }

      persistDraft();
      const originalText = finishBtn.textContent;
      finishBtn.disabled = true;
      finishBtn.setAttribute("aria-busy", "true");
      finishBtn.textContent = "Saving…";
      clearAlert();

      try {
        // api() resolves to null on 401/network failure; never treat that as success.
        const result = (await api("/api/auth/complete-onboarding", {
          method: "POST",
          body: JSON.stringify({
            role: draft.role,
            workspace: draft.workspace,
            platforms: draft.platforms,
            team: draft.team
          })
        })) as AriesRecord | null;
        if (!result || result.onboarding_completed !== true) {
          throw new Error("Your choices were not saved. Please try again.");
        }

        localStorage.setItem(ONBOARD_KEY, "complete");
        localStorage.removeItem(DRAFT_KEY);
        showToast("ok", "Setup saved", "Opening your workspace…");
        setTimeout(() => {
          window.location.replace(afterOnboarding());
        }, 700);
      } catch (err: unknown) {
        const error = err as {message?: unknown} | null;
        const detail =
          error && typeof error.message === "string" && error.message.trim()
            ? error.message.trim()
            : "Please try again.";
        setAlert(`We couldn't save your setup. ${detail}`);
        finishBtn.disabled = false;
        finishBtn.removeAttribute("aria-busy");
        finishBtn.textContent = originalText;
      }
    });

    const hello = document.getElementById("helloName");
    if (hello) {
      hello.textContent = String(user.full_name || user.email || "there").trim();
    }

    const modeLabel = document.getElementById("modeLabel");
    const reviewNotice = document.getElementById("reviewNotice");
    const lede = document.querySelector(".ob-lede");
    if (review) {
      if (modeLabel) {
        modeLabel.textContent = "Setup review";
      }
      if (reviewNotice) {
        reviewNotice.hidden = false;
      }
      if (lede) {
        lede.textContent =
          "Your account is already set up. Update only what you missed, then save your choices.";
      }
    }

    syncChoices();
    const focus = getParam("focus");
    const hasFocus = review && focus !== null && Object.prototype.hasOwnProperty.call(FOCUS_STEP, focus);
    const start = hasFocus ? FOCUS_STEP[focus || ""] : 0;
    show(start, {focus: hasFocus});
  }

  init();
})();
