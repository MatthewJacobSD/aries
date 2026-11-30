(function () {
  "use strict";

  const {api, getSession, showToast, safeNext, getParam, ONBOARD_KEY, DRAFT_KEY} = window.Aries;

  const asRecord = (value: unknown): AriesRecord =>
    value && typeof value === "object" ? (value as AriesRecord) : {};

  const asUser = (value: unknown): AriesUser | null => {
    const record = asRecord(value);
    return Object.keys(record).length ? (record as AriesUser) : null;
  };

  function targetAfterAuth(user: AriesUser | null) {
    // Server state is the source of truth. A requested next path never skips
    // setup for a brand-new account.
    if (user && typeof user === "object") {
      if (user.onboarding_completed === false) {
        return "onboarding.html";
      }
      if (user.onboarding_completed === true) {
        return safeNext(getParam("next")) || "dashboard.html";
      }
    }

    return (
      safeNext(getParam("next")) ||
      (localStorage.getItem(ONBOARD_KEY) === "complete" ? "dashboard.html" : "onboarding.html")
    );
  }

  const OAUTH_ERRORS: Record<string, string> = {
    not_configured: "Social sign-in is not configured on the backend.",
    denied: "Provider sign-in was cancelled.",
    invalid_state: "The sign-in session expired. Please try again.",
    provider_error: "The provider could not complete sign-in.",
    email_exists_unverified:
      "An account with that email exists. Sign in with your password first, then link the provider in Settings.",
    email_in_use: "That email belongs to a different account.",
    already_linked: "That provider identity is already linked to another account.",
    link_failed: "Account linking failed. Sign in and try again.",
    conflict: "Account linking could not be completed. Please try again.",
    facebook_troubleshooting:
      "Facebook sign-in troubleshooting is still in the making. Please use email and password or Google for now.",
    auth_required: "Sign in before linking a provider.",
    unsupported_provider: "That sign-in provider is not supported."
  };

  const setSubmitBusy = (form: HTMLElement, busy: boolean, text?: unknown) => {
    const submit = form.querySelector<HTMLButtonElement | HTMLInputElement>('[type="submit"]');
    if (!submit) {
      return;
    }
    submit.disabled = busy;
    if (busy) {
      if (!submit.dataset.originalText) {
        submit.dataset.originalText = submit.textContent || "";
      }
      if (text) {
        submit.textContent = String(text);
      }
      submit.setAttribute("aria-busy", "true");
    } else {
      submit.removeAttribute("aria-busy");
      if (submit.dataset.originalText) {
        submit.textContent = submit.dataset.originalText;
        delete submit.dataset.originalText;
      }
    }
  };

  function setAuthAlert(type: string, message: unknown) {
    const alert = document.getElementById("authAlert");
    if (!alert) {
      return false;
    }
    alert.className = `alert show ${type === "err" ? "err" : "ok"}`;
    alert.textContent = String(message ?? "");
    return true;
  }

  function announceAuthError(title: unknown, message: unknown) {
    if (!setAuthAlert("err", message)) {
      showToast("err", title, message);
    }
  }

  function authErrorMessage(err: unknown, fallback: unknown) {
    const error = err as {message?: unknown} | null;
    const message = error && typeof error.message === "string" ? error.message.trim() : "";
    if (!message || message.includes("[object Object]")) {
      return String(fallback);
    }
    return message;
  }

  async function init() {
    const existingUser = await getSession();
    window.Aries.renderSiteNav?.(existingUser);
    if (existingUser) {
      window.location.replace(targetAfterAuth(existingUser));
    }
  }

  init();

  const oauthError = new URLSearchParams(window.location.search).get("oauth_error");
  if (oauthError) {
    const message = OAUTH_ERRORS[oauthError] || "Please try again.";
    announceAuthError(
      oauthError === "facebook_troubleshooting" ? "Facebook sign-in" : "Social sign-in failed",
      message
    );
  }

  /* Login */
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (loginForm.dataset.busy === "true") {
        return;
      }
      const email = (document.getElementById("email") as HTMLInputElement | null)?.value || "";
      const normalizedEmail = email.trim().toLowerCase();
      const password = (document.getElementById("password") as HTMLInputElement | null)?.value || "";

      let succeeded = false;
      loginForm.dataset.busy = "true";
      setSubmitBusy(loginForm, true, "Signing in…");
      setAuthAlert("ok", "Checking your credentials…");
      try {
        // The API wrapper returns null for 401 on public pages and for network
        // failures, so a null result must not be treated as a successful login.
        const result = asRecord(
          await api("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({username: normalizedEmail, password})
          })
        );
        const user = asUser(result.user);
        if (!user) {
          throw new Error("Check your email and password, or try again shortly.");
        }
        succeeded = true;
        // Never let a draft or flag from a previous account leak into this one.
        localStorage.removeItem(ONBOARD_KEY);
        localStorage.removeItem(DRAFT_KEY);
        setSubmitBusy(loginForm, true, "Redirecting…");
        setAuthAlert("ok", "Signed in. Opening your workspace…");
        setTimeout(() => {
          window.location.replace(targetAfterAuth(user));
        }, 700);
      } catch (err: unknown) {
        const error = err as AriesError | null;
        if (error?.code === "account_deleted") {
          const notice = document.getElementById("recoveryNotice");
          const link = document.getElementById("recoveryLink") as HTMLAnchorElement | null;
          if (notice && link) {
            link.href = `recover-account.html?email=${encodeURIComponent(normalizedEmail)}`;
            notice.hidden = false;
          }
        }
        announceAuthError(
          "Sign-in failed",
          error?.message || "Check your email and password."
        );
      } finally {
        delete loginForm.dataset.busy;
        if (!succeeded) {
          setSubmitBusy(loginForm, false);
        }
      }
    });
  }

  /* Register */
  const registerForm = document.getElementById("registerForm");
  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (registerForm.dataset.busy === "true") {
        return;
      }
      const name = ((document.getElementById("name") as HTMLInputElement | null)?.value || "").trim();
      const email = ((document.getElementById("email") as HTMLInputElement | null)?.value || "")
        .trim()
        .toLowerCase();
      const password = (document.getElementById("password") as HTMLInputElement | null)?.value || "";
      const confirm = (document.getElementById("confirm") as HTMLInputElement | null)?.value || "";

      if (name.length < 2) {
        announceAuthError("Name too short", "Enter at least 2 characters for your name.");
        return;
      }
      if (password.length < 8) {
        announceAuthError("Password too short", "Use at least 8 characters.");
        return;
      }
      if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
        announceAuthError(
          "Password needs more variety",
          "Use at least one uppercase letter, one lowercase letter, and one number."
        );
        return;
      }
      if (password !== confirm) {
        announceAuthError("Passwords do not match", "Check both password fields and try again.");
        return;
      }

      let succeeded = false;
      let registered = false;
      registerForm.dataset.busy = "true";
      setSubmitBusy(registerForm, true, "Creating account…");
      setAuthAlert("ok", "Creating your account…");
      try {
        const created = asRecord(
          await api("/api/auth/register", {
            method: "POST",
            body: JSON.stringify({email, password, full_name: name})
          })
        );
        if (!created.id) {
          throw new Error("We couldn't create the account. Check your details or try again.");
        }
        registered = true;
        setAuthAlert("ok", "Account created. Signing you in…");
        const signedIn = asRecord(
          await api("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({username: email, password})
          })
        );
        const signedInUser = asUser(signedIn.user);
        if (!signedInUser) {
          throw new Error("We couldn't sign you in after creating the account.");
        }
        succeeded = true;
        setSubmitBusy(registerForm, true, "Redirecting…");
        setAuthAlert("ok", "Account created. Opening setup…");
        localStorage.removeItem(ONBOARD_KEY);
        localStorage.removeItem(DRAFT_KEY);
        setTimeout(() => {
          window.location.replace(targetAfterAuth(signedInUser));
        }, 800);
      } catch (err: unknown) {
        if (registered) {
          announceAuthError(
            "Account created",
            "Your account is ready, but sign-in did not finish. Sign in with your email and password to continue."
          );
        } else {
          announceAuthError(
            "Registration failed",
            authErrorMessage(err, "We couldn't create the account. Try again shortly.")
          );
        }
      } finally {
        delete registerForm.dataset.busy;
        if (!succeeded) {
          setSubmitBusy(registerForm, false);
        }
      }
    });
  }

  /* Social buttons */
  document.querySelectorAll("[data-provider]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const provider = btn.getAttribute("data-provider");
      if (provider === "facebook") {
        announceAuthError(
          "Facebook sign-in",
          "Facebook sign-in is unavailable. Use Google or your email instead."
        );
        return;
      }
      if (provider !== "google") {
        return;
      }
      const next = safeNext(getParam("next"));
      const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
      window.location.assign(`${window.Aries.API_URL}/api/auth/oauth/${provider}${suffix}`);
    });
  });
})();
