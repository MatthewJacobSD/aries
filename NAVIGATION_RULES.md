# Aries – Navigation Rules and Access Specification

**Document:** `NAVIGATION_RULES.md`
**Scope:** Public website, authentication navigation and dashboard navigation
**Status:** Project-wide implementation rule

---

## 1. Core navigation principles

All Aries pages and dashboard components must follow these rules:

1. Navigation must remain consistent across the website.
2. Public navigation and authenticated navigation must reflect the user's actual session state.
3. Authentication-dependent links must never be displayed incorrectly.
4. Dashboard pane navigation must use buttons, not ordinary page links.
5. Navigation visibility must respect the user's assigned role.
6. Hiding a navigation item is not a security measure. Backend authorization must independently protect restricted resources.
7. Navigation destinations must use the existing project filenames and routes.
8. Do not create duplicate navigation systems or alternative destinations without approval.
9. Preserve responsive navigation behaviour across desktop, tablet and mobile.
10. Any changes to navigation must be reflected in this document.
11. Navigation must never leave the user without a clear path back to the public homepage or to human support.

---

## Related documents

- `UX_UI_RULES.md` — assistants (Workspace Guide vs Aries Desk), Return-to-Home placement, live-update states, empty states, Profile/Settings clarity.

## 2. Root navigation

The root navigation is the primary website header.

It must be consistent across every page that uses the site header, including authentication-flow pages.

### 2.1 Shared navigation renderer

The root navigation is built by `renderSiteNav()` in `frontend/js/core/core.js`.

All pages with a site header must use this shared renderer. Static header markup is a no-JavaScript fallback only and must not be treated as a second navigation system.

The shared renderer receives the already-verified session user. It never infers authentication from local storage or page URLs.

### 2.2 Fixed primary navigation

| Label | Destination | Behaviour |
|---|---|---|
| Home | `index.html` | Navigate to homepage |
| About | `about.html` | Navigate to About page |

Both links stay directly visible on desktop, tablet and mobile. They are never placed inside a dropdown.

The active page is indicated with `aria-current="page"`.

### 2.3 Product dropdown

**Product** is a dropdown trigger, not a navigation link.

| Label | Destination |
|---|---|
| Platform | `index.html#platform` |
| How it works | `index.html#how` |
| Trust | `index.html#trust` |
| Partners | `index.html#partners` |

On the homepage the renderer uses same-page anchors (`#platform`, `#how`, `#trust`, `#partners`). On every other page it uses `index.html#…` so the destinations remain available without duplicating page-specific menus.

### 2.4 Workspace dropdown

The individual feature destinations belong to a separate group named **Workspace**. This name describes the actual purpose of these pages without merging their routes or identities.

| Label | Description | Destination |
|---|---|---|
| Integration | Connect external tools. | `integration.html` |
| Tasks | Plan and track work. | `tasks.html` |
| Clients | Manage client workspaces. | `clients.html` |
| Revenue | Review invoices and payouts. | `revenue.html` |
| Campaigns | Organise campaign work. | `campaigns.html` |

Requirements:

- Each destination keeps its own name, route and behaviour.
- The active destination is indicated with `aria-current="page"`.
- The group is navigation-only; it must not merge or replace the individual page functionality.
- Feature links are available according to the same access rules as their standalone pages.

### 2.5 Authentication slot

Guests see only:

| Label | Destination | Behaviour |
|---|---|---|
| Sign in | `login.html` | Navigate to login |

Authenticated users see a single **Dashboard** navigation item that links directly to `dashboard.html` and also opens the account dropdown.

| Account item | Destination | Behaviour |
|---|---|---|
| Username / account identity | None | Informational display of the verified account |
| Role badge | None | Informational, not clickable |
| Profile | `profile.html` | Open user profile |
| Settings | `settings.html` | Open account settings |
| Sign out | `#` | Execute existing logout handler |

The authenticated identity uses the real session user (`full_name`, then `email` as fallback). It is an identity indicator, not a separate navigation destination.

The word **Dashboard** is a direct link to `dashboard.html`. A separate chevron button beside it toggles the account menu, so touch users can open the menu without losing direct dashboard access. On hover the whole Dashboard group opens the menu.

Profile and Settings remain explicit links in the account dropdown. Sign out appears once in this dropdown; the Settings Danger Zone sign-out control is a deliberate account-management action.

Sign out must execute the existing authentication logout process, invalidate the session and update the interface. Do not implement logout as a simple page navigation.

## 2.6 Return-to-Home navigation

The following public pages must provide a clearly visible **Return to Home** link:

| Page | Link label | Destination |
|---|---|---|
| `tasks.html` | Return to Home | `index.html` |
| `clients.html` | Return to Home | `index.html` |
| `revenue.html` | Return to Home | `index.html` |
| `campaigns.html` | Return to Home | `index.html` |
| `login.html` | Return to Home | `index.html` |
| `register.html` | Return to Home | `index.html` |
| `integration.html` | Return to Home | `index.html` |

### Visual design

