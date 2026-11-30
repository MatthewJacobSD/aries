"""Email notification tests."""

import logging

from app.config import settings
from app.notifications.email import send_email, send_templated_email
from app.notifications.templates import render_template


class FakeSMTP:
    instances: list["FakeSMTP"] = []

    def __init__(self, host, port, timeout=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.started_tls = False
        self.logged_in = False
        self.messages = []
        FakeSMTP.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def starttls(self):
        self.started_tls = True

    def login(self, username, password):
        self.logged_in = True

    def send_message(self, message):
        self.messages.append(message)


def _configure_smtp(monkeypatch, *, host="smtp.example.com"):
    monkeypatch.setattr(settings, "SMTP_HOST", host)
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USER", "smtp-user")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "smtp-password")
    monkeypatch.setattr(settings, "SMTP_FROM", "noreply@aries.example")
    monkeypatch.setattr(settings, "DEBUG", False)
    FakeSMTP.instances.clear()


async def test_forgot_password_sends_email_when_smtp_configured(client, monkeypatch):
    _configure_smtp(monkeypatch)
    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)

    await client.post("/api/auth/register", json={
        "email": "notify@test.com",
        "password": "Notify1234",
        "full_name": "Notify User",
    })
    response = await client.post("/api/auth/forgot-password", json={
        "email": "notify@test.com",
    })

    assert response.status_code == 200
    assert len(FakeSMTP.instances) == 1
    server = FakeSMTP.instances[0]
    assert server.started_tls is True
    assert server.logged_in is True
    assert len(server.messages) == 1

    message = server.messages[0]
    assert message["To"] == "notify@test.com"
    assert message["Subject"] == "Reset your Aries password"
    body = str(message)
    assert "reset-password.html?token=" in body
    assert "Reset password" in body


async def test_forgot_password_logs_url_when_smtp_not_configured(
    client, monkeypatch, caplog
):
    _configure_smtp(monkeypatch, host=None)
    monkeypatch.setattr(settings, "DEBUG", True)
    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)
    caplog.set_level(logging.DEBUG, logger="aries")

    await client.post("/api/auth/register", json={
        "email": "debug@test.com",
        "password": "Debug1234",
        "full_name": "Debug User",
    })
    response = await client.post("/api/auth/forgot-password", json={
        "email": "debug@test.com",
    })

    assert response.status_code == 200
    assert FakeSMTP.instances == []
    assert "Password reset URL (debug)" in caplog.text
    assert "reset-password.html?token=" in caplog.text


async def test_smtp_failure_does_not_expose_endpoint_error(client, monkeypatch, caplog):
    _configure_smtp(monkeypatch)

    class FailingSMTP(FakeSMTP):
        def send_message(self, message):
            raise RuntimeError("SMTP unavailable")

    monkeypatch.setattr("smtplib.SMTP", FailingSMTP)
    caplog.set_level(logging.ERROR, logger="aries.notifications")

    await client.post("/api/auth/register", json={
        "email": "failure@test.com",
        "password": "Failure1234",
        "full_name": "Failure User",
    })
    response = await client.post("/api/auth/forgot-password", json={
        "email": "failure@test.com",
    })

    assert response.status_code == 200
    assert "Notification failed" in caplog.text


def test_send_email_without_smtp_returns_false(monkeypatch, caplog):
    monkeypatch.setattr(settings, "SMTP_HOST", None)
    caplog.set_level(logging.WARNING, logger="aries.notifications")

    result = send_email("user@test.com", "Subject", "Body")

    assert result is False
    assert "smtp_not_configured" in caplog.text


def test_password_reset_template_contains_reset_url():
    template = render_template(
        "password_reset",
        reset_url="https://app.example/reset-password.html?token=abc123",
    )

    assert template is not None
    assert "https://app.example/reset-password.html?token=abc123" in template.plain_text
    assert "https://app.example/reset-password.html?token=abc123" in template.html
    assert template.subject == "Reset your Aries password"


def test_unknown_template_returns_false(monkeypatch):
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.example.com")

    assert render_template("does_not_exist") is None
    assert send_templated_email("does_not_exist", "user@test.com") is False


async def test_email_notifications_disabled_skips_password_reset(client, monkeypatch):
    _configure_smtp(monkeypatch)
    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)

    await client.post("/api/auth/register", json={
        "email": "optout@test.com",
        "password": "Optout1234",
        "full_name": "Opt Out User",
    })
    await client.post("/api/auth/login", json={
        "username": "optout@test.com",
        "password": "Optout1234",
    })
    prefs = await client.put("/api/auth/preferences", json={"email_notifications": False})
    assert prefs.status_code == 200

    response = await client.post("/api/auth/forgot-password", json={
        "email": "optout@test.com",
    })

    assert response.status_code == 200
    assert FakeSMTP.instances == []


async def test_email_notifications_disabled_skips_email_change(client, monkeypatch):
    _configure_smtp(monkeypatch)
    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)

    await client.post("/api/auth/register", json={
        "email": "changeoptout@test.com",
        "password": "Change1234",
        "full_name": "Change Opt Out",
    })
    await client.post("/api/auth/login", json={
        "username": "changeoptout@test.com",
        "password": "Change1234",
    })
    await client.put("/api/auth/preferences", json={"email_notifications": False})

    response = await client.post("/api/auth/email-change/request", json={
        "new_email": "newaddress@test.com",
        "current_password": "Change1234",
    })

    assert response.status_code == 200
    assert FakeSMTP.instances == []


def test_account_templates_contain_links():
    url = "https://app.example/recover-account.html?token=abc123"

    email_change = render_template(
        "email_change",
        reset_url="https://app.example/confirm-email.html?token=abc123",
    )
    deleted = render_template("account_deleted", reset_url=url)
    recovered = render_template("account_recovered", reset_url=url)

    assert email_change is not None
    assert "confirm-email.html?token=abc123" in email_change.plain_text
    assert deleted is not None
    assert url in deleted.plain_text
    assert recovered is not None
    assert url in recovered.html
