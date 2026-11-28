# Aries — Web Development Plan

**Date:** 2026-11-28  
**Repository:** https://github.com/MatthewJacobSD/aries  
**Branch:** master (up to date with origin)

---

## Overview

This plan covers 5 phases of frontend/backend integration work to make Aries
an honest, functional operational workspace. Each phase builds on the previous one.

The backend now has:
- Task context (description, blocked_reason, status enum, IsoDate, filters)
- Campaign context (brief, status enum, campaign tasks endpoint, activity log)
- Revenue from records (calculated from invoices/payouts)
- Password reset with rate limiting
- Record-level scoping (admin/creator/buyer)
- Device heartbeat (register, heartbeat, presence)
- Integration events (event + delivery models, campaign status triggers)
- Credential encryption at rest (Fernet)
- Security headers, CORS tightening, account deletion

The frontend still needs to be wired to these new capabilities.

---

## Phase 1: Frontend Wiring (Backend → UI)

**Goal:** Connect existing pages to the new backend endpoints.

### 1.1 Campaign Detail Page
- **File:** `frontend/campaign-detail.html`
- **Changes:**
  - Show campaign brief in the details table ✅ (done)
  - Fetch and display campaign tasks from `/api/campaigns/{id}/tasks` ✅ (done)
  - Fetch and display activity log from `/api/campaigns/{id}/activity` ✅ (done)
  - Show task blocked_reason in task list
  - Show task description in task list
  - Add "No tasks yet" / "No activity recorded" empty states

### 1.2 Task Display
- **Files:** `frontend/dashboard.html` (tasks pane), `frontend/tasks.html`
- **Changes:**
  - Show task description in task list items
  - Show blocked_reason when task is blocked
  - Add "Mine" filter (filter by assigned_to = current user)
  - Add "Due today" filter (due_date = today)
  - Add "Upcoming" filter (due_date > today)
  - Add "Blocked" filter (status = blocked)
  - Wire filter buttons to actual API calls

### 1.3 Dashboard Revenue Pane
- **File:** `frontend/dashboard.html` (revenue pane)
- **Changes:**
  - Show gross, fees (null → "Not calculated"), net (null → "Not calculated")
  - Show outstanding balance
  - Show source label ("Calculated from invoices and payouts")
  - Show as_of timestamp
  - Show invoice_count and payout_count
  - Empty state: "No revenue recorded" when gross is 0

### 1.4 Creator Detail Page
- **File:** `frontend/creator-detail.html`
- **Changes:**
  - Fetch creator's campaigns from `/api/campaigns?creator_id=...` (needs new filter)
  - Show creator's total revenue from `/api/creators/{id}/stats`
  - Replace placeholder text with real data or "Not available"

### 1.5 Client Detail Page
- **File:** `frontend/client-detail.html`
- **Changes:**
  - Fetch client's campaigns from `/api/campaigns?client_id=...` (needs new filter)
  - Replace placeholder text with real data or "Not available"

**Estimated effort:** 3-4 hours  
**Dependencies:** Backend endpoints exist ✅

---

## Phase 2: Campaign Detail Page (Complete)

**Goal:** Make the campaign detail page a true operational hub.

### 2.1 Brief Display
- Show the campaign brief prominently at the top
- Editable inline (PUT /api/campaigns/{id} with brief field)

### 2.2 Task Management
- List all tasks for this campaign
- Show task status, owner, due date, blocked reason
- Quick actions: change status, mark blocked, mark complete
- "Add task" button that creates a task linked to this campaign

### 2.3 Activity Timeline
- Show chronological list of changes
- Each entry: who, what changed, old → new, when
- "No changes recorded" empty state

### 2.4 Financial Summary
- Show invoices linked to this campaign
- Show payouts linked to this campaign (via creator)
- Show total campaign revenue

### 2.5 Role-Specific Views
- Admin: full view + edit
- Creator: view + own tasks
- Buyer: view only (no edit, no internal notes)

**Estimated effort:** 4-5 hours  
**Dependencies:** Phase 1 ✅

---

## Phase 3: Task Management UI

**Goal:** Make tasks actionable and self-explaning.

### 3.1 Task List View (Dashboard)
- Show: title, description (truncated), owner, due date, priority, status, blocked reason
- Color-code by priority (high=red, medium=yellow, low=green)
- Show blocked reason inline when status=blocked
- Sort by: due date, priority, status

### 3.2 Task Filters
- "All" — show all tasks
- "Mine" — filter by assigned_to = current user
- "Due today" — filter by due_date = today
- "Upcoming" — filter by due_date > today
- "Blocked" — filter by status = blocked
- "Completed" — filter by status = completed
- Wire filter buttons to API calls with query params

