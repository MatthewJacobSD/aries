"""Plain-text and HTML email templates."""

from dataclasses import dataclass
from html import escape


@dataclass(frozen=True)
class EmailTemplate:
    subject: str
    plain_text: str
    html: str


def _password_reset(reset_url: str) -> EmailTemplate:
    safe_url = escape(reset_url, quote=True)
    plain_text = (
        "Click here to reset your Aries password: "
        f"{reset_url}\n\n"
        "This link expires in 1 hour.\n"
        "If you did not request a password reset, you can ignore this email.\n"
    )
    html = (
        "<p>Click the link below to reset your Aries password.</p>"
        f'<p><a href="{safe_url}">Reset password</a></p>'
        "<p>This link expires in 1 hour. If you did not request a password "
        "reset, you can ignore this email.</p>"
    )
    return EmailTemplate(
        subject="Reset your Aries password",
        plain_text=plain_text,
        html=html,
    )


def _welcome(full_name: str) -> EmailTemplate:
    safe_name = escape(full_name)
    plain_text = f"Welcome to Aries, {full_name}.\n"
    html = f"<p>Welcome to Aries, {safe_name}.</p>"
    return EmailTemplate(
        subject="Welcome to Aries",
        plain_text=plain_text,
        html=html,
    )


def _email_change(reset_url: str) -> EmailTemplate:
    safe_url = escape(reset_url, quote=True)
    plain_text = (
        "Confirm your new Aries email address: "
        f"{reset_url}\n\n"
        "This link expires in 24 hours.\n"
        "If you did not request this change, you can ignore this email.\n"
    )
    html = (
        "<p>Confirm your new Aries email address.</p>"
        f'<p><a href="{safe_url}">Confirm email</a></p>'
        "<p>This link expires in 24 hours. If you did not request this change, "
        "you can ignore this email.</p>"
    )
    return EmailTemplate(
        subject="Confirm your Aries email address",
        plain_text=plain_text,
        html=html,
    )


def _account_deleted(reset_url: str) -> EmailTemplate:
    safe_url = escape(reset_url, quote=True)
    plain_text = (
        "Your Aries account was scheduled for deletion. "
        "You can restore it within 30 days: "
        f"{reset_url}\n\n"
        "This recovery link expires in 7 days. "
        "If you did not request deletion, contact support immediately.\n"
    )
    html = (
        "<p>Your Aries account was scheduled for deletion.</p>"
        f'<p><a href="{safe_url}">Recover account</a></p>'
        "<p>You can restore it within 30 days. This recovery link expires in 7 days. "
        "If you did not request deletion, contact support immediately.</p>"
    )
    return EmailTemplate(
        subject="Your Aries account was scheduled for deletion",
        plain_text=plain_text,
        html=html,
    )


def _account_recovered(reset_url: str) -> EmailTemplate:
    safe_url = escape(reset_url, quote=True)
    plain_text = (
        "An Aries account recovery was requested. "
        "Confirm the recovery here: "
        f"{reset_url}\n\n"
        "This link expires in 7 days. "
        "If you did not request recovery, you can ignore this email.\n"
    )
    html = (
        "<p>An Aries account recovery was requested.</p>"
        f'<p><a href="{safe_url}">Restore account</a></p>'
        "<p>This link expires in 7 days. If you did not request recovery, "
        "you can ignore this email.</p>"
    )
    return EmailTemplate(
        subject="Restore your Aries account",
        plain_text=plain_text,
        html=html,
    )


def render_template(name: str, **context) -> EmailTemplate | None:
    """Render a known notification template, or return None if unknown."""
    if name == "password_reset":
        return _password_reset(str(context.get("reset_url", "")))
    if name == "welcome":
        return _welcome(str(context.get("full_name", "")))
    if name == "email_change":
        return _email_change(str(context.get("reset_url", "")))
    if name == "account_deleted":
        return _account_deleted(str(context.get("reset_url", "")))
    if name == "account_recovered":
        return _account_recovered(str(context.get("reset_url", "")))
    return None
