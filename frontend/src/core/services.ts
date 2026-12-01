(function (): void {
  "use strict";

  const config = window.AriesConfig || {};
  const isLocalPage =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const trimSlash = (value: string): string => (value || "").replace(/\/+$/, "");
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

  let sessionPromise: Promise<AriesUser | null> | null = null;

  async function api(endpoint: string, opts: AriesRequestOptions = {}): Promise<AriesApiResult> {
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
          const data = (await response.json()) as AriesRecord;
          if (typeof data.detail === "string") {
            message = data.detail;
          } else if (Array.isArray(data.detail)) {
            message =
              (data.detail as unknown[])
                .map((item) =>
                  typeof item === "string"
                    ? item
                    : item && typeof (item as {msg?: unknown}).msg === "string"
                      ? (item as {msg: string}).msg
                      : ""
                )
                .filter(Boolean)
                .join("; ") || message;
          } else if (
            data.detail &&
            typeof data.detail === "object" &&
            typeof (data.detail as {message?: unknown}).message === "string"
          ) {
            message = (data.detail as {message: string}).message;
          } else if (typeof data.message === "string") {
            message = data.message;
          }
          code = typeof data.code === "string" ? data.code : "";
        } catch {}
        const error = new Error(message) as AriesError;
        error.status = response.status;
        error.code = code;
        throw error;
      }

      if (response.status === 204) {
        return true;
      }
      return (await response.json()) as AriesApiResult;
    } catch (err: unknown) {
      const error = err as AriesError | null;
      if (error && error.status) {
        throw error;
      }
      return null;
    }
  }

  async function checkSession(): Promise<AriesUser | null> {
    try {
      const res = await fetch(`${API_URL}/api/auth/me`, {
        credentials: "include"
      });
      if (res.ok) {
        const user = (await res.json()) as unknown;
        return user && typeof user === "object" ? (user as AriesUser) : null;
      }
    } catch {}
    return null;
  }

  function getSession(options: {refresh?: boolean} = {}): Promise<AriesUser | null> {
    if (options.refresh || !sessionPromise) {
      sessionPromise = checkSession();
    }
    return sessionPromise;
  }

  function currentLocation(): string {
    const value = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    return value.startsWith("/") && !value.startsWith("//") ? value : "dashboard.html";
  }

  function safeNext(value: unknown): string | null {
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

  function loginHref(next: unknown): string {
    const target = safeNext(next);
    return target ? `login.html?next=${encodeURIComponent(target)}` : "login.html";
  }

  function redirectToLogin(next: unknown): void {
    if (window.location.pathname.endsWith("/login.html")) {
      return;
    }
    window.location.replace(loginHref(next || currentLocation()));
  }

  async function protectPage(): Promise<AriesUser | null> {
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

  async function signOut(): Promise<void> {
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
