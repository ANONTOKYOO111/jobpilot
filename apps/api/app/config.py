from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    database_url: str = (
        "postgresql+asyncpg://jobpilot:jobpilot_dev_password@localhost:5432/jobpilot"
    )
    # 密钥只由后端读取，SecretStr 可以避免在对象打印时直接显示密钥。
    deepseek_api_key: SecretStr = SecretStr("")
    deepseek_base_url: str = "https://api.deepseek.com"
    deepseek_model: str = "deepseek-flash"
    deepseek_timeout_seconds: float = Field(default=45, ge=1, le=60)

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Embedding 使用独立的服务和密钥。
    dashscope_api_key: SecretStr = SecretStr("")
    embedding_base_url: str = (
        "https://dashscope.aliyuncs.com/compatible-mode/v1"
    )
    embedding_model: str = "text-embedding-v3"


@lru_cache
def get_settings() -> Settings:
    return Settings()
