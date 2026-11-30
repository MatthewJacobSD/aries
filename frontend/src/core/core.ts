(function (): void {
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
  } = (window as any).AriesServices || {};
  const { formatNum, escapeHtml, getParam, setScrollLock, isCompactViewport, toggleSiteNav } =
    (window as any).AriesUtils || {};
  const { renderSiteNav, renderAccountSidebar } = (window as any).AriesNavigation || {};
  const { showToast, openModal, closeModal, confirmDialog } = (window as any).AriesModal || {};

  (window as any).Aries = {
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

  (window as any).Aries.protectPage();
})();