import pymupdf
import pytest

from app.services import document_parser
from app.services.document_parser import (
    DocumentParseError,
    extract_document,
    validate_filename,
)


def make_pdf(texts: list[str], *, encrypted=False) -> bytes:
    # 使用内存中的合成 PDF，测试不读取用户简历。
    with pymupdf.open() as pdf:
        for text in texts:
            page = pdf.new_page()
            if text:
                page.insert_text((72, 72), text, fontname="china-s")
        if encrypted:
            return pdf.tobytes(
                encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="test", owner_pw="owner"
            )
        return pdf.tobytes()


def test_utf8_bom_and_chinese_newlines_are_preserved():
    result = extract_document(
        "\ufeff姓名：测试同学\r\n项目：AI Agent".encode("utf-8"), "txt"
    )
    assert result.text_content == "姓名：测试同学\n项目：AI Agent"
    assert result.pages[0].page == 1
    assert result.pages[0].text == result.text_content


def test_markdown_stays_plain_text():
    result = extract_document(b"# Project\n<script>alert('test')</script>", "md")
    assert "<script>" in result.text_content


def test_pdf_preserves_page_numbers_and_chinese_text():
    result = extract_document(make_pdf(["第一页广州项目", "第二页开发经历"]), "pdf")
    assert [page.page for page in result.pages] == [1, 2]
    assert "广州" in result.pages[0].text
    assert "开发" in result.pages[1].text


def test_partial_blank_pdf_reports_warning():
    result = extract_document(make_pdf(["Python", ""]), "pdf")
    assert len(result.pages) == 2
    assert result.pages[1].text == ""
    assert result.warnings


@pytest.mark.parametrize(
    "content,file_type",
    [
        (b"", "txt"),
        (b"   \n", "txt"),
        (b"bad pdf", "pdf"),
        (b"abc\x00", "txt"),
        (b"\xff\xfe", "txt"),
    ],
)
def test_invalid_input_is_rejected(content, file_type):
    with pytest.raises(DocumentParseError):
        extract_document(content, file_type)


def test_scan_or_blank_pdf_requires_ocr():
    with pytest.raises(DocumentParseError, match="OCR"):
        extract_document(make_pdf([""]), "pdf")


def test_encrypted_pdf_requires_decryption():
    with pytest.raises(DocumentParseError, match="密码"):
        extract_document(make_pdf(["Secret"], encrypted=True), "pdf")


def test_file_size_limit():
    with pytest.raises(DocumentParseError) as caught:
        extract_document(b"a" * (document_parser.MAX_UPLOAD_BYTES + 1), "txt")
    assert caught.value.status_code == 413


def test_pdf_page_limit(monkeypatch):
    monkeypatch.setattr(document_parser, "MAX_PDF_PAGES", 1)
    with pytest.raises(DocumentParseError) as caught:
        extract_document(make_pdf(["One", "Two"]), "pdf")
    assert caught.value.status_code == 413


def test_text_length_limit(monkeypatch):
    monkeypatch.setattr(document_parser, "MAX_TEXT_CHARS", 5)
    with pytest.raises(DocumentParseError) as caught:
        extract_document(b"123456", "txt")
    assert caught.value.status_code == 413


def test_filename_does_not_preserve_client_path():
    assert validate_filename("C:\\private\\resume.PDF") == ("resume.PDF", "pdf")
    assert validate_filename("../../resume.md") == ("resume.md", "md")


def test_unknown_file_type():
    with pytest.raises(DocumentParseError) as caught:
        validate_filename("resume.docx")
    assert caught.value.status_code == 415
