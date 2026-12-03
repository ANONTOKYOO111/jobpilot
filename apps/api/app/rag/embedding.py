import math

import httpx

from app.config import get_settings


# 固定向量维度，后续数据库中的 vector 列也使用相同维度。
EMBEDDING_DIMENSIONS = 1024


async def embed_text(text: str) -> list[float]:
    """将一段文字转换为 1024 维向量。"""
    text = text.strip()

    if not text:
        raise ValueError("不能为纯空白文本生成向量")

    settings = get_settings()
    api_key = settings.dashscope_api_key.get_secret_value().strip()

    if not api_key:
        raise RuntimeError(
            "请在项目根目录 .env 配置 DASHSCOPE_API_KEY"
        )

    url = (
        f"{settings.embedding_base_url.rstrip('/')}/embeddings"
    )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                url,
                headers={
                    "Authorization": f"Bearer {api_key}",
                },
                json={
                    "model": settings.embedding_model,
                    "input": [text],
                    "dimensions": EMBEDDING_DIMENSIONS,
                    "encoding_format": "float",
                },
            )
    except httpx.TimeoutException:
        raise RuntimeError("向量服务请求超时，请稍后重试") from None
    except httpx.RequestError:
        raise RuntimeError("无法连接向量服务，请检查网络和地址") from None

    # 不直接打印服务商原始响应，避免输出无关或敏感信息。
    if response.status_code in (401, 403):
        raise RuntimeError("鉴权失败，请检查百炼 Key、地域和访问权限")

    if response.status_code == 429:
        raise RuntimeError("调用频率受限，请稍后重试")

    if not response.is_success:
        raise RuntimeError(
            f"向量服务返回错误：HTTP {response.status_code}"
        )

    try:
        vector = response.json()["data"][0]["embedding"]

        # HTTP 成功后仍然检查结果，防止错误数据进入数据库。
        if not isinstance(vector, list):
            raise ValueError("向量格式错误")

        if len(vector) != EMBEDDING_DIMENSIONS:
            raise ValueError("向量维度错误")

        if not all(
            type(value) in (int, float) and math.isfinite(value)
            for value in vector
        ):
            raise ValueError("向量包含无效数值")

        return [float(value) for value in vector]
    except (ValueError, KeyError, IndexError, TypeError):
        raise RuntimeError("服务返回的向量不符合预期格式") from None