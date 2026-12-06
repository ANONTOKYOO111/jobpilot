from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(get_settings().database_url, pool_pre_ping=True)
async_session_factory = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with async_session_factory() as session:
        yield session


async def create_db_and_tables() -> None:
    # Import models before create_all so their metadata is registered.
    from app.models.document import Document  # noqa: F401
    from app.models.job import Job  # noqa: F401
    from app.models.job_analysis import JobAnalysis  # noqa: F401
    from app.models.document_chunk import DocumentChunk  # noqa: F401
    from app.models.chunk_embedding import ChunkEmbedding  # noqa: F401
    from app.models.match_report import MatchReport  # noqa: F401
    from app.models.github_snapshot import GitHubSnapshot  # noqa: F401
    from app.models.report_github_snapshot import ReportGitHubSnapshot  # noqa: F401
    from app.models.github_review import GitHubRequirementReview  # noqa: F401


    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
