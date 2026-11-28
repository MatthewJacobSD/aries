(function () {
  "use strict";

  const { api, checkSession, showToast, ONBOARD_KEY } = window.Aries;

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
    auth_required: "Sign in before linking a provider.",
    unsupported_provider: "That sign-in provider is not supported.",
  };

  async function init() {
    const existingUser = await checkSession();
    if (existingUser) {
      const onboarded = localStorage.getItem(ONBOARD_KEY) === "complete";
      window.location.href = onboarded ? "dashboard.html" : "onboarding.html";
    }
  }

  init();

  const oauthError = new URLSearchParams(window.location.search).get("oauth_error");
  if (oauthError) {
    showToast(
      "err",
      "Social sign-in failed",
      OAUTH_ERRORS[oauthError] || "Please try again."
    );
  }

  /* Login */
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = (document.getElementById("email").value || "").trim().toLowerCase();
      const password = document.getElementById("password").value || "";

      try {
        showToast("ok", "Signing in", "Checking your credentials…");
        await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username: email, password }),
        });
        showToast("ok", "Signed in", "Taking you through…");
        setTimeout(() => {
          const onboarded = localStorage.getItem(ONBOARD_KEY) === "complete";
          window.location.href = onboarded ? "dashboard.html" : "onboarding.html";
        }, 700);
      } catch (err) {
        showToast("err", "Sign-in failed", err.message || "Check your email and password.");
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
        localStorage.removeItem(ONBOARD_KEY);
        showToast("ok", "Account created", "Next: a short setup…");
        setTimeout(() => {
          window.location.href = "onboarding.html";
        }, 800);
      } catch (err) {
        showToast("err", "Registration failed", err.message || "Something went wrong.");
      }
    });
  }

  /* Social buttons */
  document.querySelectorAll("[data-provider]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const provider = btn.getAttribute("data-provider");
      if (provider !== "google" && provider !== "facebook") {return;}
      window.location.assign(`${window.Aries.API_URL}/api/auth/oauth/${provider}`);
    });
  });
})();