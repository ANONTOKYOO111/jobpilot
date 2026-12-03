import uuid

from pydantic import BaseModel, Field, field_validator


class SearchRequest(BaseModel):
    document_id: uuid.UUID
    query: str = Field(min_length=2, max_length=1000)
    top_k: int = Field(default=3, ge=1, le=10)

    @field_validator("query", mode="before")
    @classmethod
    def strip_query(cls, value: object) -> object:
        # 先去掉首尾空格，再检查长度。
        return value.strip() if isinstance(value, str) else value


class SearchHit(BaseModel):
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    filename: str
    chunk_index: int
    page: int
    text: str
    similarity: float


class SearchResponse(BaseModel):
    query: str
    items: list[SearchHit]