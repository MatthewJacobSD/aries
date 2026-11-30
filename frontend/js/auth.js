(function () {
  "use strict";

  const { api, getSession, showToast, safeNext, getParam, ONBOARD_KEY } = window.Aries;

  function targetAfterAuth() {
    return safeNext(getParam("next")) ||
      (localStorage.getItem(ONBOARD_KEY) === "complete" ? "dashboard.html" : "onboarding.html");
  }

  const OAUTH_ERRORS = {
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
    facebook_troubleshooting: "Facebook sign-in troubleshooting is still in the making. Please use email and password or Google for now.",
    auth_required: "Sign in before linking a provider.",
    unsupported_provider: "That sign-in provider is not supported.",
  };

  const setSubmitBusy = (form, busy, text) => {
    const submit = form.querySelector('[type="submit"]');
    if (!submit) {return;}
    submit.disabled = busy;
    if (busy) {
      if (!submit.dataset.originalText) {submit.dataset.originalText = submit.textContent;}
      if (text) {submit.textContent = text;}
      submit.setAttribute("aria-busy", "true");
    } else {
      submit.removeAttribute("aria-busy");
      if (submit.dataset.originalText) {
        submit.textContent = submit.dataset.originalText;
        delete submit.dataset.originalText;
      }
    }
  };

  function setAuthAlert(type, message) {
    const alert = document.getElementById("authAlert");
    if (!alert) {return false;}
    alert.className = `alert show ${type === "err" ? "err" : "ok"}`;
    alert.textContent = message;
    return true;
  }

  function announceAuthError(title, message) {
    if (!setAuthAlert("err", message)) {showToast("err", title, message);}
  }

  async function init() {
    const existingUser = await getSession();
    window.Aries.renderSiteNav?.(existingUser);
    if (existingUser) {
      window.location.replace(targetAfterAuth());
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
      if (loginForm.dataset.busy === "true") {return;}
      const email = (document.getElementById("email").value || "").trim().toLowerCase();
      const password = document.getElementById("password").value || "";

      let succeeded = false;
      loginForm.dataset.busy = "true";
      setSubmitBusy(loginForm, true, "Signing in…");
      setAuthAlert("ok", "Checking your credentials…");
      try {
        // The API wrapper returns null for 401 on public pages and for network
        // failures, so a null result must not be treated as a successful login.
        const result = await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username: email, password }),
        });
        if (!result || !result.user) {
          throw new Error("Check your email and password, or try again shortly.");
        }
        succeeded = true;
        setSubmitBusy(loginForm, true, "Redirecting…");
        setAuthAlert("ok", "Signed in. Opening your workspace…");
        setTimeout(() => {
          window.location.replace(targetAfterAuth());
        }, 700);
      } catch (err) {
        announceAuthError("Sign-in failed", err.message || "Check your email and password.");
      } finally {
        delete loginForm.dataset.busy;
        if (!succeeded) {setSubmitBusy(loginForm, false);}
      }
    });
  }

  /* Register */
  const registerForm = document.getElementById("registerForm");
  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = (document.getElementById("name").value || "").trim();
      const email = (document.getElementById("email").value || "").trim().toLowerCase();
      const password = document.getElementById("password").value || "";
      const confirm = document.getElementById("confirm").value || "";

      if (password.length < 8) {
        showToast("err", "Password too short", "Use at least 8 characters.");
        return;
      }
      if (password !== confirm) {
        showToast("err", "Passwords do not match", "Please check both password fields.");
        return;
      }

      let succeeded = false;
      setSubmitBusy(registerForm, true, "Creating account…");
      try {
        showToast("ok", "Creating account", "Setting everything up…");
        await api("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ email, password, full_name: name }),
        });
        await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username: email, password }),
        });
        succeeded = true;
        setSubmitBusy(registerForm, true, "Redirecting…");
        localStorage.removeItem(ONBOARD_KEY);
        showToast("ok", "Account created", "Next: a short setup…");
        setTimeout(() => {
          window.location.replace(safeNext(getParam("next")) || "onboarding.html");
        }, 800);
      } catch (err) {
        showToast("err", "Registration failed", err.message || "Something went wrong.");
      } finally {
        if (!succeeded) {setSubmitBusy(registerForm, false);}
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
      if (provider !== "google") {return;}
      const next = safeNext(getParam("next"));
      const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
      window.location.assign(`${window.Aries.API_URL}/api/auth/oauth/${provider}${suffix}`);
    });
  });
})();