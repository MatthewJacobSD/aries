async def _register(client, email, password, name):
    await client.post("/api/auth/register", json={
        "email": email,
        "password": password,
        "full_name": name,
    })


async def _login(client, email, password):
    await client.post("/api/auth/logout")
    response = await client.post("/api/auth/login", json={
        "username": email,
        "password": password,
    })
    assert response.status_code == 200
    return (await client.get("/api/auth/me")).json()


class TestOrganisations:
    async def test_root_org_exists_and_first_user_is_owner(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _login(client, "admin@test.com", "Admin1234")
        response = await client.get("/api/organisations")
        assert response.status_code == 200
        orgs = response.json()
        root = next(org for org in orgs if org["is_root"])
        assert root["id"] == "aries-root"
        assert root["role"] == "owner"

    async def test_new_user_joins_root_as_member(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "buyer@test.com", "Buyer1234", "Buyer User")
        await _login(client, "buyer@test.com", "Buyer1234")
        response = await client.get("/api/organisations")
        assert response.status_code == 200
        orgs = response.json()
        root = next(org for org in orgs if org["is_root"])
        assert root["role"] == "member"

    async def test_owner_creates_branch(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _login(client, "admin@test.com", "Admin1234")
        response = await client.post("/api/organisations", json={
            "name": "Atlas Agency",
            "parent_id": "aries-root",
        })
        assert response.status_code == 201
        org = response.json()
        assert org["parent_id"] == "aries-root"
        assert org["role"] == "owner"
        assert org["is_root"] is False

        members = await client.get(f"/api/organisations/{org['id']}/members")
        assert members.status_code == 200
        assert len(members.json()) == 1
        assert members.json()[0]["role"] == "owner"

    async def test_non_member_cannot_view_branch(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "buyer@test.com", "Buyer1234", "Buyer User")
        await _login(client, "admin@test.com", "Admin1234")
        created = await client.post("/api/organisations", json={
            "name": "Private Branch",
            "parent_id": "aries-root",
        })
        org_id = created.json()["id"]
        await _login(client, "buyer@test.com", "Buyer1234")
        response = await client.get(f"/api/organisations/{org_id}")
        assert response.status_code == 403

    async def test_owner_adds_and_removes_member(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "buyer@test.com", "Buyer1234", "Buyer User")
        await _login(client, "admin@test.com", "Admin1234")
        created = await client.post("/api/organisations", json={
            "name": "Shared Branch",
            "parent_id": "aries-root",
        })
        org_id = created.json()["id"]
        buyer = await _login(client, "buyer@test.com", "Buyer1234")

        await _login(client, "admin@test.com", "Admin1234")
        added = await client.post(f"/api/organisations/{org_id}/members", json={
            "user_id": buyer["id"],
            "role": "member",
        })
        assert added.status_code == 201

        await _login(client, "buyer@test.com", "Buyer1234")
        visible = await client.get(f"/api/organisations/{org_id}")
        assert visible.status_code == 200
        assert visible.json()["role"] == "member"

        await _login(client, "admin@test.com", "Admin1234")
        removed = await client.delete(f"/api/organisations/{org_id}/members/{buyer['id']}")
        assert removed.status_code == 204
        await _login(client, "buyer@test.com", "Buyer1234")
        assert (await client.get(f"/api/organisations/{org_id}")).status_code == 403

    async def test_records_are_isolated_between_branches(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "other@test.com", "Other1234", "Other User")
        await _login(client, "admin@test.com", "Admin1234")
        branch = await client.post("/api/organisations", json={
            "name": "Isolated Branch",
            "parent_id": "aries-root",
        })
        org_id = branch.json()["id"]
        # Add the other user to the branch so they can see its records.
        other = await _login(client, "other@test.com", "Other1234")
        await _login(client, "admin@test.com", "Admin1234")
        await client.post(f"/api/organisations/{org_id}/members", json={
            "user_id": other["id"],
            "role": "member",
        })
        created = await client.post("/api/campaigns", json={
            "name": "Branch Campaign",
            "client_id": "client-1",
        })
        assert created.status_code == 201

        # A user only in Aries root cannot see the branch campaign.
        await _register(client, "viewer@test.com", "Viewer1234", "Viewer User")
        await _login(client, "viewer@test.com", "Viewer1234")
        listing = (await client.get("/api/campaigns")).json()
        assert all(item["name"] != "Branch Campaign" for item in listing["items"])

    async def test_cross_org_order_lifecycle(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "seller@test.com", "Seller1234", "Seller User")
        await _register(client, "buyer@test.com", "Buyer1234", "Buyer User")

        # Admin creates two branches and adds a seller to one, buyer to another.
        await _login(client, "admin@test.com", "Admin1234")
        seller_org = (await client.post("/api/organisations", json={
            "name": "Seller Agency", "parent_id": "aries-root",
        })).json()
        buyer_org = (await client.post("/api/organisations", json={
            "name": "Buyer Agency", "parent_id": "aries-root",
        })).json()
        seller = await _login(client, "seller@test.com", "Seller1234")
        buyer = await _login(client, "buyer@test.com", "Buyer1234")
        await _login(client, "admin@test.com", "Admin1234")
        await client.post(f"/api/organisations/{seller_org['id']}/members", json={
            "user_id": seller["id"], "role": "member",
        })
        await client.post(f"/api/organisations/{buyer_org['id']}/members", json={
            "user_id": buyer["id"], "role": "member",
        })

        # Buyer activates their agency and buys from the seller agency.
        await _login(client, "buyer@test.com", "Buyer1234")
        activated = await client.post(f"/api/organisations/{buyer_org['id']}/activate")
        assert activated.status_code == 200
        order = await client.post("/api/orders", json={
            "seller_org_id": seller_org["id"],
            "seller_id": seller["id"],
            "amount": 250.0,
            "description": "Campaign assets",
        })
        assert order.status_code == 201
        detail = order.json()
        assert detail["buyer_org_id"] == buyer_org["id"]
        assert detail["seller_org_id"] == seller_org["id"]

        # Both sides can see the order.
        assert len((await client.get("/api/orders?role=buy")).json()) == 1
        await _login(client, "seller@test.com", "Seller1234")
        assert len((await client.get("/api/orders?role=sell")).json()) == 1

        # Seller fulfils, buyer cannot cancel a fulfilled order status transition rule still allows cancel by buyer only.
        fulfilled = await client.patch(f"/api/orders/{detail['id']}/status", json={"status": "fulfilled"})
        assert fulfilled.status_code == 200
        assert fulfilled.json()["status"] == "fulfilled"

    async def test_buyer_cannot_fulfil_someone_elses_order(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "seller@test.com", "Seller1234", "Seller User")
        await _register(client, "buyer@test.com", "Buyer1234", "Buyer User")
        await _login(client, "admin@test.com", "Admin1234")
        seller_org = (await client.post("/api/organisations", json={
            "name": "Seller Agency", "parent_id": "aries-root",
        })).json()
        seller = await _login(client, "seller@test.com", "Seller1234")
        buyer = await _login(client, "buyer@test.com", "Buyer1234")
        await _login(client, "admin@test.com", "Admin1234")
        await client.post(f"/api/organisations/{seller_org['id']}/members", json={
            "user_id": seller["id"], "role": "member",
        })
        await _login(client, "buyer@test.com", "Buyer1234")
        order = (await client.post("/api/orders", json={
            "seller_org_id": seller_org["id"],
            "seller_id": seller["id"],
            "amount": 100.0,
        })).json()
        denied = await client.patch(f"/api/orders/{order['id']}/status", json={"status": "fulfilled"})
        assert denied.status_code == 403

    async def test_member_cannot_add_members(self, client):
        await _register(client, "admin@test.com", "Admin1234", "Admin User")
        await _register(client, "buyer@test.com", "Buyer1234", "Buyer User")
        await _login(client, "admin@test.com", "Admin1234")
        created = await client.post("/api/organisations", json={
            "name": "Restricted Branch",
            "parent_id": "aries-root",
        })
        org_id = created.json()["id"]
        admin = await _login(client, "admin@test.com", "Admin1234")
        buyer_user = await _login(client, "buyer@test.com", "Buyer1234")
        await _login(client, "admin@test.com", "Admin1234")
        await client.post(f"/api/organisations/{org_id}/members", json={
            "user_id": buyer_user["id"],
            "role": "member",
        })
        await _login(client, "buyer@test.com", "Buyer1234")
        denied = await client.post(f"/api/organisations/{org_id}/members", json={
            "user_id": admin["id"],
            "role": "member",
        })
        assert denied.status_code == 403
