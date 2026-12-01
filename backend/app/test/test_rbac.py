"""Role-based access control tests."""


class TestAdminAccess:
    async def test_admin_can_read_all_modules(self, admin_client):
        for path in (
            "/api/clients",
            "/api/creators",
            "/api/campaigns",
            "/api/tasks",
            "/api/devices",
            "/api/automation/jobs",
            "/api/payments/revenue",
            "/api/integrations",
            "/api/auth/users",
        ):
            response = await admin_client.get(path)
            assert response.status_code == 200, path

    async def test_creator_list_serializes_items(self, admin_client):
        created = await admin_client.post("/api/creators", json={
            "name": "Listed Creator",
            "platform": "fanvue",
            "handle": "listed",
            "email": "listed@test.com",
        })
        assert created.status_code == 201

        response = await admin_client.get("/api/creators")
        assert response.status_code == 200
        assert response.json()["total"] == 1
        assert response.json()["items"][0]["name"] == "Listed Creator"

    async def test_automation_list_serializes_items(self, admin_client):
        creator = await admin_client.post("/api/creators", json={
            "name": "Job Creator",
            "platform": "fanvue",
            "handle": "jobcreator",
            "email": "jobcreator@test.com",
        })
        device = await admin_client.post("/api/devices/register", json={
            "name": "Job Device",
            "platform": "android",
            "serial": "JOB-001",
        })
        assert creator.status_code == 201
        assert device.status_code == 201

        job = await admin_client.post("/api/automation/jobs", json={
            "name": "Listed Job",
            "creator_id": creator.json()["id"],
            "device_id": device.json()["device_id"],
            "type": "post",
        })
        assert job.status_code == 201

        response = await admin_client.get("/api/automation/jobs")
        assert response.status_code == 200
        assert response.json()["total"] == 1
        assert response.json()["items"][0]["name"] == "Listed Job"


class TestCreatorAccess:
    async def test_creator_can_read_core_modules(self, creator_client):
        for path in ("/api/clients", "/api/creators", "/api/campaigns", "/api/tasks"):
            response = await creator_client.get(path)
            assert response.status_code == 200, path

    async def test_creator_can_create_campaign_and_task(self, admin_client):
        client_response = await admin_client.post("/api/clients", json={
            "name": "RBAC Client",
            "contact_email": "rbac@test.com",
        })
        assert client_response.status_code == 201
        client_id = client_response.json()["id"]

        await admin_client.post("/api/auth/register", json={
            "email": "creator-rbac@test.com",
            "password": "Creator1234",
            "full_name": "RBAC Creator",
        })
        await admin_client.post("/api/auth/logout")
        login = await admin_client.post("/api/auth/login", json={
            "username": "creator-rbac@test.com",
            "password": "Creator1234",
        })
        assert login.status_code == 200
        await admin_client.post("/api/auth/complete-onboarding", json={
            "role": "creator",
            "workspace": "Creator Workspace",
            "platforms": ["fanvue"],
            "team": "solo",
        })

        campaign = await admin_client.post("/api/campaigns", json={
            "name": "Creator Campaign",
            "client_id": client_id,
        })
        assert campaign.status_code == 201
        task = await admin_client.post("/api/tasks", json={
            "title": "Creator Task",
            "campaign_id": campaign.json()["id"],
        })
        assert task.status_code == 201

    async def test_creator_cannot_create_client(self, creator_client):
        response = await creator_client.post("/api/clients", json={
            "name": "Blocked",
            "contact_email": "blocked@test.com",
        })
        assert response.status_code == 403

    async def test_creator_can_create_payout(self, creator_client):
        response = await creator_client.post("/api/payments/payouts", json={
            "creator_id": "any-creator",
            "amount": 100.0,
        })
        # Permission is granted to creators; the request is rejected for data
        # reasons (unknown creator), not for insufficient permissions.
        assert response.status_code != 403


class TestBuyerAccess:
    async def test_buyer_can_read_campaigns_tasks_and_creators(self, buyer_client):
        for path in ("/api/campaigns", "/api/tasks", "/api/creators"):
            response = await buyer_client.get(path)
            assert response.status_code == 200, path

    async def test_buyer_cannot_create_records(self, buyer_client):
        responses = [
            await buyer_client.post("/api/campaigns", json={
                "name": "Blocked",
                "client_id": "any-client",
            }),
            await buyer_client.post("/api/tasks", json={
                "title": "Blocked",
                "campaign_id": "any-campaign",
            }),
            await buyer_client.post("/api/clients", json={
                "name": "Blocked",
                "contact_email": "blocked@test.com",
            }),
        ]
        for response in responses:
            assert response.status_code == 403

    async def test_buyer_cannot_update_or_delete(self, buyer_client):
        put = await buyer_client.put("/api/campaigns/any-id", json={"name": "Blocked"})
        delete = await buyer_client.delete("/api/tasks/any-id")
        assert put.status_code == 403
        assert delete.status_code == 403

    async def test_buyer_cannot_access_devices_automation_or_integrations(self, buyer_client):
        for path in (
            "/api/devices",
            "/api/automation/jobs",
            "/api/integrations",
        ):
            response = await buyer_client.get(path)
            assert response.status_code == 403, path
