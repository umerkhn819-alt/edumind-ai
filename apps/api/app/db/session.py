from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

# Engine configuration with connection pooling and pre-ping
# Note: Intended for cloud-hosted PostgreSQL with pgvector (Neon/Aiven - Non-Supabase)
engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    pool_timeout=settings.DB_POOL_TIMEOUT,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    """Dependency that yields a managed SQLAlchemy session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_connection(timeout_seconds: float = 2.0) -> tuple[bool, str]:
    """
    Verify live connectivity to PostgreSQL with a bounded execution timeout.

    Reports database availability honestly without raising unhandled exceptions
    when the database is unprovisioned, offline, or experiencing network latency.
    """
    try:
        with engine.connect() as connection:
            connection.execution_options(timeout=timeout_seconds)
            connection.execute(text("SELECT 1"))
        return True, "Database connection operational."
    except OperationalError as exc:
        return (
            False,
            f"Database unreachable: PostgreSQL is offline or credentials are not yet provisioned ({exc.__class__.__name__}).",
        )
    except SQLAlchemyError as exc:
        return (
            False,
            f"Database query error: {exc.__class__.__name__}.",
        )
    except Exception as exc:  # noqa: BLE001 - Safely report degraded state on any unexpected socket/driver failure
        return (
            False,
            f"Database connection error: {exc.__class__.__name__} - {exc!s}",
        )
