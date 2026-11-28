"""SMTP email delivery with structured notification logging."""

import logging
import smtplib
from email.message import EmailMessage

from app.config import settings
from app.notifications.templates import render_template

logger = logging.getLogger("aries.notifications")


def send_email(
    to_email: str,
    subject: str,
    plain_text: str,
    html: str | None = None,
) -> bool:
    """Send one email via configured SMTP. Returns True only if delivered."""
    if not settings.SMTP_HOST:
        logger.warning(
            "Notification skipped: to=%s subject=%s reason=smtp_not_configured",
            to_email,
            subject,
        )
        return False

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = str(settings.SMTP_FROM)
    message["To"] = to_email
    message.set_content(plain_text)
    if html:
        message.add_alternative(html, subtype="html")

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
            if settings.SMTP_USER and settings.SMTP_PASSWORD:
                server.starttls()
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(message)
    except Exception as exc:
        # Never log credentials or message bodies.
        logger.error("Notification failed: to=%s error=%s", to_email, exc)
        return False

    logger.info("Notification sent: to=%s subject=%s", to_email, subject)
    return True


def send_templated_email(template_name: str, to_email: str, **context) -> bool:
    """Render and send a named notification template."""
    template = render_template(template_name, **context)
    if template is None:
        logger.error("Notification failed: unknown template=%s to=%s", template_name, to_email)
        return False

    sent = send_email(
        to_email=to_email,
        subject=template.subject,
        plain_text=template.plain_text,
        html=template.html,
    )
    if sent:
        logger.info("Notification logged: template=%s to=%s", template_name, to_email)
    return sent
