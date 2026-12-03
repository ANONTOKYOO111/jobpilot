from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_session
from app.models.chunk_embedding import ChunkEmbedding
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.rag.embedding import embed_text
from app.schemas.rag_answer import AnswerResponse
from app.services.rag_answer import generate_answer




from app.schemas.retrieval import (
    SearchHit,
    SearchRequest,
    SearchResponse,
)


router = APIRouter(
    prefix="/api/retrieval",
    tags=["retrieval"],
)

SessionDependency = Annotated[
    AsyncSession,
    Depends(get_session),
]


@router.post("/search", response_model=SearchResponse)
async def search_document(
    payload: SearchRequest,
    session: SessionDependency,
) -> SearchResponse:
    document = await session.get(
        Document,
        payload.document_id,
    )

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="文档不存在",
        )

    model = get_settings().embedding_model

    # 先检查片段及向量是否准备好，避免无效请求消耗模型额度。
    chunk_count = await session.scalar(
        select(func.count())
        .select_from(DocumentChunk)
        .where(
            DocumentChunk.document_id == payload.document_id
        )
    )

    if not chunk_count:
        raise HTTPException(
            status_code=400,
            detail="请先生成文档片段",
        )

    embedding_count = await session.scalar(
        select(func.count())
        .select_from(ChunkEmbedding)
        .join(
            DocumentChunk,
            DocumentChunk.id == ChunkEmbedding.chunk_id,
        )
        .where(
            DocumentChunk.document_id == payload.document_id,
            ChunkEmbedding.model == model,
        )
    )

    if embedding_count != chunk_count:
        raise HTTPException(
            status_code=409,
            detail="请先为全部片段生成当前模型的向量",
        )

    try:
        # 问题与文档必须使用相同的模型和向量维度。
        query_vector = await embed_text(payload.query)
    except RuntimeError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from None

    # 余弦距离越小，说明两个向量在方向上越接近。
    distance = ChunkEmbedding.embedding.cosine_distance(
        query_vector
    ).label("distance")

    statement = (
        select(DocumentChunk, distance)
        .join(
            ChunkEmbedding,
            ChunkEmbedding.chunk_id == DocumentChunk.id,
        )
        .where(
            DocumentChunk.document_id == payload.document_id,
            ChunkEmbedding.model == model,
        )
        .order_by(
            distance.asc(),
            DocumentChunk.chunk_index.asc(),
        )
        .limit(payload.top_k)
    )

    rows = (await session.execute(statement)).all()

    return SearchResponse(
        query=payload.query,
        items=[
            SearchHit(
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                filename=document.filename,
                chunk_index=chunk.chunk_index,
                page=chunk.page,
                text=chunk.text,
                # 转成相似度，数值越大越相关；它不是匹配概率。
                similarity=1.0 - float(chunk_distance),
            )
            for chunk, chunk_distance in rows
        ],
    )



@router.post("/answer", response_model=AnswerResponse)
async def answer_document(
    payload: SearchRequest,
    session: SessionDependency,
) -> AnswerResponse:
    # 第一版直接复用同文件中已经验证过的检索函数。
    search = await search_document(payload, session)

    document = await session.get(
        Document,
        payload.document_id,
    )

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="文档不存在",
        )

    # 文档开头通常包含用途说明。
    # 一并提供，避免检索片段遗漏“合成测试资料”等声明。
    document_note = document.text_content[:800]

    try:
        return await generate_answer(
            search=search,
            document_note=document_note,
        )
    except RuntimeError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from None