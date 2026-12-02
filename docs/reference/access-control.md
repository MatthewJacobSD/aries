# Roles and access control

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Role-Based Access Control

### Roles

| Role | Label | Description |
|------|-------|-------------|
| `admin` | Agency Owner | Full access to all features |
| `creator` | Creator | Own campaigns, tasks, devices, revenue |
| `buyer` | Client/Buyer | Browse creators, view purchased content |

### Permission Matrix

| Resource | admin | creator | buyer |
|----------|-------|---------|-------|
| **Users** | CRUD | Read | Read |
| **Creators** | CRUD | Read | Read |
| **Campaigns** | CRUD | CRUD | Read |
| **Tasks** | CRUD | CRUD | Read |
| **Clients** | CRUD | Read | None |
| **Devices** | CRUD | CRUD | None |
| **Automation** | CRUD | CRUD | None |
| **Payments** | CRUD | Read | Read |
| **Integrations** | CRUD | Read | None |
| **Settings** | Full | Limited | Limited |

### Dashboard Visibility

| Pane | admin | creator | buyer |
|------|-------|---------|-------|
| Overview | Full | Full | Full |
| Revenue | Full | Full | Hidden |
| Creators | Full | Hidden | Hidden |
| Campaigns | Full | Full | Full |
| Tasks | Full | Full | Full |
| Clients | Full | Hidden | Hidden |
| Devices | Full | Full | Hidden |
| Automation | Full | Hidden | Hidden |
| Integrations | Full | Hidden | Hidden |
| Settings | Full | Full | Hidden |

### Registration Logic

- **First user** → `admin` role (agency owner)
- **All subsequent users** → `buyer` role
- **Creator** → chosen by the user during onboarding (`POST /api/auth/complete-onboarding`), or assigned by an admin
