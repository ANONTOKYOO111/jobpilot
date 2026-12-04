import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class MatchReport(Base):
    __tablename__ = "match_reports"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        primary_key=True,
        default=uuid.uuid4,
    )

    job_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("jobs.id", ondelete="CASCADE"),
    )

    document_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("documents.id", ondelete="CASCADE"),
    )

    # 保存创建报告时的名称，查询时方便识别。
    job_title: Mapped[str] = mapped_column(String(200))
    document_name: Mapped[str] = mapped_column(String(255))

    # 保存当时的要求清单，避免以后重新解析 JD 导致旧报告要求变化。
    requirements: Mapped[list[dict]] = mapped_column(JSONB)

    # 创建时为空，下一阶段逐条保存判断结果。
    results: Mapped[list[dict]] = mapped_column(
        JSONB,
        default=list,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        default="pending",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )