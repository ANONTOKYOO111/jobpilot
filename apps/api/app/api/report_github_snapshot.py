import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from app.database import get_session
from app.models.github_review import GitHubRequirementReview
from app.models.github_snapshot import GitHubSnapshot
from app.models.match_report import MatchReport
from app.models.report_github_snapshot import ReportGitHubSnapshot
from app.schemas.github_snapshot import GitHubSnapshotSummary
from app.schemas.report_github_snapshot import (
    ReportGitHubSnapshotRead,
    ReportGitHubSnapshotSet,
)


router = APIRouter(prefix="/api/match-reports", tags=["report-github-snapshot"])
SessionDependency = Annotated[AsyncSession, Depends(get_session)]
REFERENCE_NOTICE = (
    "此关联固定报告的 GitHub 项目资料；项目资料核对另行保存和展示，"
    "不代表个人能力已获验证，也不改变基于上传文档的匹配判断。"
    "已有文档分析或项目资料核对后，不可更换或取消关联。"
)


async def require_report(report_id: uuid.UUID, session: AsyncSession, *, lock: bool = False) -> MatchReport:
    # 与现有逐条分析接口锁同一份报告，让“开始分析”和“更换资料”不能同时进行。
    report = await session.get(MatchReport, report_id, with_for_update=lock)
    if report is None:
        raise HTTPException(status_code=404, detail="报告不存在")
    return report


async def snapshot_summary(snapshot_id: uuid.UUID, session: AsyncSession) -> GitHubSnapshotSummary:
    statement = select(GitHubSnapshot).where(GitHubSnapshot.id == snapshot_id).options(load_only(
        GitHubSnapshot.id, GitHubSnapshot.owner, GitHubSnapshot.repo, GitHubSnapshot.full_name,
        GitHubSnapshot.commit_limit, GitHubSnapshot.commit_count, GitHubSnapshot.readme_blob_sha,
        GitHubSnapshot.readme_truncated, GitHubSnapshot.fetched_at, GitHubSnapshot.created_at,
    ))
    snapshot = await session.scalar(statement)
    if snapshot is None:
        raise HTTPException(status_code=404, detail="GitHub 资料快照不存在")
    return GitHubSnapshotSummary.model_validate(snapshot)


async def read_link(report_id: uuid.UUID, session: AsyncSession) -> ReportGitHubSnapshotRead:
    link = await session.get(ReportGitHubSnapshot, report_id)
    return ReportGitHubSnapshotRead(
        report_id=report_id,
        snapshot=await snapshot_summary(link.snapshot_id, session) if link else None,
        attached_at=link.attached_at if link else None,
        notice=REFERENCE_NOTICE,
    )


async def require_editable(report: MatchReport, session: AsyncSession) -> None:
    saved_review = await session.scalar(
        select(GitHubRequirementReview.report_id)
        .where(GitHubRequirementReview.report_id == report.id).limit(1)
    )
    if report.status != "pending" or report.results or saved_review is not None:
        raise HTTPException(
            status_code=409,
            detail="报告已有分析或项目资料核对，不能更改项目资料；如需使用其他快照，请创建新报告",
        )


@router.get("/{report_id}/github-snapshot", response_model=ReportGitHubSnapshotRead)
async def get_report_snapshot(report_id: uuid.UUID, session: SessionDependency) -> ReportGitHubSnapshotRead:
    await require_report(report_id, session)
    return await read_link(report_id, session)


@router.put("/{report_id}/github-snapshot", response_model=ReportGitHubSnapshotRead)
async def set_report_snapshot(
    report_id: uuid.UUID,
    payload: ReportGitHubSnapshotSet,
    session: SessionDependency,
) -> ReportGitHubSnapshotRead:
    report = await require_report(report_id, session, lock=True)
    link = await session.get(ReportGitHubSnapshot, report_id)
    if link and link.snapshot_id == payload.snapshot_id:
        # 重复选择同一快照不修改关联时间，已开始分析的报告也可安全复用。
        return await read_link(report_id, session)
    await require_editable(report, session)
    summary = await snapshot_summary(payload.snapshot_id, session)
    if link is None:
        link = ReportGitHubSnapshot(report_id=report_id, snapshot_id=payload.snapshot_id)
        session.add(link)
    else:
        # 使用数据库时间记录替换操作；之前的快照记录本身不会被修改。
        link.snapshot_id = payload.snapshot_id
        link.attached_at = func.now()
    await session.flush()
    await session.refresh(link)
    result = ReportGitHubSnapshotRead(report_id=report_id, snapshot=summary, attached_at=link.attached_at, notice=REFERENCE_NOTICE)
    await session.commit()
    return result


@router.delete("/{report_id}/github-snapshot", response_model=ReportGitHubSnapshotRead)
async def remove_report_snapshot(report_id: uuid.UUID, session: SessionDependency) -> ReportGitHubSnapshotRead:
    report = await require_report(report_id, session, lock=True)
    link = await session.get(ReportGitHubSnapshot, report_id)
    if link:
        await require_editable(report, session)
        await session.delete(link)
        await session.commit()
    # 这里只取消关联，不删除 GitHub 快照或报告；重复取消返回相同空结果。
    return ReportGitHubSnapshotRead(report_id=report_id, snapshot=None, attached_at=None, notice=REFERENCE_NOTICE)
