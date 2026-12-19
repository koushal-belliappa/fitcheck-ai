"""Support bounded expiration queries."""

from alembic import op

revision = "0006_expiration_indexes"
down_revision = "0005_google_picture"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("sessions", "tryon_jobs"):
        op.create_index(f"ix_{table}_expires_at", table, ["expires_at"], if_not_exists=True)


def downgrade() -> None:
    for table in ("sessions", "tryon_jobs"):
        op.drop_index(f"ix_{table}_expires_at", table_name=table)
