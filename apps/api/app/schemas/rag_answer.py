import uuid

from pydantic import BaseModel, ConfigDict, Field


class ModelCitation(BaseModel):
    """模型只能选择提供给它的来源编号，并摘录原文。"""

    model_config = ConfigDict(extra="forbid", strict=True)

    source_index: int = Field(ge=1)
    quote: str = Field(min_length=1, max_length=1200)


class ModelAnswer(BaseModel):
    """DeepSeek 必须返回的 JSON 格式。"""

    model_config = ConfigDict(extra="forbid", strict=True)

    answer: str = Field(min_length=1, max_length=4000)
    insufficient_evidence: bool
    citations: list[ModelCitation] = Field(max_length=10)


class AnswerSource(BaseModel):
    """最终返回的来源信息，由后端从真实检索结果填充。"""

    source_index: int
    chunk_id: uuid.UUID
    filename: str
    page: int
    chunk_index: int
    quote: str


class AnswerResponse(BaseModel):
    query: str
    answer: str
    insufficient_evidence: bool
    sources: list[AnswerSource]