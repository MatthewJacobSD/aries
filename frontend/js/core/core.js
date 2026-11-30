"use strict";
(function () {
  "use strict";
  const {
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
  } = window.AriesServices || {};
  const {formatNum, escapeHtml, getParam, setScrollLock, isCompactViewport, toggleSiteNav} =
    window.AriesUtils || {};
  const {renderSiteNav, renderAccountSidebar} = window.AriesNavigation || {};
  const {showToast, openModal, closeModal, confirmDialog} = window.AriesModal || {};
  window.Aries = {
    API_URL,
    WS_URL,
    ONBOARD_KEY,
    DRAFT_KEY,
    api,
    checkSession,
    getSession,
    protectPage,
    currentLocation,
    safeNext,
    loginHref,
    redirectToLogin,
    setScrollLock,
    isCompactViewport,
    signOut,
    showToast,
    openModal,
    closeModal,
    confirmDialog,
    formatNum,
    escapeHtml,
    getParam,
    toggleSiteNav,
    renderSiteNav,
    renderAccountSidebar
  };
  window.Aries.protectPage();
})();
//# sourceMappingURL=core.js.map
