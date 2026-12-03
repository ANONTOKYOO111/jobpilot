from dataclasses import dataclass

from app.schemas.document import DocumentPage


@dataclass(frozen=True)
class TextChunk:
    """保存片段文本，以及它在原始文档中的位置。"""

    chunk_index: int
    page: int
    start_index: int
    end_index: int
    text: str


def split_document(
    pages: list[DocumentPage],
    chunk_size: int = 800,
    overlap: int = 100,
) -> list[TextChunk]:
    """
    按页切分文本。

    chunk_size：每个片段最多包含的字符数。
    overlap：相邻片段重叠的字符数，用来保留边界处的上下文。
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size 必须大于 0")

    if not 0 <= overlap < chunk_size:
        raise ValueError("overlap 必须大于等于 0，且小于 chunk_size")

    chunks: list[TextChunk] = []

    for page in pages:
        text = page.text

        # 空白页不创建片段，但其他页面仍保留原始页码。
        if not text.strip():
            continue

        start = 0

        while start < len(text):
            end = min(start + chunk_size, len(text))

            chunks.append(
                TextChunk(
                    chunk_index=len(chunks),
                    page=page.page,
                    start_index=start,
                    end_index=end,
                    text=text[start:end],
                )
            )

            # 已经处理到页面末尾，不再生成重复的尾部片段。
            if end == len(text):
                break

            # 向前回退 overlap 个字符，让相邻片段共享上下文。
            start = end - overlap

    return chunks