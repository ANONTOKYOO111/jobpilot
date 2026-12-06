import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class ReportGitHubSnapshot(Base):
    """每份报告可选一份固定的 GitHub 快照，不修改已有报告表。"""

    __tablename__ = "report_github_snapshots"

    report_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("match_reports.id", ondelete="CASCADE"), primary_key=True,
    )
    snapshot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("github_snapshots.id", ondelete="RESTRICT"),
    )
    attached_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(),
    )
