import asyncio
import uuid

import asyncpg
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app


def database_dsn() -> str:
    return get_settings().database_url.replace("postgresql+asyncpg://", "postgresql://")


async def delete_job(job_id: str) -> None:
    connection = await asyncpg.connect(database_dsn())
    try:
        await connection.execute("DELETE FROM jobs WHERE id = $1", uuid.UUID(job_id))
    finally:
        await connection.close()


def test_create_and_get_job() -> None:
    created_job_id: str | None = None

    try:
        with TestClient(app) as client:
            create_response = client.post(
                "/api/jobs",
                json={
                    "title": "AI Full Stack Intern",
                    "company": "JobPilot Test",
                    "description": "Build and verify an AI-assisted full-stack product.",
                    "source_url": "https://example.com/jobs/ai-intern",
                },
            )

            assert create_response.status_code == 201
            created_job = create_response.json()
            created_job_id = created_job["id"]
            assert created_job["title"] == "AI Full Stack Intern"

            get_response = client.get(f"/api/jobs/{created_job_id}")
            assert get_response.status_code == 200
            assert get_response.json() == created_job
    finally:
        if created_job_id is not None:
            asyncio.run(delete_job(created_job_id))


def test_rejects_short_job_description() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/jobs",
            json={"title": "Intern", "description": "too short"},
        )

    assert response.status_code == 422


def test_rejects_blank_job_title() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/jobs",
            json={
                "title": "   ",
                "description": "This description is long enough to be accepted.",
            },
        )

    assert response.status_code == 422
