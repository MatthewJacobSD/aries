(function (): void {
  "use strict";

  if (!window.AriesConfig) {
    window.AriesConfig = {
      API_URL: "",
      WS_URL: "",
      LOCAL_API_URL: "http://localhost:8000",
      LOCAL_WS_URL: "ws://localhost:8000/ws",
    };
  }
})();