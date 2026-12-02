/**
 * Speed Insights initialization
 * Vercel Speed Insights for page performance tracking
 * @see https://vercel.com/docs/speed-insights
 *
 * This module initializes the Speed Insights queue and dynamically loads
 * the tracking script from the @vercel/speed-insights package.
 */
// Dummy export to make this a module (will be removed from bundle)
export const __moduleMarker = true;
(function () {
  "use strict";
  // Skip if running on the server
  if (typeof window === "undefined") {
    return;
  }
  /**
   * Initialize the Speed Insights queue
   * This sets up the window.si function that queues events before the library loads
   */
  function initQueue() {
    if (window.si) {
      return;
    }
    window.si = function (...params) {
      window.siq = window.siq || [];
      window.siq.push(params);
    };
  }
  /**
   * Dynamically inject the Speed Insights script
   */
  function injectScript() {
    // Check if already loaded
    if (window.sil) {
      return;
    }
    const isDev =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    // Create and append the script element
    const script = document.createElement("script");
    script.defer = true;
    // Use the debug script in development, production script otherwise
    if (isDev) {
      script.src = "https://va.vercel-scripts.com/v1/speed-insights/script.debug.js";
    } else {
      script.src = "/_vercel/speed-insights/script.js";
    }
    // Mark as loaded
    window.sil = true;
    // Insert before the first script tag or append to head
    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }
  // Initialize the queue first
  initQueue();
  // Load the script when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectScript);
  } else {
    injectScript();
  }
})();
//# sourceMappingURL=speed-insights.js.map
