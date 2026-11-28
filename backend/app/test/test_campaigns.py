"""Campaign CRUD and aggregation tests."""

import pytest


class TestCampaignCRUD:
    async def test_create_campaign_with_brief(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C", "contact_email": "c@test.com"})
        cid = client_r.json()["id"]

        r = await admin_client.post("/api/campaigns", json={
            "name": "Test Campaign",
            "client_id": cid,
            "brief": "This is the campaign brief",
            "budget": 5000.0,
        })
        assert r.status_code == 201
        assert r.json()["name"] == "Test Campaign"
        assert r.json()["brief"] == "This is the campaign brief"
        assert r.json()["created_by"] is not None

    async def test_list_campaigns(self, admin_client):
        r = await admin_client.get("/api/campaigns")
        assert r.status_code == 200
        assert "items" in r.json()

    async def test_get_campaign(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C2", "contact_email": "c2@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={
            "name": "Camp2",
            "client_id": cid,
            "brief": "Campaign brief",
        })
        camp_id = camp_r.json()["id"]

        r = await admin_client.get(f"/api/campaigns/{camp_id}")
        assert r.status_code == 200
        assert r.json()["name"] == "Camp2"
        assert r.json()["brief"] == "Campaign brief"
        assert r.json()["created_by"] is not None

    async def test_update_campaign_brief(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C3", "contact_email": "c3@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp3", "client_id": cid})
        camp_id = camp_r.json()["id"]

        r = await admin_client.put(f"/api/campaigns/{camp_id}", json={"brief": "Updated brief"})
        assert r.status_code == 200
        assert r.json()["brief"] == "Updated brief"

        activity = await admin_client.get(f"/api/campaigns/{camp_id}/activity")
        assert activity.status_code == 200
        assert any(item["action"] == "updated" for item in activity.json())

    async def test_campaign_tasks_endpoint(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C4", "contact_email": "c4@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp4", "client_id": cid})
        camp_id = camp_r.json()["id"]

        # Create a task for this campaign
        await admin_client.post("/api/tasks", json={"title": "Task 1", "campaign_id": camp_id})

        r = await admin_client.get(f"/api/campaigns/{camp_id}/tasks")
        assert r.status_code == 200
        assert len(r.json()) >= 1

    async def test_campaign_activity_endpoint(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C5", "contact_email": "c5@test.com"})
        cid = client_r.json()["id"]
        camp_r = await admin_client.post("/api/campaigns", json={"name": "Camp5", "client_id": cid})
        camp_id = camp_r.json()["id"]

        r = await admin_client.get(f"/api/campaigns/{camp_id}/activity")
        assert r.status_code == 200
        assert len(r.json()) >= 1  # At least "created" activity
        assert r.json()[0]["action"] == "created"

    async def test_invalid_campaign_status_rejected(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C6", "contact_email": "c6@test.com"})
        cid = client_r.json()["id"]

        r = await admin_client.post("/api/campaigns", json={
            "name": "Camp6",
            "client_id": cid,
            "status": "invalid_status",
        })
        assert r.status_code == 422

    async def test_campaign_requires_auth(self, client):
        r = await client.get("/api/campaigns")
        assert r.status_code == 401