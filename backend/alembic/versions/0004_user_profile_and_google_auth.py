"""Add username, date_of_birth, and auth_provider to users table."""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0004_user_profile_and_google_auth"
down_revision = "0003_db_media_and_categories"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("username", sa.String(length=40), nullable=True))
        batch_op.add_column(sa.Column("date_of_birth", sa.String(length=10), nullable=True))
        batch_op.add_column(
            sa.Column(
                "auth_provider",
                sa.String(length=24),
                nullable=False,
                server_default="password",
            )
        )
        batch_op.create_index("ix_users_username", ["username"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_index("ix_users_username")
        batch_op.drop_column("auth_provider")
        batch_op.drop_column("date_of_birth")
        batch_op.drop_column("username")
