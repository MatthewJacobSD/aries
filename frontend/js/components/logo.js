/* Reusable Aries wordmark for the static frontend.
 *
 * The visual logo is the PNG asset at assets/brand/aries-logo.png. The inline <img>
 * inside <aries-logo> is the no-JavaScript fallback and is replaced by the
 * same image (or a monochrome mask) when the component upgrades.
 *
 * Usage as a vanilla component:
 *   <aries-logo class="aries-logo--site" src="assets/brand/aries-logo.png">
 *     <img src="assets/brand/aries-logo.png" alt="Aries" />
 *   </aries-logo>
 *
 * Usage from JavaScript (returns markup):
 *   window.AriesLogo({ className: "aries-logo--site" });
 *   window.AriesLogo({ className: "aries-logo--mono", monochrome: true });
 */
(function () {
  "use strict";

  var DEFAULT_SRC = "assets/brand/aries-logo.png";

  function escapeAttr(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function AriesLogo(options) {
    var config = options || {};
    var className = config.className || "";
    var src = config.src || DEFAULT_SRC;
    var alt = config.alt == null ? "Aries" : config.alt;
    var monochrome = Boolean(config.monochrome);
    var classes = "aries-logo" + (className ? " " + className : "") + (monochrome ? " aries-logo--mono" : "");

    if (monochrome) {
      return '<span class="' + escapeAttr(classes) + '" role="img" aria-label="' + escapeAttr(alt) + '"></span>';
    }

    return '<img class="' + escapeAttr(classes) + '" src="' + escapeAttr(src) + '" alt="' + escapeAttr(alt) + '" />';
  }

  window.AriesLogo = AriesLogo;

  function AriesLogoElement() {
    return Reflect.construct(HTMLElement, [], this.constructor);
  }

  AriesLogoElement.prototype = Object.create(HTMLElement.prototype);
  AriesLogoElement.prototype.constructor = AriesLogoElement;
  AriesLogoElement.prototype.connectedCallback = function () {
    if (this.getAttribute("data-logo-rendered") === "true") return;

    var className = this.getAttribute("class") || "";
    var src = this.getAttribute("src") || DEFAULT_SRC;
    var alt = this.getAttribute("alt") || "Aries";
    var monochrome = this.hasAttribute("monochrome");

    try {
      this.innerHTML = AriesLogo({ className: className, src: src, alt: alt, monochrome: monochrome });
      this.setAttribute("data-logo-rendered", "true");
    } catch (error) {
      // Keep the inline <img> fallback if rendering fails.
    }
  };

  if (typeof customElements !== "undefined" && !customElements.get("aries-logo")) {
    customElements.define("aries-logo", AriesLogoElement);
  }
})();
