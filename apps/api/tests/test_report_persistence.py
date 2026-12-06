"""报告和 GitHub 快照的 PostgreSQL 集成测试。

放到 apps/api/tests/test_report_persistence.py，从 apps/api 运行：
    python -m pytest tests/test_report_persistence.py -q

需要 PostgreSQL + pgvector；默认使用 .env 的 DATABASE_URL，
也可用 TEST_DATABASE_URL 指定独立的测试数据库。
每个用例创建随机 schema，所有测试表只在该 schema 中创建，结束后清理。
HTTP 路由、事务、JSONB、pgvector 查询和行锁均使用实际实现；
只模拟 Embedding、模型判断和 GitHub 读取，不消耗外部服务额度。
"""

import asyncio
from contextlib import asynccontextmanager, ExitStack
from datetime import datetime, timedelta, timezone
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import uuid

from fastapi import FastAPI
import httpx
import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from sqlalchemy.schema import CreateSchema, DropSchema

from app.api import github_review, github_snapshot, match_reports, report_github_snapshot, retrieval
from app.config import get_settings
from app.database import Base, get_session
from app.models.chunk_embedding import ChunkEmbedding
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.github_review import GitHubRequirementReview
from app.models.github_snapshot import GitHubSnapshot
from app.models.job import Job
from app.models.job_analysis import JobAnalysis
from app.models.match_report import MatchReport
from app.models.report_github_snapshot import ReportGitHubSnapshot
from app.schemas.github_evidence import GitHubEvidenceResponse
from app.schemas.github_review import ModelGitHubReview
from app.schemas.requirement_assessment import ModelAssessment
from app.services.github_review import select_sources, validate_review
from app.services.requirement_assessment import validate_citations


DOCUMENT_TEXT = "合成项目使用 Python 和 FastAPI 开发接口。"
VECTOR = [1.0] + [0.0] * 1023
CORE_REQUIREMENTS = ["使用 Python 开发接口", "有 Kubernetes 生产运维经验"]
TABLES = [
    Job.__table__, JobAnalysis.__table__, Document.__table__,
    DocumentChunk.__table__, ChunkEmbedding.__table__, MatchReport.__table__,
    GitHubSnapshot.__table__, ReportGitHubSnapshot.__table__,
    GitHubRequirementReview.__table__,
]


def make_evidence(*, revision="a", fetched_at=None):
    """构造自洽的合成快照：版本与原文一起变化，读取时间可单独变化。"""
    readme = DOCUMENT_TEXT + f"\n合成版本：{revision}。"
    return GitHubEvidenceResponse.model_validate({
        "owner": "test-owner", "repo": "test-repo",
        "fetched_at": fetched_at or datetime(2026, 12, 6, tzinfo=timezone.utc),
        "repository": {
            "full_name": "test-owner/test-repo", "description": "合成测试项目",
            "language": "Python", "default_branch": "main", "archived": False,
            "updated_at": "2026-12-06T00:00:00Z",
            "source_url": "https://github.com/test-owner/test-repo",
            "scope": "public_repository_metadata",
        },
        "readme": {
            "path": "README.md", "blob_sha": revision * 40, "text": readme,
            "truncated": False, "total_chars": len(readme),
            "source_url": "https://github.com/test-owner/test-repo/blob/main/README.md",
            "scope": "repository_readme_description", "notice": "合成资料。",
        },
        "commits": {
            "items": [{
                "sha": "c" * 40, "message": "feat: synthetic project",
                "author_name": "tester", "authored_at": "2026-12-06T00:00:00Z",
                "source_url": "https://github.com/test-owner/test-repo/commit/" + "c" * 40,
            }],
            "scope": "recent_repository_commits", "notice": "仅为合成提交。",
        },
    })


async def fake_assessment(*, evidence, document_note):
    """模型返回固定结果；检索结果和连续原文校验仍走真实代码。"""
    supported = evidence.requirement.id == "core-1"
    judgment = ModelAssessment(
        status="supported" if supported else "insufficient_evidence",
        reason="按合成案例描述判断。", suggestion="请人工核实实际经历。",
        citations=[{"source_index": 1, "quote": DOCUMENT_TEXT}] if supported else [],
    )
    sources = validate_citations(
        judgment, {index: hit for index, hit in enumerate(evidence.hits, start=1)},
    )
    return judgment, sources


async def fake_review(requirement, evidence):
    documented = requirement.id == "core-1"
    judgment = ModelGitHubReview(
        status="documented" if documented else "insufficient_evidence",
        reason="按合成仓库描述核对。", suggestion="请核实实现和个人贡献。",
        citations=[{"source_index": 1, "quote": DOCUMENT_TEXT}] if documented else [],
    )
    return judgment, validate_review(judgment, select_sources(requirement, evidence))


