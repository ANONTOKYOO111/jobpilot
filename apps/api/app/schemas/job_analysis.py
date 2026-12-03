import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class JobExtraction(BaseModel):
    """模型必须按此结构返回；缺少信息用 null 或空列表表示。"""

    model_config = ConfigDict(extra="forbid", strict=True)

    location: str | None = Field(description="原文中的工作地点，未提及填 null")
    salary: str | None = Field(description="保留币种、单位和范围，例如 180-220 元/天")
    education: str | None = Field(description="原文中的学历要求，未提及填 null")
    work_mode: Literal["现场", "远程", "混合"] | None
    work_days_per_week: int | None = Field(ge=1, le=7, description="每周到岗天数")
    internship_months: int | None = Field(
        ge=1, le=60, description="实习月数，范围取明确下限"
    )
    required_skills: list[str] = Field(max_length=50, description="明确必须具备的技术")
    bonus_skills: list[str] = Field(max_length=50, description="明确属于加分项的技术")
    core_requirements: list[str] = Field(
        max_length=50, description="保留至少、或、可选等限定词"
    )
    bonus_requirements: list[str] = Field(max_length=50, description="岗位加分条件")


class JobAnalysisRead(BaseModel):
    job_id: uuid.UUID
    model: str
    result: JobExtraction
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
