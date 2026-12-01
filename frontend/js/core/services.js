"use strict";
(function () {
  "use strict";
  const config = window.AriesConfig || {};
  const isLocalPage =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const trimSlash = (value) => (value || "").replace(/\/+$/, "");
  const API_URL = trimSlash(
    config.API_URL || (isLocalPage ? config.LOCAL_API_URL || "http://localhost:8000" : "")
  );
  const WS_URL =
    config.WS_URL ||
    (isLocalPage
      ? config.LOCAL_WS_URL || "ws://localhost:8000/ws"
      : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`);
  const ONBOARD_KEY = "aries_onboarding";
  const DRAFT_KEY = "aries_onboarding_draft";
  let sessionPromise = null;
  async function api(endpoint, opts = {}) {
    try {
      const isFormData = typeof FormData !== "undefined" && opts.body instanceof FormData;
      const response = await fetch(`${API_URL}${endpoint}`, {
        credentials: "include",
        ...opts,
        headers: {
          ...(isFormData ? {} : {"Content-Type": "application/json"}),
          ...opts.headers
        }
      });
      if (response.status === 401) {
        if (document.body?.dataset.protected === "true") {
          redirectToLogin(currentLocation());
        }
        return null;
      }
      if (!response.ok) {
        let message = "Request failed";
        let code = "";
        try {
          const data = await response.json();
          if (typeof data.detail === "string") {
            message = data.detail;
          } else if (Array.isArray(data.detail)) {
            message =
              data.detail
                .map((item) =>
                  typeof item === "string"
                    ? item
                    : item && typeof item.msg === "string"
                      ? item.msg
                      : ""
                )
                .filter(Boolean)
                .join("; ") || message;
          } else if (
            data.detail &&
            typeof data.detail === "object" &&
            typeof data.detail.message === "string"
          ) {
            message = data.detail.message;
          } else if (typeof data.message === "string") {
            message = data.message;
          }
          code = typeof data.code === "string" ? data.code : "";
        } catch {}
        const error = new Error(message);
        error.status = response.status;
        error.code = code;
        throw error;
      }
      if (response.status === 204) {
        return true;
      }
      return await response.json();
    } catch (err) {
      const error = err;
      if (error && error.status) {
        throw error;
      }
      return null;
    }
  }
  async function checkSession() {
    try {
      const res = await fetch(`${API_URL}/api/auth/me`, {
        credentials: "include"
      });
      if (res.ok) {
        const user = await res.json();
        return user && typeof user === "object" ? user : null;
      }
    } catch {}
    return null;
  }
  function getSession(options = {}) {
    if (options.refresh || !sessionPromise) {
      sessionPromise = checkSession();
    }
    return sessionPromise;
  }
  function currentLocation() {
    const value = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    return value.startsWith("/") && !value.startsWith("//") ? value : "dashboard.html";
  }
  function safeNext(value) {
    if (!value || typeof value !== "string") {
      return null;
    }
    if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
      return null;
    }
    try {
      const url = new URL(value, window.location.origin);
      if (url.origin !== window.location.origin) {
        return null;
      }
      const file = url.pathname.split("/").pop();
      if (
        ["login.html", "register.html", "forgot-password.html", "reset-password.html"].includes(
          file || ""
        )
      ) {
        return null;
      }
      return `${url.pathname}${url.search}${url.hash}` || null;
    } catch {
      return null;
    }
  }
  function loginHref(next) {
    const target = safeNext(next);
    return target ? `login.html?next=${encodeURIComponent(target)}` : "login.html";
  }
  function redirectToLogin(next) {
    if (window.location.pathname.endsWith("/login.html")) {
      return;
    }
    window.location.replace(loginHref(next || currentLocation()));
  }
  async function protectPage() {
    if (document.body?.dataset.protected !== "true") {
      return getSession();
    }
    document.body.classList.add("auth-checking");
    try {
      const user = await getSession();
      if (!user) {
        redirectToLogin(currentLocation());
        return null;
      }
      document.body.classList.remove("auth-checking");
      return user;
    } catch {
      redirectToLogin(currentLocation());
      return null;
    }
  }
  async function signOut() {
    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include"
      });
    } catch {}
    localStorage.removeItem(ONBOARD_KEY);
    localStorage.removeItem(DRAFT_KEY);
    sessionPromise = Promise.resolve(null);
    window.location.href = "login.html";
  }
  window.AriesServices = {
    API_URL,
    WS_URL,
    ONBOARD_KEY,
    DRAFT_KEY,
    api,
    checkSession,
    getSession,
    currentLocation,
    safeNext,
    loginHref,
    redirectToLogin,
    protectPage,
    signOut
  };
})();
//# sourceMappingURL=services.js.map