class DatabaseCase:
    """每个请求使用新 Session，让接口必须依赖数据库中已提交的结果。"""

    def __init__(self, engine, sessions, schema, run):
        self.engine, self.sessions, self.schema, self.run = engine, sessions, schema, run
        self.client = None
        self.ids = SimpleNamespace(job=uuid.uuid4(), document=uuid.uuid4(), chunk=uuid.uuid4())
        self.embed = AsyncMock(return_value=VECTOR)
        self.assess = AsyncMock(side_effect=fake_assessment)
        self.review = AsyncMock(side_effect=fake_review)
        self.fetch = AsyncMock(return_value=make_evidence())

    async def seed(self):
        extraction = {
            "location": None, "salary": None, "education": None, "work_mode": None,
            "work_days_per_week": None, "internship_months": None,
            "required_skills": ["Python"], "bonus_skills": [],
            "core_requirements": CORE_REQUIREMENTS, "bonus_requirements": [],
        }
        async with self.sessions() as session:
            session.add_all([
                Job(id=self.ids.job, title="合成岗位", company="合成公司", description="合成岗位描述。"),
                Document(
                    id=self.ids.document, filename="synthetic.md", file_type="md",
                    file_size=len(DOCUMENT_TEXT.encode()), page_count=1,
                    char_count=len(DOCUMENT_TEXT), text_content=DOCUMENT_TEXT,
                    pages=[{"page": 1, "text": DOCUMENT_TEXT}], warnings=[],
                ),
            ])
            await session.flush()
            session.add_all([
                JobAnalysis(job_id=self.ids.job, model="offline", result=extraction),
                DocumentChunk(
                    id=self.ids.chunk, document_id=self.ids.document,
                    chunk_index=0, page=1, start_index=0,
                    end_index=len(DOCUMENT_TEXT), text=DOCUMENT_TEXT,
                ),
            ])
            await session.flush()
            session.add(ChunkEmbedding(
                chunk_id=self.ids.chunk, model=get_settings().embedding_model, embedding=VECTOR,
            ))
            await session.commit()

    async def reopen(self):
        if self.client is not None:
            await self.client.aclose()
        # 重新构造应用和客户端，防止旧 Session 或应用内存假装持久化成功。
        app = FastAPI()

        async def isolated_session():
            async with self.sessions() as session:
                yield session

        app.dependency_overrides[get_session] = isolated_session
        for router in (
            match_reports.router, github_snapshot.router,
            report_github_snapshot.router, github_review.router,
        ):
            app.include_router(router)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    def request(self, method, path, **kwargs):
        return self.run(self.client.request(method, path, **kwargs))

    def report(self):
        response = self.request("POST", "/api/match-reports", json={
            "job_id": str(self.ids.job), "document_id": str(self.ids.document),
        })
        assert response.status_code == 201, response.text
        return response.json()

    def snapshot(self, *, revision="a", commit_limit=3):
        self.fetch.return_value = make_evidence(revision=revision)
        response = self.request("POST", "/api/github/snapshots", json={
            "owner": "test-owner", "repo": "test-repo", "commit_limit": commit_limit,
        })
        assert response.status_code in (200, 201), response.text
        return response.json()["snapshot"]

    def attach(self, report_id, snapshot_id):
        return self.request("PUT", f"/api/match-reports/{report_id}/github-snapshot", json={
            "snapshot_id": snapshot_id,
        })

    def assess_path(self, report_id, requirement="core-1"):
        return f"/api/match-reports/{report_id}/requirements/{requirement}/assessment"

    def review_path(self, report_id, requirement="core-1"):
        return f"/api/match-reports/{report_id}/requirements/{requirement}/github-review"

    async def count(self, model):
        async with self.sessions() as session:
            return await session.scalar(select(func.count()).select_from(model))


