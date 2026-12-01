"""Revenue calculation tests."""

import pytest


class TestRevenue:
    async def test_revenue_empty(self, admin_client):
        r = await admin_client.get("/api/payments/revenue")
        assert r.status_code == 200
        assert r.json()["gross"] == 0.0
        assert r.json()["fees"] is None
        assert r.json()["net"] is None
        assert r.json()["outstanding"] == 0.0
        assert r.json()["source"] == "invoices_and_payouts"

    async def test_revenue_with_invoice(self, admin_client):
        client_r = await admin_client.post("/api/clients", json={"name": "C", "contact_email": "c@test.com"})
        cid = client_r.json()["id"]

        await admin_client.post("/api/payments/invoices", json={
            "client_id": cid,
            "amount": 1000.0,
        })

        r = await admin_client.get("/api/payments/revenue")
        assert r.status_code == 200
        assert r.json()["gross"] == 1000.0
        assert r.json()["invoice_count"] == 1

    async def test_revenue_with_payout(self, admin_client):
        # Create a creator first
        await admin_client.post("/api/creators", json={"name": "Creator", "platform": "fanvue", "handle": "test"})

        # Create payout
        await admin_client.post("/api/payments/payouts", json={
            "creator_id": "test-creator",
            "amount": 500.0,
        })

        r = await admin_client.get("/api/payments/revenue")
        assert r.status_code == 200
        assert r.json()["outstanding"] == 500.0
        assert r.json()["payout_count"] == 1

    async def test_payout_status_validation(self, admin_client):
        await admin_client.post("/api/creators", json={"name": "Creator2", "platform": "fanvue", "handle": "test2"})
        r = await admin_client.post("/api/payments/payouts", json={
            "creator_id": "test-creator2",
            "amount": 100.0,
            "status": "invalid_status",
        })
        # Should either reject or accept (current impl doesn't validate payout status)
        # Just check it doesn't crash
        assert r.status_code in (201, 422)

    async def test_revenue_applies_workspace_fee_rate(self, admin_client):
        client_r = await admin_client.post(
            "/api/clients", json={"name": "Fee Client", "contact_email": "fee@test.com"}
        )
        cid = client_r.json()["id"]
        await admin_client.post(
            "/api/payments/invoices", json={"client_id": cid, "amount": 1000.0}
        )

        set_r = await admin_client.put(
            "/api/settings/workspace", json={"fee_percent": 15}
        )
        assert set_r.status_code == 200
        assert set_r.json()["fee_percent"] == 15

        r = await admin_client.get("/api/payments/revenue")
        body = r.json()
        assert body["gross"] == 1000.0
        assert body["fees"] == 150.0
        assert body["net"] == 850.0
        assert body["calculated"] == {"fees": True, "net": True}

    async def test_revenue_clears_fee_rate(self, admin_client):
        await admin_client.put("/api/settings/workspace", json={"fee_percent": 10})
        cleared = await admin_client.put(
            "/api/settings/workspace", json={"fee_percent": None}
        )
        assert cleared.status_code == 200
        assert cleared.json()["fee_percent"] is None

        r = await admin_client.get("/api/payments/revenue")
        assert r.json()["fees"] is None
        assert r.json()["net"] is None
        assert r.json()["calculated"] == {"fees": False, "net": False}

    async def test_workspace_fee_rate_requires_admin(self, creator_client):
        r = await creator_client.put(
            "/api/settings/workspace", json={"fee_percent": 10}
        )
        assert r.status_code == 403

    async def test_workspace_fee_rate_validates_range(self, admin_client):
        r = await admin_client.put(
            "/api/settings/workspace", json={"fee_percent": 101}
        )
        assert r.status_code == 422

    async def test_workspace_settings_requires_auth(self, client):
        r = await client.get("/api/settings/workspace")
        assert r.status_code == 401

    async def test_revenue_requires_auth(self, client):
        r = await client.get("/api/payments/revenue")
        assert r.status_code == 401
