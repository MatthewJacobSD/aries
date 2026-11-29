"""add account security columns to users

Revision ID: d1a2b3c4e5f6
Revises: c7f3a1d9e2b4
Create Date: 2026-11-29 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd1a2b3c4e5f6'
down_revision: Union[str, None] = 'c7f3a1d9e2b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('email_verified', sa.Boolean(), nullable=False, server_default=sa.text('false')))
    op.add_column('users', sa.Column('has_password', sa.Boolean(), nullable=False, server_default=sa.text('true')))
    op.add_column('users', sa.Column('preferences', sa.JSON(), nullable=False, server_default=sa.text("'{}'")))
    op.add_column('users', sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('deletion_scheduled_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('password_changed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('last_login_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'last_login_at')
    op.drop_column('users', 'password_changed_at')
    op.drop_column('users', 'deletion_scheduled_at')
    op.drop_column('users', 'deleted_at')
    op.drop_column('users', 'preferences')
    op.drop_column('users', 'has_password')
    op.drop_column('users', 'email_verified')
