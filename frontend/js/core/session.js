"use strict";
(function () {
  "use strict";
  const {getSession, signOut, renderSiteNav, renderAccountSidebar} = window.Aries || {};
  async function initNav() {
    const user = await getSession();
    renderSiteNav(user);
    renderAccountSidebar();
  }
  initNav();
  window.AriesSession = {getSession, signOut};
})();
//# sourceMappingURL=session.js.map
