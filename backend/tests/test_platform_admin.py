import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main
from auth import create_access_token, hash_password
from database import Base
from models import DiningTable, Restaurant, StaffAccount


@pytest.fixture
def platform_client():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(test_engine, "connect")
    def enable_foreign_keys(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=test_engine)
    test_sessions = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    def override_get_db():
        db = test_sessions()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[main.get_db] = override_get_db
    with test_sessions() as db:
        platform = Restaurant(
            name="Zelvora Platform",
            slug="zelvora-platform",
            owner_name="Platform Owner",
            owner_email="platform-owner@example.test",
            password_hash=hash_password("PlatformOwner@123"),
        )
        venue = Restaurant(
            name="Test Bistro",
            slug="test-bistro",
            owner_name="Venue Owner",
            owner_email="owner@test-bistro.example",
            password_hash=hash_password("OwnerPass@123"),
        )
        db.add_all([platform, venue])
        db.flush()
        app_owner = StaffAccount(
            restaurant_id=platform.id,
            full_name="App Owner",
            email="admin@zelvora.io",
            role="SUPER_ADMIN",
            password_hash=hash_password("AppOwnerPass@123"),
        )
        manager = StaffAccount(
            restaurant_id=venue.id,
            full_name="Venue Manager",
            email="manager@test-bistro.example",
            role="MANAGER",
            password_hash=hash_password("ManagerPass@123"),
        )
        db.add_all([app_owner, manager])
        db.add(
            DiningTable(
                restaurant_id=venue.id,
                label="T01",
                qr_token="test-qr-token",
                qr_enabled=True,
            )
        )
        db.commit()
        platform_id = platform.id
        venue_id = venue.id
        app_owner_id = app_owner.id
        manager_id = manager.id
        owner_version = venue.token_version
        staff_version = manager.token_version
        tenant_version = venue.token_version

    platform_token = create_access_token(
        kind="staff",
        subject_id=app_owner_id,
        restaurant_id=platform_id,
        slug="zelvora-platform",
        email="admin@zelvora.io",
        role="SUPER_ADMIN",
        name="App Owner",
        token_version=1,
        restaurant_token_version=1,
    )
    owner_token = create_access_token(
        kind="owner",
        subject_id=venue_id,
        restaurant_id=venue_id,
        slug="test-bistro",
        email="owner@test-bistro.example",
        role="OWNER",
        name="Venue Owner",
        token_version=owner_version,
        restaurant_token_version=tenant_version,
    )
    manager_token = create_access_token(
        kind="staff",
        subject_id=manager_id,
        restaurant_id=venue_id,
        slug="test-bistro",
        email="manager@test-bistro.example",
        role="MANAGER",
        name="Venue Manager",
        token_version=staff_version,
        restaurant_token_version=tenant_version,
    )
    client = TestClient(main.app)
    try:
        yield {
            "client": client,
            "sessions": test_sessions,
            "platform_token": platform_token,
            "owner_token": owner_token,
            "manager_token": manager_token,
            "platform_id": platform_id,
            "venue_id": venue_id,
            "app_owner_id": app_owner_id,
            "manager_id": manager_id,
        }
    finally:
        main.app.dependency_overrides.pop(main.get_db, None)
        test_engine.dispose()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("role_key", ["owner_token", "manager_token"])
def test_non_super_admin_gets_403_from_every_platform_admin_endpoint(platform_client, role_key):
    client = platform_client["client"]
    token = platform_client[role_key]
    staff_id = platform_client["manager_id"]
    requests = [
        ("GET", "/api/admin/platform-overview", None),
        ("GET", "/api/admin/restaurants/test-bistro/details", None),
        ("PATCH", "/api/admin/restaurants/test-bistro/status", {"is_active": False}),
        ("POST", "/api/admin/restaurants/test-bistro/force-logout", None),
        ("POST", "/api/admin/restaurants/test-bistro/reset-owner-password", {"new_password": "NewOwner@123"}),
        ("PATCH", f"/api/admin/staff/{staff_id}/toggle", {"is_active": False}),
        ("DELETE", f"/api/admin/staff/{staff_id}", None),
        ("DELETE", "/api/admin/restaurants/test-bistro", {"confirmation_name": "Test Bistro"}),
        ("GET", "/api/admin/activity-feed", None),
        ("POST", "/api/admin/restaurants/test-bistro/impersonate", None),
    ]
    for method, path, body in requests:
        response = client.request(method, path, headers=auth(token), json=body)
        assert response.status_code == 403, (method, path, response.text)


