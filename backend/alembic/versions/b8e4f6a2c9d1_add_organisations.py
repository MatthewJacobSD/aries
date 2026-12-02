"""add organisations

Revision ID: b8e4f6a2c9d1
Revises: a7c9e1f3b5d7
Create Date: 2026-12-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b8e4f6a2c9d1'
down_revision: Union[str, None] = 'a7c9e1f3b5d7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'organisations',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('slug', sa.String(length=255), nullable=False),
        sa.Column('parent_id', sa.String(length=36), nullable=True),
        sa.Column('owner_id', sa.String(length=36), nullable=True),
        sa.Column('is_root', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['parent_id'], ['organisations.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('slug'),
    )
    op.create_index('ix_organisations_name', 'organisations', ['name'], unique=False)
    op.create_index('ix_organisations_slug', 'organisations', ['slug'], unique=True)
    op.create_index('ix_organisations_parent_id', 'organisations', ['parent_id'], unique=False)

    op.create_table(
        'organisation_members',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('org_id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=False),
        sa.Column('role', sa.String(length=50), nullable=False, server_default='member'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['org_id'], ['organisations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('org_id', 'user_id', name='uq_org_member'),
    )
    op.create_index('ix_organisation_members_org_id', 'organisation_members', ['org_id'], unique=False)
    op.create_index('ix_organisation_members_user_id', 'organisation_members', ['user_id'], unique=False)

    op.add_column('users', sa.Column('default_org_id', sa.String(length=36), nullable=True))

    # Seed the Aries root organisation. Sub-branches point to this via parent_id.
    op.execute(
        "INSERT INTO organisations (id, name, slug, parent_id, owner_id, is_root, created_at, updated_at) "
        "VALUES ('aries-root', 'Aries', 'aries', NULL, NULL, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
    )


def downgrade() -> None:
    op.execute("DELETE FROM organisations WHERE id = 'aries-root'")
    op.drop_column('users', 'default_org_id')
    op.drop_index('ix_organisation_members_user_id', table_name='organisation_members')
    op.drop_index('ix_organisation_members_org_id', table_name='organisation_members')
    op.drop_table('organisation_members')
    op.drop_index('ix_organisations_parent_id', table_name='organisations')
    op.drop_index('ix_organisations_slug', table_name='organisations')
    op.drop_index('ix_organisations_name', table_name='organisations')
    op.drop_table('organisations')
