"""scope records to organisations

Revision ID: c9a1d3e5f7b2
Revises: b8e4f6a2c9d1
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c9a1d3e5f7b2'
down_revision: Union[str, None] = 'b8e4f6a2c9d1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ('campaigns', 'tasks', 'clients', 'creators', 'invoices', 'payouts')


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column('organisation_id', sa.String(length=36), nullable=True))
        op.create_index(f'ix_{table}_organisation_id', table, ['organisation_id'], unique=False)
        op.execute(
            f"UPDATE {table} SET organisation_id = 'aries-root' WHERE organisation_id IS NULL"
        )


def downgrade() -> None:
    for table in TABLES:
        op.drop_index(f'ix_{table}_organisation_id', table_name=table)
        op.drop_column(table, 'organisation_id')
