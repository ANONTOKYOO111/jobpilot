import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class GitHubRequirementReview(Base):
    __tablename__ = "github_requirement_reviews"

    # 每份报告的每条要求只保存一次；相同请求复用结果，不重复调用模型。
    report_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("match_reports.id", ondelete="CASCADE"), primary_key=True,
    )
    requirement_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    snapshot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("github_snapshots.id", ondelete="RESTRICT"),
    )
    result: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
