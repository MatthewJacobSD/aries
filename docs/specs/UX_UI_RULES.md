# Aries – UX / UI Rules

**Document:** `UX_UI_RULES.md`
**Scope:** Assistants (Workspace Guide + Aries Desk), Return-to-Home control, live-update states, empty states, and general interaction clarity
**Status:** Project-wide implementation rule

---

## 1. Core principles

1. **Clarity over cleverness** — Every control, status, and assistant reply must make its purpose and limits obvious at a glance.
2. **Honest automation** — Automated assistants never pretend to be human, never claim to change account data, and always surface the real path to human support.
3. **Context-aware help** — The right assistant appears in the right place with the right scope.
4. **Consistent return paths** — Users can always get back to the public homepage without hunting.
5. **Live-state honesty** — Connection and calculation states are never left ambiguous.
6. **Empty states are useful** — “No data” never feels broken; it explains and offers a next step.
7. **Design-system fidelity** — Use existing tokens (`--cream`, `--ink`, `--panel`, `--gold`, etc.), typography, and motion rules. No new animation libraries.

---

## 2. Assistants: Workspace Guide vs Aries Desk

### 2.1 Scope separation (non-negotiable)

| Assistant | Primary domain | Secondary domain | Must not do |
|-----------|----------------|------------------|-------------|
| **Workspace Guide** | Current dashboard section / pane (Overview, Revenue, Tasks, etc.) | Personal account questions that relate to the workspace the user is in | Answer general website/marketing questions; claim to change data; invent answers outside docs |
| **Aries Desk** | Whole website (what Aries is, how to sign in, integrations, public pages) | Personal questions about account, support routes, documentation | Answer deep dashboard-pane questions as if it can see private data; claim a live agent is connected |

Both assistants may answer **personal questions** (password reset path, how to reach a human, account deletion, etc.), but they must do so by pointing to the correct control or email, never by performing the action themselves.

### 2.2 Workspace Guide rules

- Appears only inside the authenticated dashboard / workspace context.
- Title / header must include the current section (e.g. “Workspace guide · SECTION: OVERVIEW”).
- Opening statement must include the limitation:
  > “Automated navigation guide. No AI backend is connected; I can’t access private records or make changes.”
- Suggested chips must be section-relevant first, then a universal “Need a person?” chip.
- When it cannot answer from documentation it must escalate with the exact hand-off copy used by Aries Desk (email `contact@aries.example` + page + steps to reproduce, no credentials).
- Never reads or displays account balances, unpaid amounts, or private records.

### 2.3 Aries Desk rules

- Available site-wide (public pages + authenticated areas).
- Opening statement:
  > “Hi. I’m the automated Aries assistant. Ask me about the workspace, account, or integrations.”
  and the persistent disclaimer:
  > “Automated answers come from Aries documentation. No live agent is connected.”
- Suggested chips cover site-wide topics (What is Aries?, How do I sign in?, Are the public figures real?, How do I reach a human?, Is the Desk Room a live chat?, How do I reset my password?, Need a person?).
- “Need a person?” / human-support path must surface the same honest message:
  > “The Desk Room and workspace guide are automated. There is no live agent or ticket queue connected here. For account-specific help, email contact@aries.example with the page, what happened, and steps to reproduce it. Do not include passwords or credentials.”
- Never claims a connector is live when the code does not support it.

### 2.4 Shared assistant UX

- Always show a clear “AUTOMATED ASSISTANT” / “AUTOMATED GUIDE” badge.
- Green status dot only when the automated system is reachable; never imply a human is online.
- Input placeholder must match context (“Ask a question…” vs “Ask about this section…”).
- Closing the panel (X) must be obvious and return focus to the underlying page.
- Prefer documentation-backed answers; when documentation is insufficient, hand off to email instead of guessing.

---

## 3. Return-to-Home control

### 3.1 Placement rule

The distinctive geometric Return-to-Home SVG (long horizontal line → 90° curve → downward arrowhead) must sit in a **stable, non-colliding corner** of the viewport:

