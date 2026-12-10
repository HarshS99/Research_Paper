"""Database session factory (async SQLAlchemy + aiosqlite)."""
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

engine = create_async_engine(settings.DATABASE_URL, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db():
    """Create all tables."""
    # import all models so Base knows them
    from app.models import user, transaction, model_version, drift_event, audit_log  # noqa
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
