# Frontend pages

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Frontend Pages

### Auth Pages

| Page | Purpose | API |
|------|---------|-----|
| `login.html` | User login | `POST /api/auth/login` |
| `register.html` | Account creation | `POST /api/auth/register` |
| `onboarding.html` | 4-step workspace setup | `POST /api/auth/complete-onboarding` |
| `forgot-password.html` | Request password reset | `POST /api/auth/forgot-password` |
| `reset-password.html` | Reset with token | `POST /api/auth/reset-password` |

### Dashboard

| Page | Purpose | Panes |
|------|---------|-------|
| `dashboard.html` | Main workspace | 10 panes (role-filtered) |

### Public Interface Preview

The home page restores its illustrative interface preview (`#dashboard-preview`):
a static miniature Aries workspace built from the shared showcase panels. It
shows the kinds of records and handoffs the workspace brings together, with no
account data and no interactive demo. Workspace feature pages do not carry their
own demos.

### Detail Pages

| Page | Purpose | API |
|------|---------|-----|
| `creator-detail.html` | Dynamic creator profile | `GET /api/creators/:id` |
| `campaign-detail.html` | Dynamic campaign profile | `GET /api/campaigns/:id` |
| `client-detail.html` | Dynamic client profile | `GET /api/clients/:id` |
| `device-detail.html` | Device status + logs | `GET /api/devices/:id` |
| `job-detail.html` | Automation job + controls | `GET /api/automation/jobs/:id` |

### Payment Pages

| Page | Purpose | API |
|------|---------|-----|
| `invoices.html` | List/create invoices | `GET/POST /api/payments/invoices` |
| `payouts.html` | List/create payouts | `GET/POST /api/payments/payouts` |

### Settings

| Page | Purpose | API |
|------|---------|-----|
| `settings.html` | Profile, password, session | `PUT /api/auth/me`, `POST /api/auth/change-password` |

### Marketing Pages

| Page | Purpose |
|------|---------|
| `index.html` | Landing page with platform overview |
| `about.html` | About page with project vision |
| `creators.html` | Creator management feature page |
| `campaigns.html` | Campaign management feature page |
| `tasks.html` | Task management feature page |
| `clients.html` | Client workspace feature page |
| `revenue.html` | Revenue tracking feature page |
| `integration.html` | Integrations feature page |
