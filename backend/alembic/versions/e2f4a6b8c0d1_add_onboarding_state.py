"""add onboarding state to users

Revision ID: e2f4a6b8c0d1
Revises: d1a2b3c4e5f6
Create Date: 2026-11-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e2f4a6b8c0d1'
down_revision: Union[str, None] = 'd1a2b3c4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('onboarding_completed', sa.Boolean(), nullable=False, server_default=sa.text('false')))
    op.add_column('users', sa.Column('onboarding_role', sa.String(length=50), nullable=True))
    op.add_column('users', sa.Column('onboarding_workspace', sa.String(length=255), nullable=True))
    op.add_column('users', sa.Column('onboarding_platforms', sa.JSON(), nullable=False, server_default=sa.text("'[]'")))
    op.add_column('users', sa.Column('onboarding_team', sa.String(length=50), nullable=True))

    # Accounts that existed before this feature are returning users. New
    # accounts are created with onboarding_completed=False by the application.
    op.execute(sa.text('UPDATE users SET onboarding_completed = true'))


def downgrade() -> None:
    op.drop_column('users', 'onboarding_team')
    op.drop_column('users', 'onboarding_platforms')
    op.drop_column('users', 'onboarding_workspace')
    op.drop_column('users', 'onboarding_role')
    op.drop_column('users', 'onboarding_completed')
