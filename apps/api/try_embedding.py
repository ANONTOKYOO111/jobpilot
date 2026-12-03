import asyncio

from app.rag.embedding import embed_text


async def main() -> None:
    text = "使用 Docker Compose 部署 FastAPI 和 PostgreSQL。"

    vector = await embed_text(text)

    # 只打印维度和前几个数字，不需要输出整个向量。
    print("测试文本：", text)
    print("向量维度：", len(vector))
    print("前五个数值：", vector[:5])

    assert len(vector) == 1024
    print("文字转向量测试通过")


if __name__ == "__main__":
    asyncio.run(main())