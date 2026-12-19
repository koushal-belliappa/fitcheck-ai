"""Store the optional Google profile picture URL."""

import sqlalchemy as sa
from alembic import op

revision = "0005_google_picture"
down_revision = "0004_user_profile_and_google_auth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = sa.inspect(op.get_bind()).get_columns("users")
    if not any(column["name"] == "picture_url" for column in columns):
        op.add_column("users", sa.Column("picture_url", sa.String(1024), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("picture_url")