The Return to Home element is a standard Aries button (`.cta`), consistent with the buttons used on the About page and elsewhere:

- Label: "Return to Home".
- Styled as a `.cta` button, using existing Aries design tokens and typography.
- No SVG or custom icon; use the existing button styling.
- Keep the entire element clickable and accessible (`<a href="index.html">`).
- Subtle hover/focus treatment consistent with `UX_ANIMATION_BACKLOG.md`.
- Respect `prefers-reduced-motion`.

### Behaviour and presentation

- The link must navigate directly to `index.html`.
- It must remain visible and accessible on desktop, tablet and mobile.
- On the login page, place it in a clearly identifiable position without interfering with the login form.
- On the Tasks, Clients, Revenue and Campaigns pages, keep it visually consistent with the existing Aries navigation and design system.
- Use a semantic anchor (`<a href="index.html">`), not a JavaScript-only button.
- Add a subtle hover/focus interaction consistent with `UX_ANIMATION_BACKLOG.md`.
- Respect `prefers-reduced-motion`.
- Use an inline SVG or an existing icon implementation.
- Do not redirect users to the dashboard instead of the homepage.
- Preserve the user's authentication session when returning home.
- The homepage must then display the appropriate guest or authenticated navigation based on the actual session.

### OpenCode implementation rule

When modifying any of these five pages, verify that the Return to Home link exists, points to `index.html`, and works correctly.

Do not assume that the root navigation header alone satisfies this requirement. Each specified page must provide an accessible return-to-home route.

---

## 3. Dashboard navigation

Dashboard navigation is separate from the public root navigation.

It consists of distinct groups:

1. Grouped dashboard pane navigation (Manage, Work, Systems).
2. Related workspace links shown in the mobile drawer.

These groups must remain logically distinct. Account navigation (Overview, Profile, Desk Room, Settings) belongs to the shared account sidebar on `settings.html`, `profile.html` and `desk.html`, not to the dashboard workspace sidebar.

### 3.1 Dashboard pane buttons

Dashboard pane buttons switch the active dashboard view without navigating to a separate HTML page.

They must be implemented as buttons.

| Label | Pane identifier | Minimum role |
|---|---|---|
| Overview | `overview` | All roles |
| Revenue | `revenue` | Creator |
| Creators | `creators` | Admin |
| Campaigns | `campaigns` | Creator |
| Tasks | `tasks` | Creator |
| Clients | `clients` | Admin |
| Devices | `devices` | Creator |
| Automation | `automation` | Admin |
| Integrations | `integrations` | Admin |

`pane-settings`, `loadSettings`, `data-pane="settings"` and `#settings` are retained as a hidden legacy launcher/summary. Account Settings is not a visible operational dashboard section; editable account controls live on `settings.html`.

Requirements:

- Use the exact pane identifiers listed above.
- Switching panes must not trigger a full-page navigation.
- The active pane must be visually identifiable.
- Only display panes permitted by the user's role.
- Preserve the existing dashboard state-management architecture.
- Do not duplicate pane identifiers or introduce inconsistent naming.

### 3.2 Related workspace links

Related links navigate to separate HTML pages and are exposed only in the dashboard's mobile drawer. Home, Profile and Settings are reached through the shared root navigation instead of being duplicated here.

| Label | Destination | Minimum role |
|---|---|---|
| Desk Room | `desk.html` | All roles |
| Invoices | `invoices.html` | Admin |
| Payouts | `payouts.html` | Admin |

Requirements:

- Related links must navigate to their specified destinations.
- Role restrictions must be applied before displaying restricted links.
- Related links must **not** be styled or behave like pane-switcher buttons.

### 3.3 Shared account sidebar

`settings.html`, `profile.html` and `desk.html` share one account sidebar rendered by `renderAccountSidebar()` in `core.js`.

| Label | Destination |
|---|---|
| Overview | `dashboard.html` |
| Profile | `profile.html` |
| Desk Room | `desk.html` |
| Settings | `settings.html` |

Requirements:

- The renderer determines the active item from the current page file and applies `aria-current="page"`.
- All three pages use the same sidebar width, markup and mobile drawer behaviour.
- The header hamburger navigates the site nav; a separate Account menu button opens the account drawer at 800px and below.
- The drawer has a backdrop, close button, Escape support, focus restoration and `aria-expanded` state.
- Account pages are protected by the existing backend-session guard; Desk Room also uses `data-protected="true"`.
- The account sidebar is separate from the Aries Desk conversation interface.

---

## 4. Role-based navigation

Navigation visibility is determined by the user's authenticated role.

### 4.1 Role visibility

| Role | Permitted navigation |
|---|---|
| All roles | Overview, Home, Desk Room |
| Creator | Overview, Revenue, Campaigns, Tasks, Devices, Settings, Profile, Desk Room, Home |
| Admin | Overview, Revenue, Creators, Campaigns, Tasks, Clients, Devices, Automation, Integrations, Settings, Profile, Invoices, Payouts, Home, Desk Room |

