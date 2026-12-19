from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class UserRow(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str | None] = mapped_column(String(254), unique=True, index=True, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), unique=True, index=True, nullable=True)
    username: Mapped[str | None] = mapped_column(String(40), unique=True, index=True, nullable=True)
    date_of_birth: Mapped[str | None] = mapped_column(String(10), nullable=True)
    auth_provider: Mapped[str] = mapped_column(String(24), default="password", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    picture_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)


class SessionRow(Base, TimestampMixin):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    csrf_token: Mapped[str] = mapped_column(String(128), nullable=False)
    is_guest: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_auth_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )


class PasswordResetTokenRow(Base, TimestampMixin):
    __tablename__ = "password_reset_tokens"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    delivery_channel: Mapped[str] = mapped_column(String(16), nullable=False)
    destination_masked: Mapped[str] = mapped_column(String(120), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    reset_token_hash: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )


class ProfileRow(Base, TimestampMixin):
    __tablename__ = "profiles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    unit: Mapped[str] = mapped_column(String(8), default="cm", nullable=False)
    default_preference: Mapped[str] = mapped_column(String(16), default="regular", nullable=False)
    measurements_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    brand_sizes_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)


class ProductRow(Base, TimestampMixin):
    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_session_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    owner_user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )
    canonical_key: Mapped[str | None] = mapped_column(String(256), index=True, nullable=True)
    url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    brand: Mapped[str] = mapped_column(String(100), nullable=False)
    variant: Mapped[str] = mapped_column(String(120), default="Standard", nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="tshirt", nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    garment_data_b64: Mapped[str | None] = mapped_column(Text, nullable=True)
    chart_status: Mapped[str] = mapped_column(String(32), default="needs_chart", nullable=False)
    source_kind: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)
    tryon_supported: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    chart_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    chart_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    stock_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    provenance_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    observed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cached_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RecommendationRow(Base, TimestampMixin):
    __tablename__ = "recommendations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_session_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    owner_user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    profile_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    chart_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    chart_snapshot_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    feedback_outcome: Mapped[str | None] = mapped_column(String(32), nullable=True)
    feedback_area: Mapped[str | None] = mapped_column(String(32), nullable=True)


class WishlistItemRow(Base, TimestampMixin):
    __tablename__ = "wishlist_items"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )


class ShareLinkRow(Base, TimestampMixin):
    __tablename__ = "share_links"

    token: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    recommendation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("recommendations.id", ondelete="CASCADE"), nullable=False
    )
    summary_json: Mapped[str] = mapped_column(Text, nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class TryOnJobRow(Base, TimestampMixin):
    __tablename__ = "tryon_jobs"
    __table_args__ = (
        UniqueConstraint("owner_session_id", "idempotency_key", name="uq_tryon_owner_idempotency"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_session_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    owner_user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )
    idempotency_key: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    recommendation_id: Mapped[str] = mapped_column(String(64), nullable=False)
    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    provider_name: Mapped[str] = mapped_column(String(64), default="mock", nullable=False)
    provider_job_id: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    state: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    stage: Mapped[str] = mapped_column(String(120), nullable=False)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fixture_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    garment_image_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    photo_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    result_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    original_data_b64: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_data_b64: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    result_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    error_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    poll_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )


class TelemetryCounterRow(Base):
    """Aggregate-only anonymized counters (never stores user IDs, photos, or measurements)."""

    __tablename__ = "telemetry_counters"

    metric_key: Mapped[str] = mapped_column(String(96), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
