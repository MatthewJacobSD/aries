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


def render_template(name: str, **context) -> EmailTemplate | None:
    """Render a known notification template, or return None if unknown."""
    if name == "password_reset":
        return _password_reset(str(context.get("reset_url", "")))
    if name == "welcome":
        return _welcome(str(context.get("full_name", "")))
    return None
