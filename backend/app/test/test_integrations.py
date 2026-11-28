"""Integration event and delivery tests."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


UNREACHABLE_URL = "http://127.0.0.1:9/webhook"


class _FakeResponse:
    def __init__(self, status_code: int, text: str):
        self.status_code = status_code
        self.text = text


class _FakeAsyncClient:
    def __init__(self, status_code: int):
        self.status_code = status_code

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def post(self, url, json=None):
        return _FakeResponse(self.status_code, "mock response")


async def _create_delivery(test_engine):
    from app.integrations.event_service import create_delivery, create_event

    async with AsyncSession(test_engine, expire_on_commit=False) as db:
        event = await create_event(
            db,
            event_type="test.event",
            entity_type="campaign",
            entity_id="campaign-1",
            payload={"message": "hello"},
        )
        delivery = await create_delivery(db, event.id, UNREACHABLE_URL)
        return delivery.id


class TestCampaignIntegrationEvents:
    async def test_status_change_creates_delivery(self, admin_client, test_engine):
        from sqlalchemy import select

        from app.integrations.event_service import get_deliveries
        from app.integrations.service import connect_integration
        from app.models.integration_event import IntegrationEvent

        client_response = await admin_client.post("/api/clients", json={
            "name": "Integration Client",
            "contact_email": "integration@test.com",
        })
        client_id = client_response.json()["id"]
        campaign_response = await admin_client.post("/api/campaigns", json={
            "name": "Integration Campaign",
            "client_id": client_id,
        })
        campaign_id = campaign_response.json()["id"]

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            await connect_integration(
                db,
                creator_id="",
                type="webhook",
                status="connected",
                config={"webhook_url": "http://127.0.0.1:9/hook"},
            )

        response = await admin_client.put(
            f"/api/campaigns/{campaign_id}",
            json={"status": "active"},
        )
        assert response.status_code == 200

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            deliveries = await get_deliveries(db)
            assert len(deliveries) == 1
            events = (await db.execute(select(IntegrationEvent))).scalars().all()
            assert len(events) == 1
            assert events[0].event_type == "campaign.status_changed"


class TestDeliveryRetry:
    async def test_retry_delivery_endpoint(self, admin_client, test_engine):
        from app.integrations.event_service import get_deliveries

        delivery_id = await _create_delivery(test_engine)
        response = await admin_client.post(
            f"/api/integrations/deliveries/{delivery_id}/retry"
        )
        assert response.status_code == 200

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            deliveries = await get_deliveries(db)
            assert len(deliveries) == 1
            assert deliveries[0].attempt == 1

    async def test_retry_unknown_delivery_returns_404(self, admin_client):
        response = await admin_client.post(
            "/api/integrations/deliveries/does-not-exist/retry"
        )
        assert response.status_code == 404


class TestWebhookDelivery:
    async def test_successful_webhook_delivery(self, test_engine, monkeypatch):
        import httpx

        from app.integrations.event_service import attempt_delivery

        monkeypatch.setattr(
            httpx,
            "AsyncClient",
            lambda **kwargs: _FakeAsyncClient(200),
        )
        delivery_id = await _create_delivery(test_engine)

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            from app.models.integration_event import IntegrationDelivery

            delivery = (
                await db.execute(
                    select(IntegrationDelivery).where(IntegrationDelivery.id == delivery_id)
                )
            ).scalar_one()
            result = await attempt_delivery(db, delivery, {"message": "hello"})

        assert result.status == "sent"
        assert result.http_status == 200
        assert result.attempt == 1

    async def test_failed_webhook_delivery(self, test_engine, monkeypatch):
        import httpx

        from app.integrations.event_service import attempt_delivery

        monkeypatch.setattr(
            httpx,
            "AsyncClient",
            lambda **kwargs: _FakeAsyncClient(500),
        )
        delivery_id = await _create_delivery(test_engine)

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            from app.models.integration_event import IntegrationDelivery

            delivery = (
                await db.execute(
                    select(IntegrationDelivery).where(IntegrationDelivery.id == delivery_id)
                )
            ).scalar_one()
            result = await attempt_delivery(db, delivery, {"message": "hello"})

        assert result.status == "failed"
        assert result.http_status == 500
        assert "HTTP 500" in result.last_error
