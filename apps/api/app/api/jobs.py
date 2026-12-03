import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from app.database import get_session
from app.models.job import Job
from app.schemas.job import JobCreate, JobListResponse, JobRead


router = APIRouter(prefix="/api/jobs", tags=["jobs"])
SessionDependency = Annotated[AsyncSession, Depends(get_session)]


@router.post("", response_model=JobRead, status_code=status.HTTP_201_CREATED)
async def create_job(payload: JobCreate, session: SessionDependency) -> Job:
    job = Job(**payload.model_dump(mode="json"))
    session.add(job)
    await session.commit()
    await session.refresh(job)
    return job


@router.get("", response_model=JobListResponse)
async def list_jobs(
    session: SessionDependency,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
) -> JobListResponse:
    # 查询岗位总数
    total = await session.scalar(
        select(func.count()).select_from(Job)
    )

    # 按创建时间倒序，读取指定范围的岗位
    statement = (
        select(Job)
        .order_by(Job.created_at.desc(), Job.id.desc())
        .offset(offset)
        .limit(limit)
    )

    result = await session.scalars(statement)

    # 将数据库对象转换为接口响应
    return JobListResponse(
        items=[
            JobRead.model_validate(job)
            for job in result.all()
        ],
        total=total or 0,
        offset=offset,
        limit=limit,
    )











@router.get("/{job_id}", response_model=JobRead)
async def get_job(job_id: uuid.UUID, session: SessionDependency) -> Job:
    job = await session.get(Job, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )
    return job
