(function () {
  "use strict";

  const { getSession, signOut, renderSiteNav } = window.Aries;

  async function initNav() {
    // One cached backend session lookup drives both the nav and the guard.
    const user = await getSession();
    renderSiteNav(user);
  }

  initNav();
  window.AriesSession = { getSession, signOut };
})();