The role table above follows the minimum-role definitions in the navigation tables. Admin inherits every Creator row and adds the Admin-only rows.

Buyer is intentionally limited to the "All roles" set (Overview, Home, Desk Room). If a future change grants Buyers additional navigation, add an explicit Buyer row here.

### 4.2 Implementation requirements

- `dashboard.js` is responsible for applying dashboard role-based navigation visibility, following the existing architecture.
- Do not display navigation items above the authenticated user's assigned role.
- Do not infer roles from usernames, page URLs or frontend-only flags.
- Use the authenticated user's actual role from the existing authentication system.
- If the role cannot be verified, do not expose restricted navigation.
- The backend must enforce the same authorization restrictions independently.

### 4.3 Role badge

The authenticated root navigation must display the user's role badge inside the account dropdown identity block.

The badge must reflect the verified role assigned to the authenticated account.

It must not be clickable.

---

## 5. Authentication-aware navigation

All root navigation components must respond to the actual authentication state.

### Guest state

Display:
- Home
- About
- Product dropdown
- Workspace dropdown
- Sign in

Do not display:
- Dashboard
- Account identity
- Role badge
- Profile
- Authenticated Settings
- Sign out

### Authenticated state

Display:
- Home
- About
- Product dropdown
- Workspace dropdown
- Dashboard with account dropdown containing the account identity, role badge, Profile, Settings and Sign out

Do not display:
- Sign in

### Session handling

- Validate the session using the existing backend authentication mechanism.
- Do not trust local storage or a frontend boolean as proof of authentication.
- Handle expired sessions.
- Update navigation after login and logout.
- Avoid inconsistent navigation between pages.
- Preserve the existing Google and Facebook OAuth implementations.

---

## 6. Dashboard access protection

The dashboard is a protected area.

Requirements:

1. Guests must not access protected dashboard pages.
2. Direct navigation to `dashboard.html` must validate authentication.
3. Refreshing a dashboard page must preserve a valid session.
4. Expired sessions must be handled correctly.
5. Unauthenticated users must be redirected to `login.html`.
6. Where supported, preserve the original requested destination for post-login redirection.
7. Backend APIs must independently validate authentication and role permissions.

Frontend navigation visibility must never be treated as an access-control mechanism.

---

## 7. Responsive navigation

All navigation must support:

- Desktop
- Tablet
- Mobile

Requirements:

- Desktop dropdowns open on hover and close when the pointer leaves the dropdown.
- Dropdown triggers and menus also open on keyboard focus.
- Touch devices open and close dropdowns by click/tap; hover must not be the only interaction.
- Clicking outside the header closes open dropdowns.
- `Escape` closes open dropdowns and returns focus to the trigger when focus was inside a menu.
- The Dashboard link remains directly clickable from its account trigger; its adjacent chevron button is the touch/focus menu control.
- On the dashboard, the header hamburger controls the shared site nav and a separate Workspace menu button controls the dashboard drawer.
- On account pages, the header hamburger controls the shared site nav and a separate Account menu button controls the shared account drawer.
- Mobile navigation must have an accessible open/close control.
- Account identity must remain visible in the mobile account dropdown.
- Dropdown menus render in the normal flow on mobile so they cannot cause horizontal overflow.
- Navigation must not permanently obstruct dashboard content.
- Visible focus states and appropriate ARIA attributes are required.
- Active navigation states must remain identifiable.
- Reduced-motion preferences must be respected.

---

## 8. Development rules for OpenCode

Before modifying navigation:

1. Read this document.
2. Inspect the existing HTML navigation structures.
3. Inspect the existing authentication/session implementation.
4. Inspect `dashboard.js` and the existing role handling.
5. Identify shared headers and duplicated navigation components.
6. Verify all destinations exist before linking to them.
7. Preserve existing authentication and OAuth behaviour.

When implementing navigation changes:

- Follow this specification.
- Reuse `renderSiteNav()` instead of adding page-specific root navigation markup.
- Reuse `renderAccountSidebar()` for Settings, Profile and Desk Room instead of adding page-specific account navigation logic.
- Reuse existing components and styles.
- Avoid duplicate authentication checks.
- Do not invent additional roles or destinations.
- Do not silently change page filenames.
- Do not convert dashboard pane buttons into page links.
- Do not convert ordinary workspace links into pane buttons.
- Update this specification only when a navigation change has been explicitly approved.

### Final verification

After implementation, verify:

- Guest navigation.
- Authenticated navigation.
- Creator navigation.
- Admin navigation.
- Sign-in and sign-out transitions.
- Direct dashboard access.
- Role-based visibility.
- Mobile navigation.
- All navigation destinations.
- Return-to-Home placement matches the placement table in §2.6.
- Workspace Guide and Aries Desk (if present on the page) respect the scope rules in `UX_UI_RULES.md`.

Report any missing pages, inconsistent destinations, unsupported roles or backend authorization gaps instead of silently working around them.

---

**This document is the authoritative navigation specification for Aries.**
