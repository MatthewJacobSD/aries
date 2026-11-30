"use strict";
(function () {
  "use strict";
  const {api, getParam, formatNum, escapeHtml} = window.Aries || {};
  window.AriesDetail = {
    api,
    getParam,
    formatNum,
    escapeHtml,
    // Empty/loading state for a detail page: show the requested region and
    // hide the loaded record so stale content is never left on screen.
    showEmpty: (id) => {
      const el = document.getElementById(id);
      const content = document.getElementById("content");
      if (el) {
        el.style.display = "";
      }
      if (content && content !== el) {
        content.style.display = "none";
      }
    },
    // Loaded state: remove the loading region and reveal the record.
    showContent: (id) => {
      const el = document.getElementById(id);
      const loading = document.getElementById("loading");
      if (loading) {
        loading.style.display = "none";
      }
      if (el) {
        el.style.display = "";
      }
    }
  };
})();
//# sourceMappingURL=detail.js.map
