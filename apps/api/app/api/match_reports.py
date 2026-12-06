import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.retrieval import search_document
from app.schemas.job_evidence import JobEvidenceResponse
from app.schemas.job_requirement import JobRequirementRead
from app.schemas.requirement_assessment import (
    RequirementAssessmentResponse,
)
from app.schemas.retrieval import SearchRequest
from app.services.requirement_assessment import assess_requirement




from app.api.job_analyses import get_job_requirements
from app.config import get_settings
from app.database import get_session
from app.models.chunk_embedding import ChunkEmbedding
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.match_report import MatchReport
from app.schemas.match_report import (
    MatchReportCreate,
    MatchReportRead,
    MatchReportSummary,
    MatchReportListResponse,
)


router = APIRouter(
    prefix="/api/match-reports",
    tags=["match-reports"],
)

SessionDependency = Annotated[
    AsyncSession,
    Depends(get_session),
]

@router.get("", response_model=MatchReportListResponse)
async def list_match_reports(
    session: SessionDependency,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
    job_id: uuid.UUID | None = None,
) -> MatchReportListResponse:
    # 总数与分页数据使用相同筛选条件。
    count_statement = (
        select(func.count())
        .select_from(MatchReport)
    )

    # 只读取列表需要的字段。
    # 在数据库中计算数组长度，避免传输完整要求和分析结果。
    statement = select(
        MatchReport.id,
        MatchReport.job_id,
        MatchReport.document_id,
        MatchReport.job_title,
        MatchReport.document_name,
        MatchReport.status,
        func.jsonb_array_length(
            MatchReport.requirements
        ).label("total_requirements"),
        func.jsonb_array_length(
            MatchReport.results
        ).label("completed_requirements"),
        MatchReport.created_at,
    )

    # 不传 job_id 时查看全部报告；传入时只查看该岗位的报告。
    if job_id is not None:
        condition = MatchReport.job_id == job_id
        count_statement = count_statement.where(condition)
        statement = statement.where(condition)

    total = await session.scalar(count_statement)

    # 时间相同时用 ID 再排序，让分页顺序保持稳定。
    statement = (
        statement
        .order_by(
            MatchReport.created_at.desc(),
            MatchReport.id.desc(),
        )
        .offset(offset)
        .limit(limit)
    )

    result = await session.execute(statement)

    return MatchReportListResponse(
        items=[
            MatchReportSummary.model_validate(row)
            for row in result.mappings().all()
        ],
        total=total or 0,
        offset=offset,
        limit=limit,
    )