@asynccontextmanager
async def isolated_database(run):
    url = os.environ.get("TEST_DATABASE_URL") or get_settings().database_url
    if make_url(url).drivername != "postgresql+asyncpg":
        raise RuntimeError("集成测试需要 postgresql+asyncpg 格式的数据库 URL")
    schema = "jobpilot_test_" + uuid.uuid4().hex
    engine = create_async_engine(
        url, poolclass=NullPool,
        # 显式把 ORM 表和外键映射到测试 schema，不修改公共表的结构。
        execution_options={"schema_translate_map": {None: schema}},
        connect_args={"server_settings": {
            "application_name": schema, "search_path": f"{schema},public",
            "statement_timeout": "10000", "lock_timeout": "5000",
        }},
    )
    case = None
    created = False
    try:
        async with engine.begin() as connection:
            extension = await connection.scalar(text("SELECT 1 FROM pg_extension WHERE extname = 'vector'"))
            if not extension:
                raise RuntimeError("测试数据库尚未启用 pgvector，请先完成数据库初始化")
            await connection.execute(CreateSchema(schema))
            await connection.run_sync(lambda sync: Base.metadata.create_all(sync, tables=TABLES))
        created = True
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        case = DatabaseCase(engine, sessions, schema, run)
        await case.seed()
        await case.reopen()
        # 只替换外部服务；接口、事务、SQL 查询与行锁都保持真实。
        with ExitStack() as stack:
            stack.enter_context(patch.object(retrieval, "embed_text", case.embed))
            stack.enter_context(patch.object(match_reports, "assess_requirement", case.assess))
            stack.enter_context(patch.object(github_review, "review_github_requirement", case.review))
            stack.enter_context(patch.object(github_snapshot, "fetch_github_evidence", case.fetch))
            yield case
    finally:
        try:
            if case is not None and case.client is not None:
                await case.client.aclose()
            if created:
                # schema 名只由 UUID 生成；额外检查防止误清理其他命名空间。
                assert schema.startswith("jobpilot_test_") and len(schema) == 46
                async with engine.begin() as connection:
                    await connection.execute(DropSchema(schema, cascade=True))
        finally:
            await engine.dispose()


@pytest.fixture
def db_case():
    # 全用例共用同一个事件循环；无需安装 pytest-asyncio。
    with asyncio.Runner() as runner:
        context = isolated_database(runner.run)
        case = runner.run(context.__aenter__())
        try:
            yield case
        finally:
            runner.run(context.__aexit__(None, None, None))


def test_report_can_reload_and_resume_without_repeating_saved_work(db_case):
    case = db_case
    report = case.report()
    assert report["status"] == "pending" and report["results"] == []
    # 先分析第二条，证明顺序不影响最终保存顺序，证据不足也算已完成。
    first = case.request("POST", case.assess_path(report["id"], "core-2"))
    assert first.status_code == 200
    saved = first.json()
    assert saved["status"] == "in_progress"
    assert saved["results"][0]["status"] == "insufficient_evidence"
    case.run(case.reopen())
    loaded = case.request("GET", f"/api/match-reports/{report['id']}").json()
    assert loaded == saved
    assert case.assess.await_count == case.embed.await_count == 1
    repeated = case.request("POST", case.assess_path(report["id"], "core-2"))
    assert repeated.json() == saved
    assert case.assess.await_count == case.embed.await_count == 1
    finished = case.request("POST", case.assess_path(report["id"]))
    assert finished.status_code == 200
    body = finished.json()
    assert body["status"] == "completed"
    assert [row["requirement"]["id"] for row in body["results"]] == ["core-1", "core-2"]
    assert body["results"][1] == saved["results"][0]
    assert body["results"][0]["sources"][0]["quote"] == DOCUMENT_TEXT
    assert case.assess.await_count == case.embed.await_count == 2


def test_failed_assessment_rolls_back_only_current_requirement(db_case):
    case = db_case
    report = case.report()
    saved = case.request("POST", case.assess_path(report["id"])).json()
    case.assess.side_effect = RuntimeError("合成模型失败")
    failed = case.request("POST", case.assess_path(report["id"], "core-2"))
    assert failed.status_code == 502
    case.run(case.reopen())
    assert case.request("GET", f"/api/match-reports/{report['id']}").json() == saved
    case.assess.side_effect = fake_assessment
    recovered = case.request("POST", case.assess_path(report["id"], "core-2"))
    assert recovered.status_code == 200 and recovered.json()["status"] == "completed"
    assert recovered.json()["results"][0] == saved["results"][0]


def test_report_uses_original_requirements_after_job_analysis_changes(db_case):
    case = db_case
    report = case.report()

    async def change_analysis():
        async with case.sessions() as session:
            row = await session.get(JobAnalysis, case.ids.job)
            row.result = {**row.result, "core_requirements": ["已修改的岗位要求"]}
            await session.commit()

    case.run(change_analysis())
    response = case.request("POST", case.assess_path(report["id"]))
    assert response.status_code == 200
    assert response.json()["requirements"] == report["requirements"]
    assert case.assess.await_args.kwargs["evidence"].requirement.description == CORE_REQUIREMENTS[0]


