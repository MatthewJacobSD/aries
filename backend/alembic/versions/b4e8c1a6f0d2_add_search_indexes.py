"""add search indexes

Revision ID: b4e8c1a6f0d2
Revises: 69dc51f303ce
Create Date: 2026-11-28 22:10:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'b4e8c1a6f0d2'
down_revision: Union[str, None] = '69dc51f303ce'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


SEARCH_INDEXES = (
    ('ix_automation_jobs_name', 'automation_jobs', 'name'),
    ('ix_campaigns_name', 'campaigns', 'name'),
    ('ix_clients_name', 'clients', 'name'),
    ('ix_creators_name', 'creators', 'name'),
    ('ix_devices_name', 'devices', 'name'),
    ('ix_tasks_title', 'tasks', 'title'),
)


def upgrade() -> None:
    for index_name, table_name, column_name in SEARCH_INDEXES:
        op.create_index(index_name, table_name, [column_name], unique=False)


def downgrade() -> None:
    for index_name, table_name, _ in reversed(SEARCH_INDEXES):
        op.drop_index(index_name, table_name=table_name)
