"""doc_converter 全格式真实文件单元测试（Phase 3B）。"""

import zipfile

import openpyxl
import pytest
from pptx import Presentation
from pptx.util import Inches

from services import doc_converter as dc


def _build_minimal_pdf(text: str) -> bytes:
    """构造最小合法单页 PDF（ASCII 正文，零外部依赖）。"""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("latin-1")
    objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"\nendstream\nendobj\n"
        ),
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return bytes(out)


def _build_minimal_docx(path, *, with_image: bool = False) -> None:
    """用标准 zipfile 构造含标题、正文、可选内嵌图片的最小 .docx。"""
    content_types = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="png" ContentType="image/png"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>'
        "</Relationships>"
    )
    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + (
            '<Relationship Id="rImg1" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
            'Target="media/img1.png"/>'
            if with_image
            else ""
        )
        + "</Relationships>"
    )
    img_xml = (
        '<w:p><w:r><w:drawing><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
        '<a:graphicData><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        '<pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'r:embed="rImg1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></w:drawing></w:r></w:p>'
        if with_image
        else ""
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>会议纪要</w:t></w:r></w:p>'
        "<w:p><w:r><w:t>本周完成打包瘦身改造。</w:t></w:r></w:p>"
        f"{img_xml}"
        "</w:body></w:document>"
    )
    # 1x1 透明 PNG
    png_bytes = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00"
        b"\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/_rels/document.xml.rels", doc_rels)
        zf.writestr("word/document.xml", document)
        if with_image:
            zf.writestr("word/media/img1.png", png_bytes)


def test_convert_docx_strips_base64_images(tmp_path):
    p = tmp_path / "memo.docx"
    _build_minimal_docx(p, with_image=True)
    md = dc.convert_file_to_markdown(p)
    assert "会议纪要" in md
    assert "本周完成打包瘦身改造" in md
    assert "data:image/" not in md
    assert "base64," not in md


def test_convert_pdf_extracts_text(tmp_path):
    p = tmp_path / "sample.pdf"
    p.write_bytes(_build_minimal_pdf("Hello Clara PDF"))
    text = dc.convert_file_to_markdown(p)
    assert "Hello Clara PDF" in text


def test_convert_xlsx_multisheet_and_escape(tmp_path):
    p = tmp_path / "report.xlsx"
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "概览"
    ws1.append(["项目", "备注"])
    ws1.append(["A|B", "第一行\n第二行"])
    ws2 = wb.create_sheet("空表")
    ws2.append([None, None])
    ws3 = wb.create_sheet("明细")
    ws3.append(["日期", "工时"])
    ws3.append(["2026-12-19", 4])
    wb.save(p)

    md = dc.convert_file_to_markdown(p)
    assert "## 概览" in md
    assert "A\\|B" in md
    assert "第一行 第二行" in md
    assert "## 空表" not in md
    assert "## 明细" in md


def test_convert_xls_uses_xlrd(tmp_path, monkeypatch):
    p = tmp_path / "legacy.xls"
    p.write_bytes(b"fake")

    class _FakeSheet:
        name = "Sheet1"
        nrows = 2
        ncols = 2

        def cell_value(self, r, c):
            return [["列1", "列2"], ["a|b", 42]][r][c]

    class _FakeBook:
        nsheets = 1

        def sheet_by_index(self, idx):
            return _FakeSheet()

    import xlrd

    monkeypatch.setattr(xlrd, "open_workbook", lambda _p: _FakeBook())
    md = dc.convert_file_to_markdown(p)
    assert "## Sheet1" in md
    assert "a\\|b" in md
    assert "42" in md


def test_convert_pptx_text_table_and_notes(tmp_path):
    p = tmp_path / "deck.pptx"
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "产品规划"
    slide.placeholders[1].text = "目标：安装包减重 65%"
    table = slide.shapes.add_table(2, 2, Inches(1), Inches(3), Inches(4), Inches(1)).table
    table.cell(0, 0).text = "阶段"
    table.cell(0, 1).text = "收益"
    table.cell(1, 0).text = "Phase 3"
    table.cell(1, 1).text = "-43MB"
    slide.notes_slide.notes_text_frame.text = "记得强调风险控制"
    prs.save(p)

    md = dc.convert_file_to_markdown(p)
    assert "## Slide 1" in md
    assert "产品规划" in md
    assert "安装包减重 65%" in md
    assert "| Phase 3 | -43MB |" in md
    assert "记得强调风险控制" in md


def test_convert_html_strips_script_and_style(tmp_path):
    p = tmp_path / "page.html"
    p.write_text(
        "<html><head><style>body{color:red}</style></head>"
        "<body><h1>标题</h1><script>alert(1)</script><p>正文内容</p></body></html>",
        encoding="utf-8",
    )
    md = dc.convert_file_to_markdown(p)
    assert "标题" in md
    assert "正文内容" in md
    assert "alert(1)" not in md
    assert "color:red" not in md


def test_convert_text_encodings_and_binary_guard(tmp_path):
    utf8_bom = tmp_path / "bom.txt"
    utf8_bom.write_bytes("\ufeff你好 UTF8".encode("utf-8"))
    assert dc.convert_file_to_markdown(utf8_bom) == "你好 UTF8"

    gbk = tmp_path / "gbk.txt"
    gbk.write_bytes("中文GBK编码测试文本，长度足够让探测器稳定识别。".encode("gbk"))
    assert "中文GBK编码测试文本" in dc.convert_file_to_markdown(gbk)

    fake_txt = tmp_path / "fake.txt"
    fake_txt.write_bytes(b"abc\x00def")
    with pytest.raises(dc.UnsupportedFormatError):
        dc.convert_file_to_markdown(fake_txt)


def test_convert_unsupported_and_corrupted(tmp_path):
    unknown = tmp_path / "data.bin"
    unknown.write_bytes(b"\x01\x02\x03")
    with pytest.raises(dc.UnsupportedFormatError):
        dc.convert_file_to_markdown(unknown)

    bad_docx = tmp_path / "bad.docx"
    bad_docx.write_bytes(b"not a zip archive")
    with pytest.raises(zipfile.BadZipFile):
        dc.convert_file_to_markdown(bad_docx)
