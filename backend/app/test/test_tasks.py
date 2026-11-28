"""Task CRUD and filtering tests."""

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class TestTaskCRUD:
    async def test_unassigned_task_survives_foreign_key_enforcement(self, admin_client, test_engine):
        """Live SQLite enforces FKs; an unset assignee must be NULL, not ''."""
        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            await db.execute(text("PRAGMA foreign_keys=ON"))
            await db.commit()

        client_r = await admin_client.post("/api/clients", json={
            "name": "FK Client", "contact_email": "fk@test.com",
        })
        camp_r = await admin_client.post("/api/campaigns", json={
            "name": "FK Campaign", "client_id": client_r.json()["id"],
        })
        r = await admin_client.post("/api/tasks", json={
            "title": "Unassigned task", "campaign_id": camp_r.json()["id"],
        })
        assert r.status_code == 201, r.text
        assert r.json()["assigned_to"] is None

    async def test_create_task(self, admin_client):
        # Create a client and campaign first
        client_r = await admin_client.post("/api/clients", json={"name": "C", "contact_email": "c@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp", "client_id": cid})
        camp_id = camp_r.json()["id"]

        r = await admin_client.post("/api/tasks", json={
            "title": "Test Task",
            "description": "A test task",
            "blocked_reason": "Waiting for review",
            "campaign_id": camp_id,
            "priority": "high",
            "status": "blocked",
        })
        assert r.status_code == 201
        assert r.json()["title"] == "Test Task"
        assert r.json()["description"] == "A test task"
        assert r.json()["blocked_reason"] == "Waiting for review"
        assert r.json()["status"] == "blocked"

    async def test_list_tasks(self, admin_client):
        r = await admin_client.get("/api/tasks")
        assert r.status_code == 200
        assert "items" in r.json()
        assert "total" in r.json()

    async def test_filter_tasks_by_status(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C2", "contact_email": "c2@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp2", "client_id": cid})
        camp_id = camp_r.json()["id"]

        await admin_client.post("/api/tasks", json={"title": "T1", "campaign_id": camp_id, "status": "pending"})
        await admin_client.post("/api/tasks", json={"title": "T2", "campaign_id": camp_id, "status": "completed"})

        r = await admin_client.get("/api/tasks?status=pending")
        assert r.status_code == 200
        for item in r.json()["items"]:
            assert item["status"] == "pending"

    async def test_filter_tasks_by_campaign(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C3", "contact_email": "c3@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp3", "client_id": cid})
        camp_id = camp_r.json()["id"]

        await admin_client.post("/api/tasks", json={"title": "T1", "campaign_id": camp_id})

        r = await admin_client.get(f"/api/tasks?campaign_id={camp_id}")
        assert r.status_code == 200
        assert r.json()["total"] >= 1

    async def test_update_task(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C4", "contact_email": "c4@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp4", "client_id": cid})
        camp_id = camp_r.json()["id"]

        task_r = await admin_client.post("/api/tasks", json={"title": "T1", "campaign_id": camp_id})
        task_id = task_r.json()["id"]

        r = await admin_client.put(f"/api/tasks/{task_id}", json={"status": "completed", "blocked_reason": ""})
        assert r.status_code == 200
        assert r.json()["status"] == "completed"

    async def test_delete_task(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C5", "contact_email": "c5@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp5", "client_id": cid})
        camp_id = camp_r.json()["id"]

        task_r = await admin_client.post("/api/tasks", json={"title": "T1", "campaign_id": camp_id})
        task_id = task_r.json()["id"]

        r = await admin_client.delete(f"/api/tasks/{task_id}")
        assert r.status_code == 204

    async def test_invalid_status_rejected(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C6", "contact_email": "c6@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp6", "client_id": cid})
        camp_id = camp_r.json()["id"]

        r = await admin_client.post("/api/tasks", json={
            "title": "T1",
            "campaign_id": camp_id,
            "status": "invalid_status",
        })
        assert r.status_code == 422

    async def test_task_requires_auth(self, client):
        r = await client.get("/api/tasks")
        assert r.status_code == 401

    async def test_filter_tasks_by_assigned_to(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C7", "contact_email": "c7@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp7", "client_id": cid})
        camp_id = camp_r.json()["id"]

        await admin_client.post("/api/tasks", json={
            "title": "Assigned",
            "campaign_id": camp_id,
            "assigned_to": "creator-1",
        })
        await admin_client.post("/api/tasks", json={
            "title": "Other",
            "campaign_id": camp_id,
            "assigned_to": "creator-2",
        })

        r = await admin_client.get("/api/tasks?assigned_to=creator-1")
        assert r.status_code == 200
        assert r.json()["total"] == 1
        assert r.json()["items"][0]["title"] == "Assigned"

    async def test_filter_tasks_by_due_date(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C8", "contact_email": "c8@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp8", "client_id": cid})
        camp_id = camp_r.json()["id"]

        await admin_client.post("/api/tasks", json={
            "title": "Early",
            "campaign_id": camp_id,
            "due_date": "2026-01-01",
        })
        await admin_client.post("/api/tasks", json={
            "title": "Late",
            "campaign_id": camp_id,
            "due_date": "2026-06-01",
        })

        before = await admin_client.get("/api/tasks?due_before=2026-03-01")
        assert before.status_code == 200
        assert before.json()["total"] == 1
        assert before.json()["items"][0]["title"] == "Early"

        after = await admin_client.get("/api/tasks?due_after=2026-03-01")
        assert after.status_code == 200
        assert after.json()["total"] == 1
        assert after.json()["items"][0]["title"] == "Late"