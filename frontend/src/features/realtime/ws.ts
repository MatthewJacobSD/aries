(function () {
  "use strict";

  /**
   * Browser WebSocket client for Aries live updates.
   *
   * Uses the session cookie already sent with same-origin API requests. The
   * endpoint comes from window.Aries.WS_URL (see js/config.js). Reconnection
   * uses exponential backoff with jitter; 1008 (auth/origin policy) is not
   * retried because retrying cannot fix it.
   */
  const WS_URL = ((window as any).Aries && (window as any).Aries.WS_URL) || "";
  const BASE_DELAY_MS = 1000;
  const MAX_DELAY_MS = 30000;
  const STATUS_LABELS = {
    connecting: "Connecting live updates…",
    live: "Live updates connected",
    reconnecting: "Reconnecting live updates…",
    offline: "Live updates offline",
    unavailable: "Live updates unavailable"
  };

  const listeners = new Map();
  let socket: any = null;
  let reconnectTimer: any = null;
  let attempt = 0;
  let stopped = false;
  let status = "idle";

  function setStatus(next: any) {
    status = next;
    const indicator = document.getElementById("wsStatus");
    if (indicator) {
      indicator.className = next === "live" ? "live-dot" : `live-dot ${next}`;
      indicator.textContent = (STATUS_LABELS as any)[next] || next;
    }
    window.dispatchEvent(new CustomEvent("aries:ws-status", {detail: {status: next}}));
  }

  function emit(type: any, message: any) {
    const handlers = listeners.get(type) || [];
    handlers.forEach((handler: any) => {
      try {
        handler(message);
      } catch {
        console.error("Aries WS listener failed");
      }
    });
  }

  function scheduleReconnect() {
    if (stopped || !WS_URL) {
      return;
    }
    const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * Math.pow(2, attempt));
    const jitter = Math.floor(Math.random() * 250);
    attempt += 1;
    setStatus(attempt > 1 ? "reconnecting" : "offline");
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, exponential + jitter);
  }

  function connect() {
    if (stopped) {
      return;
    }
    if (!WS_URL) {
      setStatus("unavailable");
      return;
    }
    clearTimeout(reconnectTimer);
    setStatus(attempt ? "reconnecting" : "connecting");

    let candidate;
    try {
      candidate = new WebSocket(WS_URL);
    } catch {
      console.error("Aries WS could not open");
      scheduleReconnect();
      return;
    }
    socket = candidate;

    candidate.addEventListener("open", () => {
      attempt = 0;
      setStatus("live");
    });

    candidate.addEventListener("message", (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!message || typeof message !== "object") {
        return;
      }
      if (message.type === "ping") {
        if (candidate.readyState === WebSocket.OPEN) {
          candidate.send(JSON.stringify({type: "pong"}));
        }
        return;
      }
      if (message.type === "pong") {
        return;
      }
      emit(message.type || "message", message);
    });

    candidate.addEventListener("close", (event) => {
      if (socket === candidate) {
        socket = null;
      }
      // Auth/origin policy failures cannot be fixed by reconnecting.
      if (event.code === 1008) {
        attempt = 0;
        setStatus("offline");
        return;
      }
      scheduleReconnect();
    });

    candidate.addEventListener("error", () => {
      try {
        candidate.close();
      } catch {
        scheduleReconnect();
      }
    });
  }

  function stop() {
    stopped = true;
    clearTimeout(reconnectTimer);
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.close(1000, "page closed");
    }
    socket = null;
    setStatus("offline");
  }

  function reconnect() {
    stopped = false;
    attempt = 0;
    connect();
  }

  function on(type: any, handler: any) {
    if (!type || typeof handler !== "function") {
      return;
    }
    if (!listeners.has(type)) {
      listeners.set(type, new Set());
    }
    listeners.get(type).add(handler);
  }

  function off(type: any, handler: any) {
    listeners.get(type)?.delete(handler);
  }

  (window as any).AriesWS = {
    connect,
    stop,
    reconnect,
    on,
    off,
    getStatus: () => status
  };

  window.addEventListener("beforeunload", stop);
})();
