"""Test fixtures for Aries backend."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture(autouse=True)
def reset_rate_limits():
    """Keep rate-limit counters isolated between tests."""
    from app.auth.rate_limit import _rate_limits

    _rate_limits.clear()
    try:
        import redis
        from app.config import settings

        r = redis.from_url(settings.REDIS_URL, decode_responses=True)
        for key in r.scan_iter("aries:ratelimit:*"):
            r.delete(key)
        for key in r.scan_iter("aries:token:*"):
            r.delete(key)
        for key in r.scan_iter("aries:session:deny:*"):
            r.delete(key)
    except Exception:
        pass
    yield
    _rate_limits.clear()
    try:
        import redis
        from app.config import settings

        r = redis.from_url(settings.REDIS_URL, decode_responses=True)
        for key in r.scan_iter("aries:*"):
            r.delete(key)
    except Exception:
        pass


@pytest_asyncio.fixture(scope="function")
async def test_engine():
    engine = create_async_engine(
        TEST_DATABASE_URL,
        echo=False,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def client(test_engine):
    session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async def _get_test_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _get_test_db
    transport = ASGITransport(app=app)
    # Secure session cookies require an HTTPS-shaped base URL in the test jar.
    async with AsyncClient(transport=transport, base_url="https://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def admin_client(client):
    await client.post("/api/auth/register", json={
        "email": "admin@test.com",
        "password": "Admin1234",
        "full_name": "Admin User",
    })
    await client.post("/api/auth/login", json={
        "username": "admin@test.com",
        "password": "Admin1234",
    })
    return client


@pytest_asyncio.fixture
async def creator_client(client):
    await client.post("/api/auth/register", json={
        "email": "admin@test.com",
        "password": "Admin1234",
        "full_name": "Admin User",
    })
    await client.post("/api/auth/logout")
    await client.post("/api/auth/register", json={
        "email": "creator@test.com",
        "password": "Creator1234",
        "full_name": "Creator User",
    })
    await client.post("/api/auth/login", json={
        "username": "creator@test.com",
        "password": "Creator1234",
    })
    # New accounts default to buyer; opt into creator via onboarding.
    await client.post("/api/auth/complete-onboarding", json={
        "role": "creator",
        "workspace": "Creator Workspace",
        "platforms": ["fanvue"],
        "team": "solo",
    })
    return client


@pytest_asyncio.fixture
async def buyer_client(client):
    """Register an admin and a buyer, then return a client authenticated as buyer."""
    await client.post("/api/auth/register", json={
        "email": "admin@test.com",
        "password": "Admin1234",
        "full_name": "Admin User",
    })
    await client.post("/api/auth/logout")
    await client.post("/api/auth/register", json={
        "email": "creator@test.com",
        "password": "Creator1234",
        "full_name": "Creator User",
    })
    await client.post("/api/auth/logout")
    await client.post("/api/auth/register", json={
        "email": "buyer@test.com",
        "password": "Buyer1234",
        "full_name": "Buyer User",
    })
    await client.post("/api/auth/login", json={
        "username": "buyer@test.com",
        "password": "Buyer1234",
    })
    buyer = (await client.get("/api/auth/me")).json()

    # Promote the third user to buyer using the admin endpoint.
    await client.post("/api/auth/logout")
    await client.post("/api/auth/login", json={
        "username": "admin@test.com",
        "password": "Admin1234",
    })
    result = await client.put(f"/api/auth/users/{buyer['id']}/role", json={"role": "buyer"})
    assert result.status_code == 200

    await client.post("/api/auth/logout")
    await client.post("/api/auth/login", json={
        "username": "buyer@test.com",
        "password": "Buyer1234",
    })
    return client