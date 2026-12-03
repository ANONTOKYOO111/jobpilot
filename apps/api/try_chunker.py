from app.rag.chunker import split_document
from app.schemas.document import DocumentPage


pages = [
    DocumentPage(page=1, text="ABCDEFGHIJKLMNOPQRST"),
    DocumentPage(page=2, text="第二页：使用 Docker 部署项目。"),
]

chunks = split_document(
    pages,
    chunk_size=10,
    overlap=3,
)

for chunk in chunks:
    print(
        f"片段 {chunk.chunk_index} | "
        f"第 {chunk.page} 页 | "
        f"位置 [{chunk.start_index}, {chunk.end_index})"
    )
    print(chunk.text)
    print()