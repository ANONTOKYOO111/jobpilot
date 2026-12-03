import asyncio
import uuid

import asyncpg
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app


@pytest.fixture
def documents_case():
    created_ids = []
    try:
        with TestClient(app) as client:
            yield client, created_ids
    finally:
        if created_ids:

            async def cleanup():
                dsn = get_settings().database_url.replace(
                    "postgresql+asyncpg://", "postgresql://"
                )
                connection = await asyncpg.connect(dsn)
                try:
                    await connection.execute(
                        "DELETE FROM documents WHERE id = ANY($1::uuid[])",
                        [uuid.UUID(value) for value in created_ids],
                    )
                finally:
                    await connection.close()

            asyncio.run(cleanup())


def test_upload_read_and_list_document(documents_case):
    client, ids = documents_case
    text = "姓名：测试同学\n项目：JobPilot AI 求职工作台\n技术：Python、RAG、MCP"
    response = client.post(
        "/api/documents",
        files={
            "file": ("integration-resume.md", text.encode("utf-8"), "text/markdown")
        },
    )
    assert response.status_code == 201
    document = response.json()
    ids.append(document["id"])
    assert document["text_content"] == text
    assert document["char_count"] == len(text)
    assert document["page_count"] == 1
    assert client.get(f"/api/documents/{document['id']}").json() == document
    listing = client.get("/api/documents?limit=1")
    assert listing.status_code == 200
    assert listing.json()["items"][0]["id"] == document["id"]
    assert "text_content" not in listing.json()["items"][0]
    assert "pages" not in listing.json()["items"][0]


@pytest.mark.parametrize(
    "filename,content,status",
    [
        ("bad.pdf", b"not a pdf", 422),
        ("empty.txt", b"", 422),
        ("wrong.docx", b"document", 415),
        ("large.txt", b"a" * (10 * 1024 * 1024 + 1), 413),
    ],
)
def test_failed_upload_does_not_create_record(
    documents_case, filename, content, status
):
    client, _ = documents_case
    before = client.get("/api/documents").json()["total"]
    response = client.post("/api/documents", files={"file": (filename, content)})
    assert response.status_code == status
    assert client.get("/api/documents").json()["total"] == before


def test_missing_document_and_invalid_pagination(documents_case):
    client, _ = documents_case
    assert client.get(f"/api/documents/{uuid.uuid4()}").status_code == 404
    assert client.get("/api/documents?offset=-1").status_code == 422
