import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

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
