# UX & Animation Backlog

Status: audit implemented in the current phase. This file records the items that were intentionally
left out of the implementation pass so a later phase can pick them up with more context.

## Later

- **Pose to Pose** — Needs a design-system pass to define canonical `is-closed`, `is-open`,
  `is-loading`, `is-error` states across pages. Current start/end pairs are adequate for now.

## Not needed

- **Moving in Arcs** — Curved motion paths would add complexity and performance cost without
  improving clarity in an operational dashboard. Keep straight-line, predictable motion.

## Deferred from "Can be added currently"

- **Anticipation wind-up beyond key moments** — A short settle animation was added to modal entry,
  and existing CTA hover lift now acts as the preparatory cue. A system-wide wind-up on every
  control was deferred because it would add latency to search, submit, and navigation actions.
- **Broader staggered list reveals** — Only the first five dashboard rows receive a capped 30 ms
  stagger. Longer staggers were deferred to protect the sub-400 ms interaction feel.
- **Personalised shortcuts and "repeat last action"** — Frequency-of-use work was limited to
  larger primary actions, persistent pane memory, and saved filters. Keyboard shortcuts and
  action history need product decisions before implementation.
- **Full elevation-token migration** — Tokens were added and applied to modals, toasts, dropdowns,
  and the chat panel. Remaining one-off decorative shadows were left alone to keep this pass low risk.
- **Static `#toast-region` elements** — Many pages still contain an unused `aria-live` div. The
  shared toast root in `js/core.js` is the single source of truth; removing the unused markup was
  deferred to avoid a broad HTML-only churn with no user-visible benefit.
- **Formal accessibility verification** — `accessibility.html` still notes gaps around chart
  alternatives and dynamic live-update announcements. These need a third-party audit and are out
  of scope for this code-only pass.

## Notes

- `prefers-reduced-motion` remains authoritative. The global block in `frontend/css/index.css`
  still disables animations/transitions, and additional rules inside that block prevent press
  transforms and modal transforms from reappearing for reduced-motion users.
- No animation libraries were introduced. All motion uses existing CSS custom properties
  (`--ease`, `--spring`, `--transition-fast`, `--transition-base`, `--transition-spring`).
- Toast messages are written with `textContent`; no raw HTML from API responses is inserted.
- Modal focus handling lives in `frontend/js/core.js` and is reused by invoice/payout creation and
  destructive confirmations.
- Deployment topology is unchanged: frontend `API_URL`/`WS_URL` empty values still mean
  same-origin `/api` and `/ws` proxying.
