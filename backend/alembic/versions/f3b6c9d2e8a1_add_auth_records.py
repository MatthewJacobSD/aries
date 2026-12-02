"""add auth_records for sign-in tokens, sessions and revocations

Replaces the Redis store (Redis is off): one-time links, the active-session
list and the revoked-session list live in Postgres so they survive restarts.

Revision ID: f3b6c9d2e8a1
Revises: d2f5a8b1c4e7
Create Date: 2026-12-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f3b6c9d2e8a1'
down_revision: Union[str, None] = 'd2f5a8b1c4e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'auth_records',
        sa.Column('key', sa.String(length=255), nullable=False),
        sa.Column('kind', sa.String(length=16), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=True),
        sa.Column('data', sa.JSON(), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('key'),
    )
    op.create_index('ix_auth_records_kind', 'auth_records', ['kind'])
    op.create_index('ix_auth_records_user_id', 'auth_records', ['user_id'])
    op.create_index('ix_auth_records_expires_at', 'auth_records', ['expires_at'])

    # Supabase exposes tables in `public` through its REST API. Like every
    # other Aries table, keep this one closed to that API: RLS on, no
    # policies. The backend connects as the table owner, which RLS doesn't
    # restrict.
    if op.get_bind().dialect.name == 'postgresql':
        op.execute('ALTER TABLE auth_records ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.drop_index('ix_auth_records_expires_at', table_name='auth_records')
    op.drop_index('ix_auth_records_user_id', table_name='auth_records')
    op.drop_index('ix_auth_records_kind', table_name='auth_records')
    op.drop_table('auth_records')
