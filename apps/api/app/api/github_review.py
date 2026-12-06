import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models.github_review import GitHubRequirementReview
from app.models.github_snapshot import GitHubSnapshot
from app.models.match_report import MatchReport
from app.models.report_github_snapshot import ReportGitHubSnapshot
from app.schemas.github_evidence import GitHubEvidenceResponse
from app.schemas.github_review import GitHubReviewListResponse, GitHubReviewRead
from app.schemas.job_requirement import JobRequirementRead
from app.services.github_review import review_github_requirement


router = APIRouter(prefix="/api/match-reports", tags=["github-review"])
SessionDependency = Annotated[AsyncSession, Depends(get_session)]


def read_review(row: GitHubRequirementReview) -> GitHubReviewRead:
    return GitHubReviewRead(
        report_id=row.report_id, snapshot_id=row.snapshot_id, created_at=row.created_at, **row.result,
    )


@router.get("/{report_id}/github-reviews", response_model=GitHubReviewListResponse)
async def list_github_reviews(report_id: uuid.UUID, session: SessionDependency) -> GitHubReviewListResponse:
    report = await session.get(MatchReport, report_id)
    if report is None:
        raise HTTPException(status_code=404, detail="报告不存在")
    rows = await session.scalars(select(GitHubRequirementReview).where(GitHubRequirementReview.report_id == report_id))
    order = {item["id"]: index for index, item in enumerate(report.requirements)}
    items = [read_review(row) for row in rows]
    items.sort(key=lambda item: order.get(item.requirement.id, len(order)))
    return GitHubReviewListResponse(report_id=report_id, items=items)


@router.post("/{report_id}/requirements/{requirement_id}/github-review", response_model=GitHubReviewRead)
async def create_github_review(report_id: uuid.UUID, requirement_id: str, session: SessionDependency) -> GitHubReviewRead:
    # 与关联和原文档分析共用报告行锁，避免同一条核对并发调用或切换快照。
    report = await session.get(MatchReport, report_id, with_for_update=True)
    if report is None:
        raise HTTPException(status_code=404, detail="报告不存在")
    requirement_data = next((item for item in report.requirements if item["id"] == requirement_id), None)
    if requirement_data is None:
        raise HTTPException(status_code=404, detail="报告中不存在这个要求编号")
    existing = await session.get(GitHubRequirementReview, (report_id, requirement_id))
    if existing is not None:
        return read_review(existing)
    link = await session.get(ReportGitHubSnapshot, report_id)
    if link is None:
        raise HTTPException(status_code=409, detail="请先为报告关联一份 GitHub 资料快照")
    snapshot = await session.get(GitHubSnapshot, link.snapshot_id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail="关联的 GitHub 快照不存在")
    try:
        evidence = GitHubEvidenceResponse.model_validate(snapshot.evidence)
        if (
            evidence.repository.full_name.lower() != snapshot.full_name.lower()
            or evidence.owner.lower() != snapshot.owner.lower()
            or evidence.repo.lower() != snapshot.repo.lower()
            or evidence.readme.blob_sha != snapshot.readme_blob_sha
            or evidence.readme.truncated != snapshot.readme_truncated
            or len(evidence.commits.items) != snapshot.commit_count
            or evidence.fetched_at != snapshot.fetched_at
        ):
            raise ValueError("snapshot metadata mismatch")
    except (ValidationError, ValueError):
        raise HTTPException(status_code=409, detail="保存的 GitHub 资料与快照信息不一致，请检查资料") from None
    requirement = JobRequirementRead.model_validate(requirement_data)
    try:
        judgment, sources = await review_github_requirement(requirement, evidence)
    except RuntimeError as error:
        await session.rollback()
        raise HTTPException(status_code=502, detail=str(error)) from None
    row = GitHubRequirementReview(
        report_id=report_id, requirement_id=requirement_id, snapshot_id=snapshot.id,
        result={"requirement": requirement.model_dump(mode="json"), "status": judgment.status,
                "reason": judgment.reason, "suggestion": judgment.suggestion,
                "sources": [source.model_dump(mode="json") for source in sources]},
    )
    session.add(row)
    await session.flush()
    await session.refresh(row)
    result = read_review(row)
    await session.commit()
    return result
