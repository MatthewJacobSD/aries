# Aries Theme Specification

**Document:** `THEME_SPEC.md`<br>
**Scope:** Frontend color tokens, light/dark themes, and preference persistence<br>
**Status:** Project-wide implementation rule

---

## 1. Theme behavior

- **Dark is the default theme.** The existing Aries look is the canonical dark style and has not been redesigned.
- **Light is opt-in.** Guests switch themes from the header theme toggle, which is rendered for unauthenticated visitors. Signed-in users can also switch from `frontend/settings.html` → Workspace preferences → Theme.
- The selected theme is applied before CSS loads through `frontend/js/core/theme.js`, preventing a flash of the wrong theme.
- The choice is stored in:
  - `localStorage` key `aries_theme`, used by every static page;
  - the user's backend `preferences.theme` value, used to restore it from Settings.
- Valid values are `dark` and `light`. Anything else falls back to `dark`.
- The active theme is exposed as `data-theme` on `<html>`, for example:

```html
<html lang="en" data-theme="light">
```

---

## 2. Token model

All theme-sensitive colors live in `frontend/css/index.css`.

- `:root` defines the canonical dark palette.
- `html[data-theme="light"]` overrides the same tokens for light mode.
- Hardcoded dark colors were replaced with shared tokens or RGB channel tokens so page-specific styles follow the active theme.

RGB channel tokens are used wherever a color needs alpha transparency:

```css
rgba(var(--cream-rgb), 0.62)
rgba(var(--gold-rgb), 0.12)
```

---

## 3. Dark palette

| Token | Value | Usage |
|---|---:|---|
| `--ink` | `#0c0b09` | Page background |
| `--cream` | `#f4efe6` | Primary text |
| `--panel` | `#141311` | Card backgrounds |
| `--panel-soft` | `#181714` | Elevated surfaces |
| `--panel-raised` | `#1c1a17` | Hover states |
| `--line` | `rgba(var(--cream-rgb), 0.12)` | Borders |
| `--muted` | `rgba(var(--cream-rgb), 0.62)` | Secondary text |
| `--gold` | `#d6b36a` | Accent, highlights |
| `--gold-bright` | `#f0c078` | Bright accent |
| `--good` | `#7dcea0` | Success states |
| `--warning` | `#d8b878` | Warning states |
| `--danger` | `#d9897a` | Error states |
| `--info` | `#a7b1bd` | Informational text |

Surface scale tokens (`--surface-0` through `--surface-5b`) preserve the original dark surface shades used by page-specific styles.

---

## 4. Light palette

| Token | Value | Usage |
|---|---:|---|
| `--ink` | `#f5f0e6` | Page background |
| `--cream` | `#1b1710` | Primary text |
| `--panel` | `#fffaf0` | Card backgrounds |
| `--panel-soft` | `#f7f2e8` | Elevated surfaces |
| `--panel-raised` | `#ece5d8` | Hover states |
| `--line` | `rgba(var(--cream-rgb), 0.16)` | Borders |
| `--muted` | `rgba(var(--cream-rgb), 0.62)` | Secondary text |
| `--gold` | `#8a6524` | Accent, highlights |
| `--gold-bright` | `#6f501b` | Bright accent |
| `--good` | `#247a4e` | Success states |
| `--warning` | `#8a6524` | Warning states |
| `--danger` | `#a63d2f` | Error states |
| `--info` | `#3f607a` | Informational text |

The light surface scale mirrors the dark scale with warm paper tones. Shadows use `--black-rgb`, softened for light mode.

---

## 5. Implementation rules

1. Do not introduce new hardcoded theme colors. Use the closest existing token or add a token pair to both `:root` and `html[data-theme="light"]`.
2. For transparency, use the matching `*-rgb` channel token.
3. Page-scoped CSS may alias global tokens, as `settings-page.css` does with `--stg-*`, but must not hardcode a theme-specific color.
4. Inline styles in HTML and JS must use `var(...)` tokens.
5. New frontend pages must include `js/core/theme.js` in `<head>` before stylesheet links.
6. Keep text contrast at least 4.5:1 for body copy and 3:1 for large text and UI borders.
7. Stylesheets are grouped under `css/base`, `css/layout`, `css/auth`, `css/marketing`, `css/workspace`, `css/detail`, and `css/features`; pages link only `css/global.css`, which imports every group. Assets are grouped under `assets/brand`, `assets/auth`, `assets/workspace`, and `assets/scenes`.

---

## 6. Verification checklist

- Dark theme visuals are unchanged from the original design.
- Light theme applies across public, auth, dashboard, settings, and detail pages.
- Switching theme in Settings persists after reload.
- Switching theme from the guest header toggle persists across pages and reloads.
- No theme flash occurs on first paint.
- No horizontal overflow at 390, 768, 1366, and 1920 px.
- Focus, alert, success, warning, and danger states remain readable in both themes.
- `prefers-reduced-motion` and print rules continue to work.
