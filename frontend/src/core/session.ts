(function (): void {
  "use strict";

  const { getSession, signOut, renderSiteNav, renderAccountSidebar } = window.Aries;

  async function initNav(): Promise<void> {
    const user = await getSession();
    renderSiteNav(user);
    renderAccountSidebar();
  }

  initNav();
  window.AriesSession = { getSession, signOut };
})();