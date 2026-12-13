"""Add DB-backed temporary try-on/product media columns and wider image URLs.

Revision ID: 0003_db_media_and_categories
Revises: 0002_phone_auth_and_password_reset
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_db_media_and_categories"
down_revision: str | None = "0002_phone_auth_and_password_reset"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("products") as batch_op:
        batch_op.alter_column(
            "image_url",
            existing_type=sa.String(length=512),
            type_=sa.String(length=1024),
            existing_nullable=True,
        )
        batch_op.add_column(sa.Column("garment_data_b64", sa.Text(), nullable=True))

    with op.batch_alter_table("tryon_jobs") as batch_op:
        batch_op.add_column(sa.Column("garment_image_url", sa.String(length=1024), nullable=True))
        batch_op.add_column(sa.Column("original_data_b64", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("result_data_b64", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("tryon_jobs") as batch_op:
        batch_op.drop_column("result_data_b64")
        batch_op.drop_column("original_data_b64")
        batch_op.drop_column("garment_image_url")

    with op.batch_alter_table("products") as batch_op:
        batch_op.drop_column("garment_data_b64")
        batch_op.alter_column(
            "image_url",
            existing_type=sa.String(length=1024),
            type_=sa.String(length=512),
            existing_nullable=True,
        )
