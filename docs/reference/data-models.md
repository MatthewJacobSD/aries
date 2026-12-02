# Data models

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Data Models

### Entity Relationship Diagram

```
┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│    User      │       │   Creator   │       │  Campaign   │
├─────────────┤       ├─────────────┤       ├─────────────┤
│ id           │       │ id          │       │ id          │
│ email        │       │ name        │       │ name        │
│ full_name    │       │ platform    │       │ client_id   │──→ Client
│ hashed_pwd   │       │ handle      │       │ creator_ids │
│ role         │       │ email       │       │ budget      │
│ created_at   │       │ rev_share   │       │ start_date  │
│ updated_at   │       │ status      │       │ end_date    │
└─────────────┘       │ created_at  │       │ status      │
                      │ updated_at  │       │ created_at  │
                      └─────────────┘       │ updated_at  │
                             │              └─────────────┘
                             │                     │
                             │              ┌─────────────┐
                             │              │    Task      │
                             │              ├─────────────┤
                             │              │ id          │
                             │              │ title       │
                             │              │ campaign_id │──→ Campaign
                             │              │ assigned_to │──→ Creator
                             │              │ due_date    │
                             │              │ priority    │
                             │              │ status      │
                             │              └─────────────┘
                             │
                      ┌─────────────┐       ┌─────────────┐
                      │   Device    │       │AutomationJob│
                      ├─────────────┤       ├─────────────┤
                      │ id          │       │ id          │
                      │ name        │       │ name        │
                      │ platform    │       │ creator_id  │──→ Creator
                      │ serial      │       │ device_id   │──→ Device
                      │ creator_id  │──→ Creator│ type     │
                      │ status      │       │ schedule    │
                      └─────────────┘       │ payload     │
                                            │ status      │
                                            └─────────────┘

                      ┌─────────────┐       ┌─────────────┐
                      │   Payout    │       │   Invoice   │
                      ├─────────────┤       ├─────────────┤
                      │ id          │       │ id          │
                      │ creator_id  │──→ Creator│ client_id│──→ Client
                      │ amount      │       │ campaign_id │──→ Campaign
                      │ currency    │       │ amount      │
                      │ description │       │ currency    │
                      │ status      │       │ due_date    │
                      └─────────────┘       │ line_items  │
                                            │ status      │
                                            └─────────────┘

                      ┌─────────────┐
                      │ Integration │
                      ├─────────────┤
                      │ id          │
                      │ creator_id  │──→ Creator
                      │ type        │ (fanvue, telegram)
                      │ status      │
                      │ config      │
                      └─────────────┘
```

### Table Summary

| Table | Records | Key Relationships |
|-------|---------|-------------------|
| users | User accounts | — |
| creators | Creator profiles | — |
| campaigns | Campaign records | → clients, → creators (JSON array) |
| tasks | Task items | → campaigns, → creators |
| clients | Client records | — |
| devices | Phone farm devices | → creators |
| automation_jobs | Automation jobs | → creators, → devices |
| payouts | Payout records | → creators |
| invoices | Invoice records | → clients, → campaigns |
| integrations | Connected services | → creators |
| auth_records | One-time link hashes (`token`), active sign-ins (`session`) and revoked sign-ins (`deny`), each with `expires_at`; key, kind, user_id, data (JSON). RLS on in Supabase. Expired rows are ignored and swept by the purge loop | user_id (plain value, removed when the account is erased) |
