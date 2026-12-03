import uuid

from pgvector.sqlalchemy import Vector
from sqlalchemy import ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class ChunkEmbedding(Base):
    __tablename__ = "chunk_embeddings"

    # 一个片段对应一条向量记录。
    # 同时作为主键和外键，防止重复保存。
    chunk_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("document_chunks.id", ondelete="CASCADE"),
        primary_key=True,
    )

    # 记录模型名称，避免以后误把不同模型的向量混用。
    model: Mapped[str] = mapped_column(String(100))

    # 必须与 embed_text 返回的向量维度一致。
    embedding: Mapped[list[float]] = mapped_column(Vector(1024))