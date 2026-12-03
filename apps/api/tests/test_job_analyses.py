import asyncio
import uuid
from types import SimpleNamespace

import asyncpg
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.schemas.job_analysis import JobExtraction
from app.services.job_parser import JobParserError, get_job_parser


class FakeParser:
    settings = SimpleNamespace(deepseek_model="deepseek-flash")

    def __init__(self):
        self.calls = 0
        self.fail = False

    async def parse(self, title, description):
        self.calls += 1
        if self.fail:
            raise JobParserError("模拟格式校验失败")
        return JobExtraction(
            location="广州",
            salary=None,
            education=None,
            work_mode="现场",
            work_days_per_week=4,
            internship_months=3,
            required_skills=["Python"],
            bonus_skills=[],
            core_requirements=["每周至少 4 天"],
            bonus_requirements=[],
        )


@pytest.fixture
def analysis_case():
    parser = FakeParser()
    app.dependency_overrides[get_job_parser] = lambda: parser
    job_id = None
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/jobs",
                json={
                    "title": "AI 解析集成测试",
                    "description": "广州现场实习，每周至少 4 天，要求使用 Python 开发产品。",
                },
            )
            assert response.status_code == 201
            job_id = response.json()["id"]
            yield client, parser, job_id
    finally:
        app.dependency_overrides.pop(get_job_parser, None)
        if job_id:

            async def cleanup():
                dsn = get_settings().database_url.replace(
                    "postgresql+asyncpg://", "postgresql://"
                )
                connection = await asyncpg.connect(dsn)
                try:
                    # 外键级联清除解析结果，只删除本测试创建的岗位。
                    await connection.execute(
                        "DELETE FROM jobs WHERE id = $1", uuid.UUID(job_id)
                    )
                finally:
                    await connection.close()

            asyncio.run(cleanup())


def test_analysis_is_persisted_and_reused(analysis_case):
    client, parser, job_id = analysis_case
    path = f"/api/jobs/{job_id}/analysis"
    assert client.get(path).json() is None
    created = client.post(path)
    assert created.status_code == 200
    assert created.json()["result"]["location"] == "广州"
    assert client.get(path).json() == created.json()
    assert client.post(path).json() == created.json()
    assert parser.calls == 1


def test_failed_parse_does_not_save_result(analysis_case):
    client, parser, job_id = analysis_case
    parser.fail = True
    path = f"/api/jobs/{job_id}/analysis"
    assert client.post(path).status_code == 502
    assert client.get(path).json() is None


def test_unknown_job_does_not_call_model(analysis_case):
    client, parser, _ = analysis_case
    path = f"/api/jobs/{uuid.uuid4()}/analysis"
    assert client.post(path).status_code == 404
    assert client.get(path).status_code == 404
    assert parser.calls == 0
