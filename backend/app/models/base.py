from datetime import UTC, datetime

from sqlalchemy import DateTime, Engine, create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )


def build_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine tuned for local SQLite or cloud PostgreSQL."""
    if database_url.startswith("sqlite"):
        return create_engine(
            database_url,
            connect_args={"check_same_thread": False, "timeout": 30},
            future=True,
        )
    connect_args: dict[str, str] = {}
    lower_url = database_url.lower()
    if (
        lower_url.startswith("postgresql")
        and "sslmode=" not in lower_url
        and "localhost" not in lower_url
        and "127.0.0.1" not in lower_url
    ):
        connect_args["sslmode"] = "require"
    return create_engine(
        database_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_recycle=300,
        future=True,
    )


def ensure_schema_compatibility(engine: Engine) -> None:
    """Apply idempotent additive columns if running against an older local DB."""
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    if "tryon_jobs" in table_names:
        tryon_cols = {col["name"] for col in inspector.get_columns("tryon_jobs")}
        statements: list[str] = []
        if "garment_image_url" not in tryon_cols:
            statements.append("ALTER TABLE tryon_jobs ADD COLUMN garment_image_url VARCHAR(1024)")
        if "original_data_b64" not in tryon_cols:
            statements.append("ALTER TABLE tryon_jobs ADD COLUMN original_data_b64 TEXT")
        if "result_data_b64" not in tryon_cols:
            statements.append("ALTER TABLE tryon_jobs ADD COLUMN result_data_b64 TEXT")
        if statements:
            with engine.begin() as conn:
                for stmt in statements:
                    conn.execute(text(stmt))

    if "products" in table_names:
        product_cols = {col["name"] for col in inspector.get_columns("products")}
        if "garment_data_b64" not in product_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE products ADD COLUMN garment_data_b64 TEXT"))

    if "users" in table_names:
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        with engine.begin() as conn:
            if "username" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN username VARCHAR(40)"))
            if "date_of_birth" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN date_of_birth VARCHAR(10)"))
            if "auth_provider" not in user_cols:
                conn.execute(
                    text(
                        "ALTER TABLE users ADD COLUMN auth_provider VARCHAR(24) "
                        "NOT NULL DEFAULT 'password'"
                    )
                )
            conn.execute(
                text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)")
            )


def build_session_factory(engine: Engine) -> sessionmaker:
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
