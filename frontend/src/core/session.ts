(function (): void {
  "use strict";

  const { getSession, signOut, renderSiteNav, renderAccountSidebar } = (window as any).Aries || {};

  async function initNav(): Promise<void> {
    const user = await getSession();
    renderSiteNav(user);
    renderAccountSidebar();
  }

  initNav();
  (window as any).AriesSession = { getSession, signOut };
})();