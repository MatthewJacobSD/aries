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
    signOut,
  } = window.AriesServices || {};
  const {
    formatNum,
    escapeHtml,
    getParam,
    setScrollLock,
    isCompactViewport,
    toggleSiteNav,
  } = window.AriesUtils || {};
  const { renderSiteNav, renderAccountSidebar } = window.AriesNavigation || {};
  const { showToast, openModal, closeModal, confirmDialog } = window.AriesModal || {};

  /* ------------------------[Public API]------------------------ */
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
    renderAccountSidebar,
  };

  // Protected pages opt in with data-protected="true" on <body>.
  window.Aries.protectPage();
})();
