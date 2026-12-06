import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Index, Integer, String, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class GitHubSnapshot(Base):
    """每条记录保存一份 GitHub 资料快照，后续读取不重新访问 GitHub。"""

    __tablename__ = "github_snapshots"
    __table_args__ = (
        Index("ix_github_snapshots_repository", "owner", "repo"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # 统一小写用于筛选；展示名称保留 GitHub 返回的 full_name。
    owner: Mapped[str] = mapped_column(String(39))
    repo: Mapped[str] = mapped_column(String(100))
    full_name: Mapped[str] = mapped_column(String(140))
    commit_limit: Mapped[int] = mapped_column(Integer)
    commit_count: Mapped[int] = mapped_column(Integer)
    readme_blob_sha: Mapped[str] = mapped_column(String(64))
    readme_truncated: Mapped[bool] = mapped_column(Boolean)

    # 内容摘要由后端计算，唯一约束负责处理并发保存相同内容的情况。
    content_hash: Mapped[str] = mapped_column(String(64), unique=True)
    evidence: Mapped[dict] = mapped_column(JSONB)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
