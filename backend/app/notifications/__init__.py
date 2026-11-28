"""Email notification helpers for Aries."""

from app.notifications.email import send_email, send_templated_email
from app.notifications.templates import EmailTemplate, render_template

__all__ = [
    "EmailTemplate",
    "render_template",
    "send_email",
    "send_templated_email",
]
