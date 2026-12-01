"""add workspace settings

Revision ID: a7c9e1f3b5d7
Revises: e2f4a6b8c0d1
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7c9e1f3b5d7'
down_revision: Union[str, None] = 'e2f4a6b8c0d1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'workspace_settings',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('fee_percent', sa.Float(), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    op.drop_table('workspace_settings')