@router.post(
    "",
    response_model=MatchReportRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_match_report(
    payload: MatchReportCreate,
    session: SessionDependency,
) -> MatchReport:
    # 复用已有逻辑：检查岗位存在且已经完成 AI 解析。
    requirement_list = await get_job_requirements(
        job_id=payload.job_id,
        session=session,
    )

    if not requirement_list.requirements:
        raise HTTPException(
            status_code=409,
            detail="岗位没有可分析的要求，请先检查 JD 解析结果",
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

    # 先确认片段和当前模型的向量齐全。
    chunk_count = await session.scalar(
        select(func.count())
        .select_from(DocumentChunk)
        .where(
            DocumentChunk.document_id == document.id
        )
    )

    embedding_count = await session.scalar(
        select(func.count())
        .select_from(ChunkEmbedding)
        .join(
            DocumentChunk,
            DocumentChunk.id == ChunkEmbedding.chunk_id,
        )
        .where(
            DocumentChunk.document_id == document.id,
            ChunkEmbedding.model
            == get_settings().embedding_model,
        )
    )

    if not chunk_count or embedding_count != chunk_count:
        raise HTTPException(
            status_code=409,
            detail="请先到资料库完成这份资料的准备",
        )

    report = MatchReport(
        job_id=payload.job_id,
        document_id=document.id,
        job_title=requirement_list.title,
        document_name=document.filename,
        requirements=[
            item.model_dump(mode="json")
            for item in requirement_list.requirements
        ],
        results=[],
        status="pending",
    )

    session.add(report)
    await session.commit()
    await session.refresh(report)

    return report


@router.get(
    "/{report_id}",
    response_model=MatchReportRead,
)
async def get_match_report(
    report_id: uuid.UUID,
    session: SessionDependency,
) -> MatchReport:
    report = await session.get(
        MatchReport,
        report_id,
    )

    if report is None:
        raise HTTPException(
            status_code=404,
            detail="报告不存在",
        )

    return report


@router.post(
    "/{report_id}/requirements/{requirement_id}/assessment",
    response_model=MatchReportRead,
)
async def assess_report_requirement(
    report_id: uuid.UUID,
    requirement_id: str,
    session: SessionDependency,
) -> MatchReport:
    # 锁定报告，避免并发请求重复分析，或互相覆盖已保存结果。
    report = await session.get(
        MatchReport,
        report_id,
        with_for_update=True,
    )

    if report is None:
        raise HTTPException(
            status_code=404,
            detail="报告不存在",
        )

    # 必须使用报告创建时保存的要求快照，
    # 不能重新读取可能已经变化的岗位解析结果。
    requirements = [
        JobRequirementRead.model_validate(item)
        for item in report.requirements
    ]

    requirement = next(
        (
            item
            for item in requirements
            if item.id == requirement_id
        ),
        None,
    )

    if requirement is None:
        raise HTTPException(
            status_code=404,
            detail="报告中不存在这个要求编号",
        )

    # 已经分析过就复用，不重复调用百炼和 DeepSeek。
    if any(
        item["requirement"]["id"] == requirement_id
        for item in report.results
    ):
        return report

    query = requirement.description.strip()

    if not 2 <= len(query) <= 1000:
        raise HTTPException(
            status_code=422,
            detail="要求描述需为 2～1000 字符",
        )

    document = await session.get(
        Document,
        report.document_id,
    )

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="报告关联的文档不存在",
        )

    # 按快照中的要求检索原文。
    # 检索函数会检查文档片段和向量是否准备完整。
    search = await search_document(
        payload=SearchRequest(
            document_id=report.document_id,
            query=query,
            top_k=3,
        ),
        session=session,
    )

    evidence = JobEvidenceResponse(
        job_id=report.job_id,
        document_id=report.document_id,
        requirement=requirement,
        hits=search.items,
    )

    try:
        judgment, sources = await assess_requirement(
            evidence=evidence,
            document_note=document.text_content[:800],
        )
    except RuntimeError as error:
        # 模型或引用校验失败时不保存该条结果，
        # 之前已经完成的记录仍然保留。
        await session.rollback()

        raise HTTPException(
            status_code=502,
            detail=str(error),
        ) from None

    assessment = RequirementAssessmentResponse(
        job_id=report.job_id,
        document_id=report.document_id,
        requirement=requirement,
        status=judgment.status,
        reason=judgment.reason,
        suggestion=judgment.suggestion,
        sources=sources,
    )

    # JSONB 字段使用“重新赋值”，让 SQLAlchemy 检测到变化。
    # 直接 report.results.append(...) 默认不一定会触发更新。
    updated_results = [
        *report.results,
        assessment.model_dump(mode="json"),
    ]

    # 按要求清单顺序保存，避免用户点击顺序影响报告展示。
    order = {
        item.id: index
        for index, item in enumerate(requirements)
    }

    updated_results.sort(
        key=lambda item: order[item["requirement"]["id"]]
    )

    report.results = updated_results

    completed_ids = {
        item["requirement"]["id"]
        for item in updated_results
    }

    # “证据不足”也是一个已完成的判断。
    # 请求失败则没有结果，不算完成。
    report.status = (
        "completed"
        if all(item.id in completed_ids for item in requirements)
        else "in_progress"
    )

    await session.commit()
    await session.refresh(report)

    return report