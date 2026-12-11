"""Initial FitCheck AI relational schema (SQLite & PostgreSQL compatible).

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=256), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "sessions",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("csrf_token", sa.String(length=128), nullable=False),
        sa.Column("is_guest", sa.Boolean(), nullable=False),
        sa.Column("last_auth_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "profiles",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "owner_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("unit", sa.String(length=8), nullable=False),
        sa.Column("default_preference", sa.String(length=16), nullable=False),
        sa.Column("measurements_json", sa.Text(), nullable=False),
        sa.Column("brand_sizes_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_profiles_owner_user_id", "profiles", ["owner_user_id"])

    op.create_table(
        "products",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("owner_session_id", sa.String(length=64), nullable=True),
        sa.Column(
            "owner_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("canonical_key", sa.String(length=256), nullable=True),
        sa.Column("url", sa.String(length=2048), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("brand", sa.String(length=100), nullable=False),
        sa.Column("variant", sa.String(length=120), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("image_url", sa.String(length=512), nullable=True),
        sa.Column("chart_status", sa.String(length=32), nullable=False),
        sa.Column("source_kind", sa.String(length=32), nullable=False),
        sa.Column("tryon_supported", sa.Boolean(), nullable=False),
        sa.Column("is_sample", sa.Boolean(), nullable=False),
        sa.Column("chart_version", sa.Integer(), nullable=False),
        sa.Column("chart_json", sa.Text(), nullable=True),
        sa.Column("stock_json", sa.Text(), nullable=True),
        sa.Column("provenance_json", sa.Text(), nullable=True),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cached_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_products_owner_session_id", "products", ["owner_session_id"])
    op.create_index("ix_products_owner_user_id", "products", ["owner_user_id"])
    op.create_index("ix_products_canonical_key", "products", ["canonical_key"])

    op.create_table(
        "recommendations",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("owner_session_id", sa.String(length=64), nullable=True),
        sa.Column(
            "owner_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "product_id",
            sa.String(length=64),
            sa.ForeignKey("products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("profile_id", sa.String(length=64), nullable=True),
        sa.Column("chart_version", sa.Integer(), nullable=False),
        sa.Column("chart_snapshot_json", sa.Text(), nullable=True),
        sa.Column("payload_json", sa.Text(), nullable=False),
        sa.Column("feedback_outcome", sa.String(length=32), nullable=True),
        sa.Column("feedback_area", sa.String(length=32), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_recommendations_owner_session_id", "recommendations", ["owner_session_id"])
    op.create_index("ix_recommendations_owner_user_id", "recommendations", ["owner_user_id"])

    op.create_table(
        "wishlist_items",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "owner_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.String(length=64),
            sa.ForeignKey("products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_wishlist_items_owner_user_id", "wishlist_items", ["owner_user_id"])

    op.create_table(
        "share_links",
        sa.Column("token", sa.String(length=64), primary_key=True),
        sa.Column(
            "owner_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recommendation_id",
            sa.String(length=64),
            sa.ForeignKey("recommendations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("summary_json", sa.Text(), nullable=False),
        sa.Column("revoked", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_share_links_owner_user_id", "share_links", ["owner_user_id"])

    op.create_table(
        "tryon_jobs",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("owner_session_id", sa.String(length=64), nullable=True),
        sa.Column(
            "owner_user_id",
            sa.String(length=64),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("recommendation_id", sa.String(length=64), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("provider_name", sa.String(length=64), nullable=False),
        sa.Column("provider_job_id", sa.String(length=128), nullable=True),
        sa.Column("state", sa.String(length=24), nullable=False),
        sa.Column("stage", sa.String(length=120), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False),
        sa.Column("fixture_id", sa.String(length=64), nullable=True),
        sa.Column("photo_path", sa.String(length=512), nullable=True),
        sa.Column("result_path", sa.String(length=512), nullable=True),
        sa.Column("original_url", sa.String(length=512), nullable=True),
        sa.Column("result_url", sa.String(length=512), nullable=True),
        sa.Column("error_json", sa.Text(), nullable=True),
        sa.Column("poll_count", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "owner_session_id", "idempotency_key", name="uq_tryon_owner_idempotency"
        ),
    )
    op.create_index("ix_tryon_jobs_owner_session_id", "tryon_jobs", ["owner_session_id"])
    op.create_index("ix_tryon_jobs_owner_user_id", "tryon_jobs", ["owner_user_id"])
    op.create_index("ix_tryon_jobs_idempotency_key", "tryon_jobs", ["idempotency_key"])
    op.create_index("ix_tryon_jobs_provider_job_id", "tryon_jobs", ["provider_job_id"])
    op.create_index("ix_tryon_jobs_state", "tryon_jobs", ["state"])

    op.create_table(
        "telemetry_counters",
        sa.Column("metric_key", sa.String(length=96), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("telemetry_counters")
    op.drop_index("ix_tryon_jobs_state", table_name="tryon_jobs")
    op.drop_index("ix_tryon_jobs_provider_job_id", table_name="tryon_jobs")
    op.drop_index("ix_tryon_jobs_idempotency_key", table_name="tryon_jobs")
    op.drop_index("ix_tryon_jobs_owner_user_id", table_name="tryon_jobs")
    op.drop_index("ix_tryon_jobs_owner_session_id", table_name="tryon_jobs")
    op.drop_table("tryon_jobs")
    op.drop_index("ix_share_links_owner_user_id", table_name="share_links")
    op.drop_table("share_links")
    op.drop_index("ix_wishlist_items_owner_user_id", table_name="wishlist_items")
    op.drop_table("wishlist_items")
    op.drop_index("ix_recommendations_owner_user_id", table_name="recommendations")
    op.drop_index("ix_recommendations_owner_session_id", table_name="recommendations")
    op.drop_table("recommendations")
    op.drop_index("ix_products_canonical_key", table_name="products")
    op.drop_index("ix_products_owner_user_id", table_name="products")
    op.drop_index("ix_products_owner_session_id", table_name="products")
    op.drop_table("products")
    op.drop_index("ix_profiles_owner_user_id", table_name="profiles")
    op.drop_table("profiles")
    op.drop_table("sessions")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
