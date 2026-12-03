import uuid
from typing import Annotated

from app.models.document_chunk import DocumentChunk
from app.rag.chunker import split_document
from app.schemas.document import DocumentChunkRead, DocumentPage
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool
from app.config import get_settings
from app.models.chunk_embedding import ChunkEmbedding
from app.rag.embedding import embed_text
from app.schemas.document import EmbeddingBuildResponse



from app.database import get_session
from app.models.document import Document
from app.schemas.document import DocumentDetail, DocumentListResponse, DocumentSummary
from app.services.document_parser import (
    MAX_UPLOAD_BYTES,
    DocumentParseError,
    extract_document,
    validate_filename,
)

router = APIRouter(prefix="/api/documents", tags=["documents"])
SessionDependency = Annotated[AsyncSession, Depends(get_session)]


@router.post("", response_model=DocumentDetail, status_code=status.HTTP_201_CREATED)
async def upload_document(
    session: SessionDependency, file: Annotated[UploadFile, File()]
) -> Document:
    try:
        filename, file_type = validate_filename(file.filename)
        # 最多读取上限加 1 字节，用于判断超限，避免无上限地读取到内存。
        content = await file.read(MAX_UPLOAD_BYTES + 1)
        # PDF 解析是同步工作，放到工作线程，避免阻塞 FastAPI 的事件循环。
        extracted = await run_in_threadpool(extract_document, content, file_type)
    except DocumentParseError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None
    finally:
        await file.close()

    # 解析成功后才入库；第一版仅保存文本，不保留原始二进制文件。
    document = Document(
        filename=filename,
        file_type=file_type,
        file_size=len(content),
        page_count=len(extracted.pages),
        char_count=len(extracted.text_content),
        text_content=extracted.text_content,
        pages=[page.model_dump() for page in extracted.pages],
        warnings=extracted.warnings,
    )
    session.add(document)
    await session.commit()
    await session.refresh(document)
    return document


@router.get("", response_model=DocumentListResponse)
async def list_documents(
    session: SessionDependency,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
) -> DocumentListResponse:
    total = await session.scalar(select(func.count()).select_from(Document))
    result = await session.scalars(
        select(Document)
        .order_by(Document.created_at.desc(), Document.id.desc())
        .offset(offset)
        .limit(limit)
    )
    # 列表只返回摘要；用户选择文档后再读取完整文本，避免一次传输大量资料。
    return DocumentListResponse(
        items=[DocumentSummary.model_validate(item) for item in result.all()],
        total=total or 0,
        offset=offset,
        limit=limit,
    )


@router.get("/{document_id}", response_model=DocumentDetail)
async def get_document(document_id: uuid.UUID, session: SessionDependency) -> Document:
    document = await session.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return document




@router.post(
    "/{document_id}/chunks",
    response_model=list[DocumentChunkRead],
)
async def create_document_chunks(
    document_id: uuid.UUID,
    session: SessionDependency,
) -> list[DocumentChunk]:
    # 锁定当前文档，避免并发请求同时为它创建重复片段。
    document = await session.get(
        Document,
        document_id,
        with_for_update=True,
    )

    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")

    statement = (
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
    )

    existing = list((await session.scalars(statement)).all())

    # 已经切分过就返回现有结果，重复调用不会重复入库。
    if existing:
        return existing

    # 数据库中的 pages 是字典列表，先转换为 DocumentPage。
    pages = [
        DocumentPage.model_validate(page)
        for page in document.pages
    ]

    pieces = split_document(
        pages,
        chunk_size=800,
        overlap=100,
    )

    # 将内存中的切分结果转换为数据库模型。
    records = [
        DocumentChunk(
            document_id=document_id,
            chunk_index=piece.chunk_index,
            page=piece.page,
            start_index=piece.start_index,
            end_index=piece.end_index,
            text=piece.text,
        )
        for piece in pieces
    ]

    session.add_all(records)
    await session.commit()

    return records


@router.get(
    "/{document_id}/chunks",
    response_model=list[DocumentChunkRead],
)
async def get_document_chunks(
    document_id: uuid.UUID,
    session: SessionDependency,
) -> list[DocumentChunk]:
    if await session.get(Document, document_id) is None:
        raise HTTPException(status_code=404, detail="Document not found")

    statement = (
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
    )

    result = await session.scalars(statement)
    return list(result.all())


@router.post(
    "/{document_id}/embeddings",
    response_model=EmbeddingBuildResponse,
)
async def create_document_embeddings(
    document_id: uuid.UUID,
    session: SessionDependency,
) -> EmbeddingBuildResponse:
    # 锁定当前文档，避免两个请求同时为它重复生成向量。
    document = await session.get(
        Document,
        document_id,
        with_for_update=True,
    )

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="文档不存在",
        )

    result = await session.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
    )
    chunks = list(result.all())

    if not chunks:
        raise HTTPException(
            status_code=400,
            detail="请先调用 chunks 接口生成文档片段",
        )

    model = get_settings().embedding_model
    created = 0
    reused = 0

    try:
        for chunk in chunks:
            existing = await session.get(
                ChunkEmbedding,
                chunk.id,
            )

            if existing is not None:
                # 不同模型的向量不能直接混用。
                if existing.model != model:
                    raise HTTPException(
                        status_code=409,
                        detail="已有向量使用不同模型，需要单独重建",
                    )

                reused += 1
                continue

            # 第一版逐段调用，方便观察流程与排错。
            vector = await embed_text(chunk.text)

            session.add(
                ChunkEmbedding(
                    chunk_id=chunk.id,
                    model=model,
                    embedding=vector,
                )
            )
            created += 1

        # 全部成功后统一提交，避免保存一份不完整的结果。
        await session.commit()

    except RuntimeError as error:
        await session.rollback()
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from None

    return EmbeddingBuildResponse(
        document_id=document_id,
        total=len(chunks),
        created=created,
        reused=reused,
    )