def test_suspend_rejects_sessions_login_and_customer_qr_then_reenable_requires_fresh_login(platform_client):
    client = platform_client["client"]
    admin = auth(platform_client["platform_token"])
    owner = auth(platform_client["owner_token"])
    manager = auth(platform_client["manager_token"])

    response = client.patch(
        "/api/admin/restaurants/test-bistro/status",
        headers=admin,
        json={"is_active": False, "suspended_reason": "Policy review"},
    )
    assert response.status_code == 200
    assert response.json()["is_active"] is False
    assert client.get("/api/auth/me", headers=owner).status_code == 403
    assert client.get("/api/auth/me", headers=manager).status_code == 403
    assert client.post("/api/auth/login", json={"email": "owner@test-bistro.example", "password": "OwnerPass@123"}).status_code == 403
    assert client.post("/api/auth/login", json={"email": "manager@test-bistro.example", "password": "ManagerPass@123"}).status_code == 403
    assert client.post("/api/r/test-bistro/qr/open", json={"table_label": "T01", "qr_token": "test-qr-token"}).status_code == 403
    assert client.post(
        "/api/r/test-bistro/orders",
        json={"items": [], "order_type": "TAKEAWAY", "source": "QR"},
    ).status_code == 403

    response = client.patch(
        "/api/admin/restaurants/test-bistro/status",
        headers=admin,
        json={"is_active": True},
    )
    assert response.status_code == 200
    assert client.get("/api/auth/me", headers=owner).status_code == 401
    assert client.get("/api/auth/me", headers=manager).status_code == 401
    assert client.post("/api/auth/login", json={"email": "owner@test-bistro.example", "password": "OwnerPass@123"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "manager@test-bistro.example", "password": "ManagerPass@123"}).status_code == 200


def test_app_owner_staff_toggle_password_reset_activity_and_console_access(platform_client):
    client = platform_client["client"]
    admin = auth(platform_client["platform_token"])
    old_manager = auth(platform_client["manager_token"])
    old_owner = auth(platform_client["owner_token"])
    manager_id = platform_client["manager_id"]

    disabled = client.patch(
        f"/api/admin/staff/{manager_id}/toggle",
        headers=admin,
        json={"is_active": False},
    )
    assert disabled.status_code == 200
    assert client.get("/api/auth/me", headers=old_manager).status_code == 401
    assert client.post("/api/auth/login", json={"email": "manager@test-bistro.example", "password": "ManagerPass@123"}).status_code == 401
    enabled = client.patch(
        f"/api/admin/staff/{manager_id}/toggle",
        headers=admin,
        json={"is_active": True},
    )
    assert enabled.status_code == 200
    assert client.post("/api/auth/login", json={"email": "manager@test-bistro.example", "password": "ManagerPass@123"}).status_code == 200

    reset = client.post(
        "/api/admin/restaurants/test-bistro/reset-owner-password",
        headers=admin,
        json={"new_password": "ChangedOwner@123"},
    )
    assert reset.status_code == 200
    assert client.get("/api/auth/me", headers=old_owner).status_code == 401
    assert client.post("/api/auth/login", json={"email": "owner@test-bistro.example", "password": "OwnerPass@123"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "owner@test-bistro.example", "password": "ChangedOwner@123"}).status_code == 200

    details = client.get("/api/admin/restaurants/test-bistro/details", headers=admin)
    assert details.status_code == 200
    assert details.json()["owner"]["email"] == "owner@test-bistro.example"
    assert details.json()["staff"][0]["email"] == "manager@test-bistro.example"
    assert "password_hash" not in details.text

    feed = client.get("/api/admin/activity-feed", headers=admin)
    assert feed.status_code == 200
    assert any(event["action"] == "OWNER_PASSWORD_RESET" for event in feed.json()["events"])
    assert any(event["action"] == "STAFF_DEACTIVATED" for event in feed.json()["events"])
    filtered_feed = client.get(
        "/api/admin/activity-feed",
        headers=admin,
        params={"restaurant": "test-bistro", "role": "MANAGER"},
    )
    assert filtered_feed.status_code == 200
    assert all(event["restaurant_slug"] == "test-bistro" for event in filtered_feed.json()["events"])

    impersonated = client.post("/api/admin/restaurants/test-bistro/impersonate", headers=admin)
    assert impersonated.status_code == 200
    scoped = auth(impersonated.json()["token"])
    me = client.get("/api/auth/me", headers=scoped)
    assert me.status_code == 200
    assert me.json()["slug"] == "test-bistro"
    assert me.json()["actor"]["role"] == "SUPER_ADMIN"
    assert client.get("/api/r/test-bistro/menu", headers=scoped).status_code == 200

    deleted_staff = client.delete(f"/api/admin/staff/{manager_id}", headers=admin)
    assert deleted_staff.status_code == 200


