"""Search, filtering, sorting, and pagination tests for list endpoints."""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession


async def _campaign(client, name: str, client_id: str = "", **extra):
    payload = {"name": name, "client_id": client_id, **extra}
    if not client_id:
        created = await client.post("/api/clients", json={
            "name": f"Client for {name}",
            "contact_email": f"{name.lower().replace(' ', '-')}@test.com",
        })
        assert created.status_code == 201
        payload["client_id"] = created.json()["id"]
    response = await client.post("/api/campaigns", json=payload)
    assert response.status_code == 201
    return response.json()


async def _task(client, title: str, **extra):
    if "campaign_id" not in extra:
        extra["campaign_id"] = (await _campaign(client, f"Campaign for {title}"))["id"]
    response = await client.post("/api/tasks", json={"title": title, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def _envelope(payload: dict) -> None:
    assert set(payload) == {"items", "total", "page", "limit", "has_next", "has_prev"}
    assert isinstance(payload["total"], int)
    assert isinstance(payload["has_next"], bool)
    assert isinstance(payload["has_prev"], bool)


class TestSearch:
    async def test_task_search_matches_title_and_description(self, admin_client):
        await _task(admin_client, "Alpha launch", description="Quiet briefing")
        await _task(admin_client, "Beta launch", description="Contains alpha notes")

        by_title = (await admin_client.get("/api/tasks?search=alpha")).json()
        assert by_title["total"] == 2

        by_description = (await admin_client.get("/api/tasks?search=quiet")).json()
        assert by_description["total"] == 1
        assert by_description["items"][0]["title"] == "Alpha launch"

        missing = (await admin_client.get("/api/tasks?search=does-not-exist")).json()
        assert missing["total"] == 0
        assert missing["items"] == []

    async def test_case_insensitive_search(self, admin_client):
        await _task(admin_client, "Mixed CASE Task")
        result = (await admin_client.get("/api/tasks?search=mixed")).json()
        assert result["total"] == 1

    async def test_campaign_search_and_client_filter(self, admin_client):
        await _campaign(admin_client, "Spring Campaign", brief="Creator outreach")
        await _campaign(admin_client, "Autumn Campaign", brief="Different work")
        client = await admin_client.post("/api/clients", json={
            "name": "Scoped Client", "contact_email": "scoped@test.com",
        })
        client_id = client.json()["id"]
        await _campaign(admin_client, "Scoped Campaign", client_id=client_id)

        search = (await admin_client.get("/api/campaigns?search=spring")).json()
        assert search["total"] == 1
        assert search["items"][0]["name"] == "Spring Campaign"

        brief = (await admin_client.get("/api/campaigns?search=outreach")).json()
        assert brief["total"] == 1

        scoped = (await admin_client.get(f"/api/campaigns?client_id={client_id}")).json()
        assert scoped["total"] == 1
        assert scoped["items"][0]["name"] == "Scoped Campaign"

    async def test_creator_and_client_search(self, admin_client):
        await admin_client.post("/api/creators", json={
            "name": "Mara Stone", "platform": "fanvue", "handle": "mara", "email": "mara@test.com",
        })
        await admin_client.post("/api/clients", json={
            "name": "Northwind Studio", "contact_email": "hello@northwind.test",
        })

        creators = (await admin_client.get("/api/creators?search=mara")).json()
        assert creators["total"] == 1
        clients = (await admin_client.get("/api/clients?search=northwind")).json()
        assert clients["total"] == 1

    async def test_integration_search_does_not_expose_encrypted_config(self, admin_client, test_engine):
        from app.integrations.service import connect_integration

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            await connect_integration(
                db,
                creator_id="creator-1",
                type="fanvue",
                status="connected",
                config={"api_key": "SUPERSECRETMARKER"},
            )

        by_type = (await admin_client.get("/api/integrations?search=fanvue")).json()
        assert by_type["total"] == 1

        by_secret = (await admin_client.get("/api/integrations?search=SUPERSECRETMARKER")).json()
        assert by_secret["total"] == 0

    async def test_users_search_and_role_filter(self, admin_client):
        await admin_client.post("/api/auth/register", json={
            "email": "searchable@test.com",
            "password": "Search1234",
            "full_name": "Searchable Person",
        })

        search = (await admin_client.get("/api/auth/users?search=searchable")).json()
        assert search["total"] == 1
        assert search["items"][0]["email"] == "searchable@test.com"

        role = (await admin_client.get("/api/auth/users?role=admin")).json()
        assert role["total"] == 1
        assert role["items"][0]["email"] == "admin@test.com"


class TestFilters:
    async def test_task_priority_assigned_to_and_status(self, admin_client):
        await _task(admin_client, "High task", priority="high", status="pending", assigned_to="creator-1")
        await _task(admin_client, "Low task", priority="low", status="completed", assigned_to="creator-2")

        priority = (await admin_client.get("/api/tasks?priority=high")).json()
        assert priority["total"] == 1
        assert priority["items"][0]["title"] == "High task"

        assigned = (await admin_client.get("/api/tasks?assigned_to=creator-2")).json()
        assert assigned["total"] == 1
        assert assigned["items"][0]["title"] == "Low task"

        combined = (await admin_client.get("/api/tasks?priority=high&status=completed")).json()
        assert combined["total"] == 0

    async def test_existing_due_date_filters_still_work(self, admin_client):
        await _task(admin_client, "Today task", due_date="2026-11-28")
        await _task(admin_client, "Later task", due_date="2026-12-01")

        result = (await admin_client.get("/api/tasks?due_after=2026-11-30")).json()
        assert result["total"] == 1
        assert result["items"][0]["title"] == "Later task"

    async def test_payout_and_invoice_filters(self, admin_client, test_engine):
        from app.payments.service import create_payout

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            await create_payout(db, creator_id="creator-1", amount=100, description="October payout")
            await create_payout(db, creator_id="creator-2", amount=200,
                                description="November payout", status="paid")
        client = await admin_client.post("/api/clients", json={
            "name": "Invoice Client", "contact_email": "invoice@test.com",
        })
        client_id = client.json()["id"]
        invoice = await admin_client.post("/api/payments/invoices", json={
            "client_id": client_id, "amount": 500, "currency": "usd",
        })
        assert invoice.status_code == 201, invoice.text
        assert invoice.json()["client_id"] == client_id

        payouts = (await admin_client.get("/api/payments/payouts?status=paid")).json()
        assert payouts["total"] == 1
        assert payouts["items"][0]["creator_id"] == "creator-2"

        creator = (await admin_client.get("/api/payments/payouts?creator_id=creator-1")).json()
        assert creator["total"] == 1
        assert creator["items"][0]["description"] == "October payout"

        search = (await admin_client.get("/api/payments/payouts?search=november")).json()
        assert search["total"] == 1

        invoices = (await admin_client.get(f"/api/payments/invoices?client_id={client_id}")).json()
        assert invoices["total"] == 1

    async def test_device_and_job_creator_filters(self, admin_client):
        device = await admin_client.post("/api/devices/register", json={
            "name": "Phone One", "platform": "android", "serial": "SERIAL-1", "creator_id": "creator-1",
        })
        assert device.status_code == 201
        await admin_client.post("/api/devices/register", json={
            "name": "Phone Two", "platform": "ios", "serial": "SERIAL-2", "creator_id": "creator-2",
        })
        await admin_client.post("/api/automation/jobs", json={
            "name": "Morning job", "creator_id": "creator-1", "device_id": "device-1", "type": "post",
        })

        devices = (await admin_client.get("/api/devices?creator_id=creator-1")).json()
        assert devices["total"] == 1
        assert devices["items"][0]["name"] == "Phone One"

        jobs = (await admin_client.get("/api/automation/jobs?search=morning")).json()
        assert jobs["total"] == 1


class TestSort:
    async def test_sort_ascending_and_descending(self, admin_client):
        await _task(admin_client, "Bravo")
        await _task(admin_client, "Alpha")
        await _task(admin_client, "Charlie")

        ascending = (await admin_client.get("/api/tasks?sort=title")).json()
        assert [item["title"] for item in ascending["items"]] == ["Alpha", "Bravo", "Charlie"]

        descending = (await admin_client.get("/api/tasks?sort=-title")).json()
        assert [item["title"] for item in descending["items"]] == ["Charlie", "Bravo", "Alpha"]

    async def test_unknown_sort_falls_back_to_default(self, admin_client):
        await _task(admin_client, "First")
        await _task(admin_client, "Second")

        response = await admin_client.get("/api/tasks?sort=title;DROP TABLE tasks")
        assert response.status_code == 200
        assert response.json()["total"] == 2

        unknown = (await admin_client.get("/api/tasks?sort=not_a_column")).json()
        default = (await admin_client.get("/api/tasks")).json()
        assert [item["id"] for item in unknown["items"]] == [item["id"] for item in default["items"]]

    async def test_campaign_sort_by_name(self, admin_client):
        await _campaign(admin_client, "Zeta Campaign")
        await _campaign(admin_client, "Alpha Campaign")

        result = (await admin_client.get("/api/campaigns?sort=name")).json()
        assert [item["name"] for item in result["items"]] == ["Alpha Campaign", "Zeta Campaign"]


class TestPagination:
    async def test_all_primary_lists_use_consistent_envelope(self, admin_client):
        await _task(admin_client, "Pagination task")

        for path in (
            "/api/tasks",
            "/api/campaigns",
            "/api/creators",
            "/api/devices",
            "/api/automation/jobs",
            "/api/payments/payouts",
            "/api/payments/invoices",
            "/api/clients",
            "/api/integrations",
            "/api/auth/users",
        ):
            response = await admin_client.get(path)
            assert response.status_code == 200, path
            _envelope(response.json())

    async def test_has_next_and_has_prev(self, admin_client):
        for name in ("One", "Two", "Three"):
            await admin_client.post("/api/clients", json={
                "name": name, "contact_email": f"{name.lower()}@test.com",
            })

        first = (await admin_client.get("/api/clients?page=1&limit=2")).json()
        assert first["total"] == 3
        assert first["page"] == 1
        assert first["limit"] == 2
        assert first["has_next"] is True
        assert first["has_prev"] is False
        assert len(first["items"]) == 2

        second = (await admin_client.get("/api/clients?page=2&limit=2")).json()
        assert second["has_next"] is False
        assert second["has_prev"] is True
        assert len(second["items"]) == 1

    async def test_limit_is_capped_at_100(self, admin_client):
        response = await admin_client.get("/api/tasks?limit=101")
        assert response.status_code == 422

        accepted = await admin_client.get("/api/tasks?limit=100")
        assert accepted.status_code == 200
        assert accepted.json()["limit"] == 100

    async def test_created_range(self, admin_client):
        await _campaign(admin_client, "Dated Campaign")
        today = datetime.now(timezone.utc).date()
        tomorrow = (today + timedelta(days=1)).isoformat()
        yesterday = (today - timedelta(days=1)).isoformat()

        after_tomorrow = (await admin_client.get(
            f"/api/campaigns?created_after={tomorrow}"
        )).json()
        assert after_tomorrow["total"] == 0

        before_yesterday = (await admin_client.get(
            f"/api/campaigns?created_before={yesterday}"
        )).json()
        assert before_yesterday["total"] == 0

        today_onwards = (await admin_client.get(
            f"/api/campaigns?created_after={yesterday}"
        )).json()
        assert today_onwards["total"] == 1

    async def test_invalid_date_returns_422(self, admin_client):
        response = await admin_client.get("/api/tasks?created_after=not-a-date")
        assert response.status_code == 422
