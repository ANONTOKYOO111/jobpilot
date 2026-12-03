from pathlib import PurePosixPath
from threading import Lock

import pymupdf

from app.schemas.document import DocumentPage, DocumentType, ExtractedDocument

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 100
MAX_TEXT_CHARS = 200000
SUPPORTED_TYPES: dict[str, DocumentType] = {"pdf": "pdf", "txt": "txt", "md": "md"}
# PyMuPDF 不支持同时进行多线程解析，用锁保护本进程内的 PDF 解析。
PDF_PARSE_LOCK = Lock()


class DocumentParseError(Exception):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


def validate_filename(filename: str | None) -> tuple[str, DocumentType]:
    # 文件名只作为展示信息；去掉路径，且不会把上传文件写入这个路径。
    name = PurePosixPath((filename or "").replace("\\", "/")).name.strip()
    if not name or len(name) > 255 or any(ord(char) < 32 for char in name):
        raise DocumentParseError("请提供有效的文件名（最多 255 个字符）。")
    suffix = PurePosixPath(name).suffix.lower().lstrip(".")
    if suffix not in SUPPORTED_TYPES:
        raise DocumentParseError("仅支持 PDF、TXT 和 Markdown（.md）文件。", 415)
    return name, SUPPORTED_TYPES[suffix]


def extract_document(content: bytes, file_type: DocumentType) -> ExtractedDocument:
    if not content:
        raise DocumentParseError("文件为空，请重新选择。")
    if len(content) > MAX_UPLOAD_BYTES:
        raise DocumentParseError("文件不能超过 10 MB。", 413)

    if file_type == "pdf":
        with PDF_PARSE_LOCK:
            return _extract_pdf(content)

    try:
        # utf-8-sig 同时支持普通 UTF-8 和带 BOM 的 UTF-8 文本。
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise DocumentParseError(
            "文本编码不支持，请将文件另存为 UTF-8 后上传。"
        ) from None
    if any(ord(char) < 32 and char not in "\t\n\r" for char in text):
        raise DocumentParseError("文件包含二进制或异常控制字符，请上传纯文本。")
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    _validate_text(text)
    return ExtractedDocument(
        text_content=text, pages=[DocumentPage(page=1, text=text)], warnings=[]
    )


def _validate_text(text: str) -> None:
    if not text.strip():
        raise DocumentParseError(
            "没有提取到文字。扫描版 PDF 需要先经过 OCR，也可上传 TXT 或 Markdown。"
        )
    if len(text) > MAX_TEXT_CHARS:
        raise DocumentParseError("提取文本超过 200000 字符，请拆分后上传。", 413)


def _extract_pdf(content: bytes) -> ExtractedDocument:
    try:
        with pymupdf.open(stream=content, filetype="pdf") as pdf:
            if pdf.needs_pass:
                raise DocumentParseError("PDF 受密码保护，请解密后上传。")
            if len(pdf) > MAX_PDF_PAGES:
                raise DocumentParseError("PDF 不能超过 100 页，请拆分后上传。", 413)

            pages = []
            total_chars = 0
            for number, page in enumerate(pdf, start=1):
                # sort=True 尽量按阅读顺序排列；多栏简历仍需在预览中人工检查。
                text = page.get_text("text", sort=True).replace("\x00", "").strip()
                total_chars += len(text) + (2 if pages else 0)
                if total_chars > MAX_TEXT_CHARS:
                    raise DocumentParseError(
                        "提取文本超过 200000 字符，请拆分后上传。", 413
                    )
                pages.append(DocumentPage(page=number, text=text))

            full_text = "\n\n".join(page.text for page in pages)
            _validate_text(full_text)
            warnings = []
            if any(not page.text for page in pages):
                warnings.append(
                    "部分页面未提取到文字，请检查是否为图片、空白页或需要 OCR。"
                )
            return ExtractedDocument(
                text_content=full_text, pages=pages, warnings=warnings
            )
    except DocumentParseError:
        raise
    except RuntimeError, ValueError, pymupdf.FileDataError:
        raise DocumentParseError("PDF 已损坏或格式无效，请重新导出后上传。") from None
