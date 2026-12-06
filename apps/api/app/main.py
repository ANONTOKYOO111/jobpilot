from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.match_reports import router as match_reports_router
from app.api.job_evidence import router as job_evidence_router
from app.api.documents import router as documents_router
from app.api.job_analyses import router as job_analyses_router
from app.api.jobs import router as jobs_router
from app.database import create_db_and_tables, engine
from app.api.retrieval import router as retrieval_router
from app.api.github_evidence import router as github_evidence_router
from app.api.github_snapshot import router as github_snapshot_router
from app.api.report_github_snapshot import router as report_github_snapshot_router
from app.api.github_review import router as github_review_router
from app.api.github_agent import router as github_agent_router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await create_db_and_tables()
    yield
    await engine.dispose()


app = FastAPI(
    title="JobPilot API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(jobs_router)
app.include_router(job_analyses_router)
app.include_router(documents_router)
app.include_router(job_evidence_router)
app.include_router(retrieval_router)
app.include_router(match_reports_router)
app.include_router(github_evidence_router)
app.include_router(github_snapshot_router)
app.include_router(report_github_snapshot_router)
app.include_router(github_review_router)
app.include_router(github_agent_router)

@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