### 3.3 Task Creation
- Modal/form to create a task
- Fields: title (required), description, campaign (dropdown), assigned_to (dropdown), due_date, priority, status
- Validation: title required, campaign required

### 3.4 Task Editing
- Inline editing of status, priority, blocked_reason
- Full edit modal for title, description, due_date, assigned_to

### 3.5 Blocked State UX
- When marking a task as blocked, prompt for blocked_reason
- Show blocked_reason prominently (red text, icon)
- Show "unblock" button that clears blocked_reason and sets status to in_progress

**Estimated effort:** 5-6 hours  
**Dependencies:** Phase 1, Phase 2

---

## Phase 4: Revenue Page (Live Data)

**Goal:** Replace static demo data with live API calls.

### 4.1 Revenue Overview
- Fetch from `/api/payments/revenue`
- Show: gross (from invoices), outstanding (from payouts), fees (null → "Not calculated"), net (null → "Not calculated")
- Show source label and as_of timestamp
- Show invoice_count and payout_count
- Empty state: "No revenue recorded" when gross is 0 and outstanding is 0

### 4.2 Payout List
- Fetch from `/api/payments/payouts`
- Show: creator, amount, currency, status, description, date
- Status filter: pending, ready, cleared, cancelled
- Create payout form (admin only)

### 4.3 Invoice List
- Fetch from `/api/payments/invoices`
- Show: client, campaign, amount, currency, due_date, status, line_items
- Status filter: pending, sent, paid, cancelled
- Create invoice form (admin only)

### 4.4 Remove Demo Data
- Remove static dollar amounts
- Remove fake ledger entries
- Remove fake audit trail log
- Replace with "Demo / Sample data only" notice or live data

**Estimated effort:** 4-5 hours  
**Dependencies:** Phase 1

---

## Phase 5: Integration Desk

**Goal:** Show integration state and delivery tracking.

### 5.1 Integration List
- Fetch from `/api/integrations`
- Show: type, status, created date
- Connect/disconnect buttons (admin only)
- Empty state: "No integrations configured"

### 5.2 Delivery Tracking
- Fetch from `/api/integrations/deliveries`
- Show: event type, destination, status (pending/sent/failed), attempt count, HTTP status, last error, timestamp
- Retry button for failed deliveries
- Empty state: "No deliveries recorded"

### 5.3 Campaign Status Change → Event
- When a campaign status is updated, show that an event was created
- Link to the delivery record if a webhook destination exists

### 5.4 Honest Labeling
- Mark Fanvue/Telegram as "Not available" (credentials stored but no API calls)
- Mark Stripe webhook as "Not configured" (no signature verification)
- Remove fake event delivery log from integration.html

**Estimated effort:** 3-4 hours  
**Dependencies:** Phase 1, Phase 2

---

## Implementation Order

```
Phase 1 (Frontend Wiring)
  ↓
Phase 2 (Campaign Detail) + Phase 4 (Revenue Page)  [parallel]
  ↓
Phase 3 (Task Management UI)
  ↓
Phase 5 (Integration Desk)
```

## Total Estimated Effort: 19-24 hours

## Files to Modify

### Phase 1
- `frontend/campaign-detail.html` — already partially done
- `frontend/dashboard.html` — tasks pane, revenue pane
- `frontend/creator-detail.html` — wire campaigns/earnings
- `frontend/client-detail.html` — wire campaigns

### Phase 2
- `frontend/campaign-detail.html` — brief, tasks, activity, financials

### Phase 3
- `frontend/dashboard.html` — task list with context
- `frontend/tasks.html` — remove static data, wire to API
- `frontend/js/tasks.js` — new file for task management

### Phase 4
- `frontend/revenue.html` — replace static with live API calls
- `frontend/js/revenue.js` — new file for revenue management

### Phase 5
- `frontend/integration.html` — replace static with live API calls
- `frontend/js/integrations.js` — new file for integration management

## Backend Changes Needed

### Phase 1
- Add `creator_id` filter to campaigns list endpoint
- Add `client_id` filter to campaigns list endpoint

### Phase 2
- Add invoice/payout aggregation by campaign

### Phase 3
- None (backend already supports task CRUD + filtering)

### Phase 4
- None (backend already supports revenue/payouts/invoices)

### Phase 5
- Add webhook destination config to integration model (optional)

---

## Notes

1. **No framework migration** — keep vanilla JS
2. **No new dependencies** — use existing fetch/JS
3. **Progressive enhancement** — pages work without JS (static content)
4. **Empty states** — every list has a "no data" message
5. **Error handling** — every API call has error handling
6. **Loading states** — show loading indicators during fetch

---

*End of plan.*