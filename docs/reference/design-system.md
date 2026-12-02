# Design system

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Design System

### Themes

Aries supports **dark** and **light** themes. Dark remains the canonical/default style; light is opt-in. Guests can switch themes from the header theme toggle, while signed-in users can also choose in Settings. The choice persists through `js/core/theme.js` plus the user's preference record when signed in. Full token mapping and implementation rules are in [`THEME_SPEC.md`](../specs/THEME_SPEC.md).

### Color Palette

| Token | Value | Usage |
|-------|-------|-------|
| `--cream` | `#f4efe6` | Primary text |
| `--ink` | `#0c0b09` | Background |
| `--panel` | `#141311` | Card backgrounds |
| `--panel-soft` | `#181714` | Elevated surfaces |
| `--panel-raised` | `#1c1a17` | Hover states |
| `--line` | `rgba(244, 239, 230, 0.12)` | Borders |
| `--muted` | `rgba(244, 239, 230, 0.62)` | Secondary text |
| `--gold` | `#d6b36a` | Accent, highlights |
| `--gold-soft` | `rgba(214, 179, 106, 0.12)` | Gold backgrounds |
| `--gold-line` | `rgba(214, 179, 106, 0.3)` | Gold borders |
| `--good` | `#7dcea0` | Success states |
| `--warning` | `#d8b878` | Warning states |

### Typography

| Font | Weight | Usage |
|------|--------|-------|
| Cormorant Garamond | 400, 600 | Headings, metric values, logos |
| Inter | 300, 400, 500, 600 | Body text, navigation |
| JetBrains Mono | 400, 500 | Code, data, timestamps |

### Font Scale

| Token | Size | Usage |
|-------|------|-------|
| `--fs-micro` | 0.5rem | Status indicators |
| `--fs-badge` | 0.62rem | Badges, table headers |
| `--fs-nav` | 0.68rem | Navigation links |
| `--fs-body-sm` | 0.72rem | Small body text |
| `--fs-body` | 0.78rem | Default body text |
| `--fs-body-lg` | 0.82rem | Queue items, strong labels |
| `--fs-heading-sm` | 1.3rem | Section headings |
| `--fs-display` | 1.8rem | Metric values |

### Spacing

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | 0.65rem | Tight gaps |
| `--space-sm` | 0.75rem | Component gaps |
| `--space-md` | 1rem | Standard gaps |
| `--space-lg` | 1.5rem | Section spacing |

### Components

| Component | Files | Description |
|-----------|-------|-------------|
| Empty State | `empty-state.css` | Icon, title, description, variants |
| Modal | `components.css` | Overlay, form container |
| Detail Page | `components.css` | Entity detail view layout |
| Dashboard Shell | `dashboard.css` | Sidebar + main + chat layout |
| Auth Forms | `auth.css` | Login, register, onboarding |
| Settings | `settings.css` | Profile, password, session |
| Campaign Detail | `campaign.css` | Campaign-specific styles |
| Creator Detail | `creator.css` | Creator-specific styles |

### Responsive Breakpoints

| Breakpoint | Behavior |
|------------|----------|
| 1180px | Grid adjustments |
| 1080px | Dashboard collapses to single column |
| 800px | Mobile menu toggle, sidebar becomes slide-out drawer |
| 560px | Full mobile layout, reduced padding |