def test_force_logout_revokes_all_tenant_sessions_and_delete_requires_exact_name(platform_client):
    client = platform_client["client"]
    admin = auth(platform_client["platform_token"])
    old_owner = auth(platform_client["owner_token"])
    old_manager = auth(platform_client["manager_token"])

    revoked = client.post("/api/admin/restaurants/test-bistro/force-logout", headers=admin)
    assert revoked.status_code == 200
    assert client.get("/api/auth/me", headers=old_owner).status_code == 401
    assert client.get("/api/auth/me", headers=old_manager).status_code == 401

    mismatch = client.request(
        "DELETE",
        "/api/admin/restaurants/test-bistro",
        headers=admin,
        json={"confirmation_name": "Wrong name"},
    )
    assert mismatch.status_code == 400
    deleted = client.request(
        "DELETE",
        "/api/admin/restaurants/test-bistro",
        headers=admin,
        json={"confirmation_name": "Test Bistro"},
    )
    assert deleted.status_code == 200
    overview = client.get("/api/admin/platform-overview", headers=admin)
    assert overview.status_code == 200
    assert all(restaurant["slug"] != "test-bistro" for restaurant in overview.json()["restaurants"])
    assert any(restaurant["slug"] == "zelvora-platform" for restaurant in overview.json()["restaurants"])


def test_delete_primary_context_reassigns_super_admin_without_revoking_session(platform_client):
    client = platform_client["client"]
    admin = auth(platform_client["platform_token"])
    deleted = client.request(
        "DELETE",
        "/api/admin/restaurants/zelvora-platform",
        headers=admin,
        json={"confirmation_name": "Zelvora Platform"},
    )
    assert deleted.status_code == 200

    with platform_client["sessions"]() as db:
        app_owner = db.get(StaffAccount, platform_client["app_owner_id"])
        assert app_owner.role == "SUPER_ADMIN"
        assert app_owner.restaurant_id == platform_client["venue_id"]

    me = client.get("/api/auth/me", headers=admin)
    assert me.status_code == 200
    assert me.json()["slug"] == "test-bistro"


def test_super_admin_recovery_requires_server_key_and_revokes_old_session(platform_client):
    client = platform_client["client"]
    admin = auth(platform_client["platform_token"])
    payload = {
        "email": "admin@zelvora.io",
        "recovery_key": "incorrect-key",
        "new_password": "NewAppOwnerPassword123",
    }
    rejected = client.post(
        "/api/auth/super-admin/recover",
        json=payload,
        headers=auth(platform_client["owner_token"]),
    )
    assert rejected.status_code == 403

    payload["recovery_key"] = main.RECOVERY_KEY
    recovered = client.post("/api/auth/super-admin/recover", json=payload)
    assert recovered.status_code == 200
    assert client.get("/api/auth/me", headers=admin).status_code == 401
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@zelvora.io", "password": payload["new_password"]},
    )
    assert login.status_code == 200


def test_ensure_schema_backfills_existing_governance_values_without_wiping_rows(monkeypatch):
    legacy_engine = create_engine("sqlite://")
    with legacy_engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE restaurants (id INTEGER PRIMARY KEY, name TEXT, is_active BOOLEAN, plan_tier TEXT, token_version INTEGER)"
        ))
        connection.execute(text(
            "CREATE TABLE staff_accounts (id INTEGER PRIMARY KEY, restaurant_id INTEGER, token_version INTEGER)"
        ))
        connection.execute(text(
            "INSERT INTO restaurants (id, name, is_active, plan_tier, token_version) VALUES (9, 'Legacy Venue', NULL, '', NULL)"
        ))
        connection.execute(text(
            "INSERT INTO restaurants (id, name, is_active, plan_tier, token_version) VALUES (10, 'Suspended Venue', 0, 'Basic', 8)"
        ))
        connection.execute(text(
            "INSERT INTO staff_accounts (id, restaurant_id, token_version) VALUES (12, 9, NULL)"
        ))

    monkeypatch.setattr(main, "engine", legacy_engine)
    try:
        main.ensure_schema()
        with legacy_engine.connect() as connection:
            venues = connection.execute(text(
                "SELECT id, name, is_active, suspended_reason, plan_tier, token_version FROM restaurants ORDER BY id"
            )).all()
            staff = connection.execute(text(
                "SELECT id, restaurant_id, token_version FROM staff_accounts"
            )).one()
        assert venues == [
            (9, "Legacy Venue", 1, "", "Pro", 1),
            (10, "Suspended Venue", 0, "", "Basic", 8),
        ]
        assert staff == (12, 9, 1)
    finally:
        legacy_engine.dispose()

