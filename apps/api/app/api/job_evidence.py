import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.job_analyses import get_job_requirements
from app.api.retrieval import search_document
from app.database import get_session
from app.schemas.job_evidence import (
    JobEvidenceRequest,
    JobEvidenceResponse,
)
from app.schemas.retrieval import SearchRequest
from app.models.document import Document
from app.schemas.requirement_assessment import (
    RequirementAssessmentResponse,
)
from app.services.requirement_assessment import (
    assess_requirement,
)






router = APIRouter(
    prefix="/api/jobs",
    tags=["job-evidence"],
)

SessionDependency = Annotated[
    AsyncSession,
    Depends(get_session),
]


@router.post(
    "/{job_id}/evidence",
    response_model=JobEvidenceResponse,
)
async def find_requirement_evidence(
    job_id: uuid.UUID,
    payload: JobEvidenceRequest,
    session: SessionDependency,
) -> JobEvidenceResponse:
    # 从数据库中的岗位解析结果读取要求，
    # 不让客户端随意填写一段文字冒充招聘条件。
    requirement_list = await get_job_requirements(
        job_id=job_id,
        session=session,
    )

    requirement = next(
        (
            item
            for item in requirement_list.requirements
            if item.id == payload.requirement_id
        ),
        None,
    )

    if requirement is None:
        raise HTTPException(
            status_code=404,
            detail="该岗位中不存在这个要求编号",
        )

    query = requirement.description.strip()

    # 现有检索接口接受 2～1000 字符，提前检查，
    # 避免内部构建请求对象时产生未处理的校验异常。
    if not 2 <= len(query) <= 1000:
        raise HTTPException(
            status_code=422,
            detail="要求描述需为 2～1000 字符，请检查岗位解析结果",
        )

    # 当前复用已测通的检索函数。
    # 它会检查文档是否存在、片段及向量是否准备完整。
    search = await search_document(
        payload=SearchRequest(
            document_id=payload.document_id,
            query=query,
            top_k=payload.top_k,
        ),
        session=session,
    )

    return JobEvidenceResponse(
        job_id=job_id,
        document_id=payload.document_id,
        requirement=requirement,
        hits=search.items,
    )


@router.post(
    "/{job_id}/assessment",
    response_model=RequirementAssessmentResponse,
)
async def assess_job_requirement(
    job_id: uuid.UUID,
    payload: JobEvidenceRequest,
    session: SessionDependency,
) -> RequirementAssessmentResponse:
    # 复用已验证的逻辑：读取岗位要求，再检索对应文档。
    evidence = await find_requirement_evidence(
        job_id=job_id,
        payload=payload,
        session=session,
    )

    document = await session.get(
        Document,
        payload.document_id,
    )

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="文档不存在",
        )

    try:
        judgment, sources = await assess_requirement(
            evidence=evidence,
            document_note=document.text_content[:800],
        )
    except RuntimeError as error:
        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from None

    return RequirementAssessmentResponse(
        job_id=job_id,
        document_id=payload.document_id,
        requirement=evidence.requirement,
        status=judgment.status,
        reason=judgment.reason,
        suggestion=judgment.suggestion,
        sources=sources,
    )
