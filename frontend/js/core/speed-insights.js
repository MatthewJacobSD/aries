/**
 * Speed Insights initialization
 * Vercel Speed Insights for page performance tracking
 * @see https://vercel.com/docs/speed-insights
 */

(function () {
  "use strict";

  /**
   * Initialize the Speed Insights queue
   * This sets up the window.si function that queues events before the library loads
   * When deployed to Vercel, the Speed Insights script is automatically injected
   * and will process this queue.
   */
  function initSpeedInsights() {
    // Skip if already initialized
    if (window.si) {
      return;
    }

    // Initialize the queue function that collects events before the library loads
    window.si =
      window.si ||
      function () {
        (window.siq = window.siq || []).push(arguments);
      };
  }

  // Initialize the queue immediately
  initSpeedInsights();

  // Export to global Aries namespace if available
  if (window.Aries) {
    window.Aries.speedInsights = {
      init: initSpeedInsights
    };
  }
})();
