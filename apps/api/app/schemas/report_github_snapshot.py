import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.github_snapshot import GitHubSnapshotSummary


class ReportGitHubSnapshotSet(BaseModel):
    model_config = ConfigDict(extra="forbid")
    snapshot_id: uuid.UUID


class ReportGitHubSnapshotRead(BaseModel):
    report_id: uuid.UUID
    snapshot: GitHubSnapshotSummary | None
    attached_at: datetime | None
    # 明确当前阶段只保存资料关联，避免用户误认为已有判断使用了 GitHub 证据。
    usage: Literal["reference_only"] = "reference_only"
    notice: str = (
        "此关联只固定报告的 GitHub 项目参考资料，尚未参与模型判断；"
        "当前匹配结果仍仅依据上传文档。开始分析后不可更换或取消关联。"
    )
