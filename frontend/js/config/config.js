(function () {
  "use strict";

  /**
   * Deployment knobs for the backend API and WebSocket endpoints.
   *
   * Leave API_URL and WS_URL empty when /api and /ws are served through the
   * same origin as the frontend (reverse proxy). For a standalone backend,
   * set them to its absolute HTTP and WS URLs.
   *
   * LOCAL_* values are used only when the page itself is served from
   * localhost or 127.0.0.1. Browsers block plaintext localhost calls from
   * HTTPS pages, so a deployed frontend must use the same-origin proxy or
   * explicit HTTPS/WSS URLs.
   */
  if (!window.AriesConfig) {
    window.AriesConfig = {
      API_URL: "",
      WS_URL: "",
      LOCAL_API_URL: "http://localhost:8000",
      LOCAL_WS_URL: "ws://localhost:8000/ws",
    };
  }
})();
