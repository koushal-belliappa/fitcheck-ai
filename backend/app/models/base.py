from datetime import UTC, datetime

from sqlalchemy import DateTime, Engine, create_engine, event, inspect, text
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
        engine = create_engine(
            database_url,
            connect_args={"check_same_thread": False, "timeout": 30},
            future=True,
        )

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _record) -> None:
            connection.execute("PRAGMA foreign_keys=ON")

        return engine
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


def initialize_schema(engine: Engine) -> None:
    """Use Alembic for managed databases and metadata for disposable databases."""
    inspector = inspect(engine)
    if inspector.has_table("alembic_version"):
        with engine.connect() as connection:
            version = connection.scalar(text("SELECT version_num FROM alembic_version"))
        if version != "0006_expiration_indexes":
            raise RuntimeError("Database needs migration. Run alembic upgrade head first.")
        return

    # Standalone test, local or ephemeral installations may have no migration history.
    for name in set(inspector.get_table_names()) & set(Base.metadata.tables):
        existing = {column["name"] for column in inspector.get_columns(name)}
        if set(Base.metadata.tables[name].columns.keys()) - existing:
            raise RuntimeError(
                f"Legacy schema in {name}. Back up and baseline it with Alembic before upgrading."
            )
    Base.metadata.create_all(bind=engine)


def build_session_factory(engine: Engine) -> sessionmaker:
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