def test_report_history_counts_results_in_database(db_case):
    case = db_case
    report = case.report()
    case.report()
    assert case.request("POST", case.assess_path(report["id"])).status_code == 200
    response = case.request("GET", "/api/match-reports", params={"job_id": str(case.ids.job), "limit": 1})
    assert response.status_code == 200
    assert response.json()["total"] == 2 and len(response.json()["items"]) == 1
    all_rows = case.request("GET", "/api/match-reports").json()["items"]
    row = next(item for item in all_rows if item["id"] == report["id"])
    assert row["total_requirements"] == 2 and row["completed_requirements"] == 1
    assert "results" not in row and "requirements" not in row
    filtered = case.request("GET", "/api/match-reports", params={"job_id": str(uuid.uuid4())})
    assert filtered.json()["total"] == 0


def test_report_rejects_unprepared_document_before_model_call(db_case):
    case = db_case

    async def remove_vector():
        async with case.sessions() as session:
            await session.execute(delete(ChunkEmbedding))
            await session.commit()

    case.run(remove_vector())
    response = case.request("POST", "/api/match-reports", json={
        "job_id": str(case.ids.job), "document_id": str(case.ids.document),
    })
    assert response.status_code == 409
    assert case.run(case.count(MatchReport)) == 0
    assert case.assess.await_count == case.embed.await_count == 0


def test_snapshot_reuses_content_despite_new_fetch_time(db_case):
    case = db_case
    first = case.snapshot()
    later = make_evidence(fetched_at=datetime(2026, 12, 6, tzinfo=timezone.utc) + timedelta(hours=1))
    case.fetch.return_value = later
    response = case.request("POST", "/api/github/snapshots", json={
        "owner": "test-owner", "repo": "test-repo", "commit_limit": 3,
    })
    assert response.status_code == 200 and response.json()["reused"]
    assert response.json()["snapshot"] == first
    assert case.run(case.count(GitHubSnapshot)) == 1 and case.fetch.await_count == 2
    case.run(case.reopen())
    detail = case.request("GET", f"/api/github/snapshots/{first['id']}")
    assert detail.status_code == 200 and detail.json() == first
    assert case.fetch.await_count == 2


@pytest.mark.parametrize("change", ["content", "commit_limit"])
def test_changed_snapshot_content_or_read_scope_creates_new_record(db_case, change):
    case = db_case
    first = case.snapshot()
    second = case.snapshot(revision="b") if change == "content" else case.snapshot(commit_limit=2)
    assert first["id"] != second["id"]
    assert case.run(case.count(GitHubSnapshot)) == 2
    assert case.request("GET", f"/api/github/snapshots/{first['id']}").json() == first


def test_concurrent_same_snapshot_saves_share_one_database_record(db_case):
    case = db_case

    async def save_twice():
        payload = {"owner": "test-owner", "repo": "test-repo", "commit_limit": 3}
        return await asyncio.gather(*[
            case.client.post("/api/github/snapshots", json=payload) for _ in range(2)
        ])

    responses = case.run(save_twice())
    assert sorted(response.status_code for response in responses) == [200, 201]
    assert responses[0].json()["snapshot"]["id"] == responses[1].json()["snapshot"]["id"]
    assert sorted(response.json()["reused"] for response in responses) == [False, True]
    assert case.run(case.count(GitHubSnapshot)) == 1


def test_pending_report_can_replace_and_remove_link_without_deleting_snapshots(db_case):
    case = db_case
    report, first, second = case.report(), case.snapshot(), case.snapshot(revision="b")
    path = f"/api/match-reports/{report['id']}/github-snapshot"
    original = case.attach(report["id"], first["id"])
    assert original.status_code == 200
    repeated = case.attach(report["id"], first["id"])
    assert repeated.json() == original.json()
    assert case.attach(report["id"], second["id"]).json()["snapshot"]["id"] == second["id"]
    removed = case.request("DELETE", path)
    assert removed.status_code == 200 and removed.json()["snapshot"] is None
    assert case.request("DELETE", path).json() == removed.json()
    assert case.run(case.count(GitHubSnapshot)) == 2
    assert case.run(case.count(ReportGitHubSnapshot)) == 0


@pytest.mark.parametrize("start", ["document", "github_review"])
def test_first_saved_result_freezes_link_but_same_snapshot_remains_idempotent(db_case, start):
    case = db_case
    report, first, second = case.report(), case.snapshot(), case.snapshot(revision="b")
    original = case.attach(report["id"], first["id"])
    assert original.status_code == 200
    path = case.assess_path(report["id"]) if start == "document" else case.review_path(report["id"])
    assert case.request("POST", path).status_code == 200
    assert case.attach(report["id"], second["id"]).status_code == 409
    link_path = f"/api/match-reports/{report['id']}/github-snapshot"
    assert case.request("DELETE", link_path).status_code == 409
    assert case.attach(report["id"], first["id"]).json() == original.json()
    assert case.request("GET", link_path).json() == original.json()
    if start == "github_review":
        # 项目核对不增加文档进度，但关联仍然应冻结。
        saved = case.request("GET", f"/api/match-reports/{report['id']}").json()
        assert saved["status"] == "pending" and saved["results"] == []