| Page type | Preferred placement | Fallback |
|-----------|---------------------|----------|
| Auth pages (login, register, forgot-password, onboarding) | **Top-left** or immediately under the page title, away from the form | Bottom-left if top conflicts with branding |
| Public feature pages (Integrations, Tasks, Clients, Revenue, Campaigns, etc.) | **Bottom-left** or **bottom-right** of the main content area (never over primary CTAs) | Top-left secondary link if bottom is occupied by sticky footers |
| Dashboard / workspace pages | Not required (users already have authenticated nav + Home link) | — |

- Never place it so that it overlaps primary form fields, primary CTAs, or the main navigation.
- On mobile it must remain tappable (minimum 44 × 44 px hit area) and must not be pushed under the browser chrome.
- The entire element (SVG + “Return to Home” / “RETURN TO HOME” label) is one clickable `<a href="index.html">`.

### 3.2 Visual & behaviour rules (already partially specified in NAVIGATION_RULES)

- Use a standard Aries button (`.cta`), consistent with the About page; no custom SVG or icon.
- Label: "Return to Home".
- Colours from the design system (`--cream` / `--gold` on hover).
- Subtle hover/focus treatment consistent with `UX_ANIMATION_BACKLOG.md`.
- Respect `prefers-reduced-motion`.
- Preserve the session; do **not** redirect authenticated users to the dashboard.

---

## 4. Live-update & calculation states

From the screenshots (“RECONNECTING LIVE UPDATES…”, “Not calculated”, “No recent activity”):

1. **Connection status** must always be visible when live updates are expected.
   - Connected → quiet green indicator or no badge.
   - Reconnecting / offline → explicit “RECONNECTING LIVE UPDATES…” (or equivalent) with a non-alarming treatment.
2. **Calculated metrics** that cannot yet be computed must show “Not calculated” (or “—”) rather than `$0` or a blank, unless zero is the true value.
3. **Outstanding / unpaid amounts** that come from a different source than the current period must be clearly labelled (e.g. “OUTSTANDING (UNPAID PAYOUTS)”) so they are not confused with “Net this period”.
4. Never leave a metric in an unexplained intermediate state.

---

## 5. Empty states

- Every list / activity table that can be empty must show a purposeful empty state: short explanation + optional next-step CTA.
- “No recent activity” is acceptable only when it is truthful; pair it with guidance when the user is expected to have data (e.g. “Create your first invoice” or “Connect an integration”).
- Empty states use the shared `empty-state.css` patterns (icon, title, description).

---

## 6. Profile & Settings clarity

- Profile page must explicitly state that name, email, password, connected providers, and account deletion live in **Settings**.
- “OPEN SETTINGS” / “GO TO SETTINGS” buttons must be the primary path; the Profile page itself does not duplicate editable fields.
- Assistants (Desk Guide / Account Guide) that mention settings must deep-link or clearly point to the Settings page; they never perform the change.

---

## 7. Visual & interaction consistency checklist

- Active nav item is always indicated (gold underline / weight as already used).
- Role badge is informational only (never a link).
- All automated panels use the same dark panel treatment, gold accent, and Inter / Cormorant hierarchy.
- Buttons that open an assistant are clearly labelled (“ARIES DESK”, “WORKSPACE GUIDE”, “OPEN DESK ROOM”).
- Keyboard focus and reduced-motion rules from the existing design system remain in force.

---

## 8. Implementation & maintenance rules

1. Before changing any assistant copy, placement of Return-to-Home, or live-status treatment, update this document.
2. Workspace Guide and Aries Desk must remain two distinct components with the scope boundaries above; do not merge them into a single “help bot”.
3. Any new public page that needs a Return-to-Home link must follow the placement table in §3.
4. Backend remains the source of truth for data and permissions; frontend assistants never invent numbers or grant access.

---

**This document is the authoritative UX/UI specification for Aries assistants, Return-to-Home placement, live states, and empty-state behaviour.**
