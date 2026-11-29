(function () {
  "use strict";

  const { getSession, signOut, escapeHtml } = window.Aries;

  const bindSignOut = (root = document) => {
    root.querySelectorAll("[data-sign-out]").forEach((btn) => {
      if (btn.dataset.ariesSignOutBound) {return;}
      btn.dataset.ariesSignOutBound = "true";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        signOut();
      });
    });
  };

  bindSignOut();

  async function initNav() {
    // One cached backend session lookup drives both the nav and the guard.
    const user = await getSession();

    // Protected destinations are public calls to action only until the backend
    // confirms a session. Never reveal them as signed-in navigation.
    document.querySelectorAll(
      'nav.primary a[href^="dashboard.html"], nav.primary a[href^="settings.html"], nav.primary a[href^="profile.html"], nav.primary a[href^="invoices.html"], nav.primary a[href^="payouts.html"]'
    ).forEach((link) => {
      link.hidden = !user;
    });

    const slot = document.getElementById("authSlot");
    if (!slot) {return;}

    if (user) {
      const roleLabel = user.role
        ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
        : "";
      const displayName = escapeHtml(user.full_name || user.email || "Account");
      slot.innerHTML = `
        ${roleLabel ? `<span class="role-badge">${escapeHtml(roleLabel)}</span>` : ""}
        <a href="profile.html" class="nav-user">${displayName}</a>
        <a href="settings.html">Settings</a>
        <a href="#" data-sign-out>Sign out</a>
      `;
    } else {
      slot.innerHTML = `
        <a href="login.html">Sign in</a>
        <a href="register.html">Create account</a>
      `;
    }
    bindSignOut(slot);
  }

  initNav();
  window.AriesSession = { getSession, signOut };
})();