def test_review_is_persisted_reused_and_keeps_document_results_independent(db_case):
    case = db_case
    report, snapshot = case.report(), case.snapshot()
    assert case.attach(report["id"], snapshot["id"]).status_code == 200
    response = case.request("POST", case.review_path(report["id"]))
    assert response.status_code == 200
    first = response.json()
    assert first["status"] == "documented" and first["snapshot_id"] == snapshot["id"]
    assert first["sources"][0]["readme_blob_sha"] == snapshot["readme_blob_sha"]
    case.run(case.reopen())
    assert case.request("POST", case.review_path(report["id"])).json() == first
    listing = case.request("GET", f"/api/match-reports/{report['id']}/github-reviews")
    assert listing.json()["items"] == [first]
    assert case.review.await_count == 1 and case.fetch.await_count == 1
    assert case.request("GET", f"/api/match-reports/{report['id']}").json() == report


def test_review_failure_preserves_saved_rows_and_can_retry(db_case):
    case = db_case
    report, snapshot = case.report(), case.snapshot()
    assert case.attach(report["id"], snapshot["id"]).status_code == 200
    first = case.request("POST", case.review_path(report["id"])).json()
    case.review.side_effect = RuntimeError("合成项目核对失败")
    failed = case.request("POST", case.review_path(report["id"], "core-2"))
    assert failed.status_code == 502
    assert case.run(case.count(GitHubRequirementReview)) == 1
    listing_path = f"/api/match-reports/{report['id']}/github-reviews"
    assert case.request("GET", listing_path).json()["items"] == [first]
    case.review.side_effect = fake_review
    recovered = case.request("POST", case.review_path(report["id"], "core-2"))
    assert recovered.status_code == 200 and recovered.json()["status"] == "insufficient_evidence"
    assert case.run(case.count(GitHubRequirementReview)) == 2


async def wait_for_database_lock(case):
    """等待 PostgreSQL 确认锁等待，避免用固定 sleep 猜测并发时序。"""
    async with asyncio.timeout(3):
        while True:
            async with case.engine.connect() as connection:
                blocked = await connection.scalar(text(
                    "SELECT EXISTS (SELECT 1 FROM pg_stat_activity "
                    "WHERE application_name = :name AND cardinality(pg_blocking_pids(pid)) > 0)"
                ), {"name": case.schema})
            if blocked:
                return
            await asyncio.sleep(0.01)


@pytest.mark.parametrize("competitor", ["duplicate_assessment", "replace_snapshot"])
def test_report_row_lock_serializes_competing_requests(db_case, competitor):
    case = db_case
    report, first, second = case.report(), case.snapshot(), case.snapshot(revision="b")
    assert case.attach(report["id"], first["id"]).status_code == 200

    async def compete():
        entered, release = asyncio.Event(), asyncio.Event()

        async def held_assessment(**kwargs):
            entered.set()
            await release.wait()
            return await fake_assessment(**kwargs)

        case.assess.side_effect = held_assessment
        tasks = [asyncio.create_task(case.client.post(case.assess_path(report["id"])))]
        try:
            await asyncio.wait_for(entered.wait(), timeout=3)
            if competitor == "duplicate_assessment":
                other = case.client.post(case.assess_path(report["id"]))
            else:
                other = case.client.put(
                    f"/api/match-reports/{report['id']}/github-snapshot",
                    json={"snapshot_id": second["id"]},
                )
            tasks.append(asyncio.create_task(other))
            await wait_for_database_lock(case)
            assert not tasks[1].done()
            assert case.assess.await_count == 1
            release.set()
            return await asyncio.wait_for(asyncio.gather(*tasks), timeout=5)
        finally:
            release.set()
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    saved, other = case.run(compete())
    assert saved.status_code == 200
    if competitor == "duplicate_assessment":
        assert other.status_code == 200 and other.json() == saved.json()
    else:
        assert other.status_code == 409
        link = case.request("GET", f"/api/match-reports/{report['id']}/github-snapshot")
        assert link.json()["snapshot"]["id"] == first["id"]
    assert case.assess.await_count == case.embed.await_count == 1
