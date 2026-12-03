import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

DocumentType = Literal["pdf", "txt", "md"]


class DocumentPage(BaseModel):
    # PDF 使用真实页码；TXT 和 Markdown 作为第 1 页，方便后续统一检索。
    page: int
    text: str


class ExtractedDocument(BaseModel):
    text_content: str
    pages: list[DocumentPage]
    warnings: list[str]


class DocumentSummary(BaseModel):
    id: uuid.UUID
    filename: str
    file_type: DocumentType
    file_size: int
    page_count: int
    char_count: int
    warnings: list[str]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentDetail(DocumentSummary):
    text_content: str
    pages: list[DocumentPage]


class DocumentListResponse(BaseModel):
    items: list[DocumentSummary]
    total: int
    offset: int
    limit: int


class DocumentChunkRead(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    chunk_index: int
    page: int
    start_index: int
    end_index: int
    text: str

    # 允许直接从 SQLAlchemy 对象读取字段。
    model_config = ConfigDict(from_attributes=True)


class EmbeddingBuildResponse(BaseModel):
    document_id: uuid.UUID
    total: int
    created: int
    reused: int