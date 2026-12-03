import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException


from app.schemas.job_analysis import JobExtraction
from app.schemas.job_requirement import JobRequirementsResponse
from app.services.job_requirements import build_requirements
from app.api.jobs import SessionDependency
from app.models.job import Job
from app.models.job_analysis import JobAnalysis
from app.schemas.job_analysis import JobAnalysisRead
from app.services.job_parser import DeepSeekJobParser, JobParserError, get_job_parser

router = APIRouter(prefix="/api/jobs", tags=["job-analysis"])
ParserDependency = Annotated[DeepSeekJobParser, Depends(get_job_parser)]


@router.get("/{job_id}/analysis", response_model=JobAnalysisRead | None)
async def get_analysis(
    job_id: uuid.UUID, session: SessionDependency
) -> JobAnalysis | None:
    if await session.get(Job, job_id) is None:
        raise HTTPException(status_code=404, detail="Job not found")
    # 尚未解析是正常状态，返回 null，前端展示“解析岗位”按钮。
    return await session.get(JobAnalysis, job_id)


@router.post("/{job_id}/analysis", response_model=JobAnalysisRead)
async def create_analysis(
    job_id: uuid.UUID, session: SessionDependency, parser: ParserDependency
) -> JobAnalysis:
    # 锁住当前岗位；并发点击会依次处理，后来的请求直接复用已保存结果。
    # MVP 暂时在请求内等待模型，未来可改为后台队列任务。
    job = await session.get(Job, job_id, with_for_update=True)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    existing = await session.get(JobAnalysis, job_id)
    if existing is not None:
        return existing

    try:
        result = await parser.parse(job.title, job.description)
    except JobParserError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None

    analysis = JobAnalysis(
        job_id=job_id,
        model=parser.settings.deepseek_model,
        result=result.model_dump(mode="json"),
    )
    session.add(analysis)
    await session.commit()
    await session.refresh(analysis)
    return analysis



@router.get(
    "/{job_id}/requirements",
    response_model=JobRequirementsResponse,
)
async def get_job_requirements(
    job_id: uuid.UUID,
    session: SessionDependency,
) -> JobRequirementsResponse:
    job = await session.get(Job, job_id)

    if job is None:
        raise HTTPException(
            status_code=404,
            detail="岗位不存在",
        )

    analysis = await session.get(JobAnalysis, job_id)

    if analysis is None:
        raise HTTPException(
            status_code=409,
            detail="请先在岗位详情页完成 AI 岗位解析",
        )

    # 数据库存的是 JSON，先恢复成经过校验的 Pydantic 对象。
    extraction = JobExtraction.model_validate(
        analysis.result
    )

    return JobRequirementsResponse(
        job_id=job.id,
        title=job.title,
        requirements=build_requirements(extraction),
    )