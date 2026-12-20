"""轻量本地文档 → Markdown 转换器（按后缀确定性分发）。

取代重型的 markitdown（避免拖入 magika + onnxruntime + numpy + pandas，约 30MB zlib）。
仅依赖轻量库：mammoth / pdfminer.six / openpyxl / xlrd / python-pptx /
beautifulsoup4 / markdownify / charset-normalizer。
"""

from __future__ import annotations

from pathlib import Path

_MAX_EXCEL_ROWS = 10_000
_TEXT_SUFFIXES = frozenset({
    ".txt", ".md", ".markdown", ".rst", ".csv", ".tsv",
    ".json", ".jsonl", ".yaml", ".yml", ".xml", ".toml",
    ".ini", ".cfg", ".conf", ".log", ".ics", ".env",
    ".sql", ".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
    ".css", ".scss", ".less", ".sh", ".bash", ".zsh", ".bat", ".ps1",
    ".rs", ".go", ".java", ".kt", ".c", ".cc", ".cpp", ".h", ".hpp",
    ".rb", ".php", ".swift", ".dart", ".lua", ".r",
})


class UnsupportedFormatError(Exception):
    """暂不支持的文件后缀或伪装为文本的二进制文件。"""


def _escape_md_cell(value: object) -> str:
    if value is None:
        return ""
    text = str(value).replace("\r\n", "\n").replace("\r", "\n").replace("\n", " ")
    return text.replace("|", "\\|").strip()


def _rows_to_markdown_table(rows: list[list[str]]) -> str:
    non_empty = [r for r in rows if any(cell for cell in r)]
    if not non_empty:
        return ""
    width = max(len(r) for r in non_empty)
    padded = [r + [""] * (width - len(r)) for r in non_empty]
    header = "| " + " | ".join(padded[0]) + " |"
    sep = "| " + " | ".join(["---"] * width) + " |"
    body = ["| " + " | ".join(r) + " |" for r in padded[1:]]
    return "\n".join([header, sep, *body])


def _read_text_bytes(raw: bytes) -> str:
    if b"\x00" in raw:
        raise UnsupportedFormatError("检测到二进制内容，暂不支持读取")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    from charset_normalizer import from_bytes

    match = from_bytes(raw).best()
    if match is not None:
        return str(match)
    return raw.decode("utf-8", errors="replace")


def _convert_docx(path: Path) -> str:
    import mammoth
    from markdownify import markdownify as md

    def _drop_image(_image):
        # 剥离 mammoth 默认输出的 data:image/...;base64,...，防止大图片撑爆 LLM 上下文
        return {"src": "", "alt": "[图片]"}

    with path.open("rb") as f:
        result = mammoth.convert_to_html(
            f, convert_image=mammoth.images.img_element(_drop_image)
        )
    return md(result.value, heading_style="ATX").strip()


def _convert_pdf(path: Path) -> str:
    from pdfminer.high_level import extract_text

    return (extract_text(str(path)) or "").strip()


def _convert_xlsx(path: Path) -> str:
    import openpyxl

    wb = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
    try:
        sections: list[str] = []
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            rows: list[list[str]] = []
            truncated = False
            for idx, row in enumerate(ws.iter_rows(values_only=True)):
                if idx >= _MAX_EXCEL_ROWS:
                    truncated = True
                    break
                rows.append([_escape_md_cell(c) for c in row])
            table = _rows_to_markdown_table(rows)
            if not table:
                continue
            section = f"## {sheet_name}\n\n{table}"
            if truncated:
                section += f"\n\n*（仅展示前 {_MAX_EXCEL_ROWS} 行）*"
            sections.append(section)
        return "\n\n".join(sections)
    finally:
        wb.close()


def _convert_xls(path: Path) -> str:
    import xlrd

    book = xlrd.open_workbook(str(path))
    sections: list[str] = []
    for sheet_idx in range(book.nsheets):
        sheet = book.sheet_by_index(sheet_idx)
        limit = min(sheet.nrows, _MAX_EXCEL_ROWS)
        rows = [
            [_escape_md_cell(sheet.cell_value(r, c)) for c in range(sheet.ncols)]
            for r in range(limit)
        ]
        table = _rows_to_markdown_table(rows)
        if not table:
            continue
        section = f"## {sheet.name}\n\n{table}"
        if sheet.nrows > _MAX_EXCEL_ROWS:
            section += f"\n\n*（仅展示前 {_MAX_EXCEL_ROWS} 行）*"
        sections.append(section)
    return "\n\n".join(sections)


def _convert_pptx(path: Path) -> str:
    from pptx import Presentation

    prs = Presentation(str(path))
    slides_md: list[str] = []
    for idx, slide in enumerate(prs.slides, start=1):
        lines: list[str] = [f"## Slide {idx}"]
        for shape in slide.shapes:
            if shape.has_text_frame:
                text = shape.text_frame.text.strip()
                if text:
                    lines.append(text)
            if shape.has_table:
                rows = [
                    [_escape_md_cell(cell.text) for cell in row.cells]
                    for row in shape.table.rows
                ]
                table = _rows_to_markdown_table(rows)
                if table:
                    lines.append(table)
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                lines.append(f"\n> 备注：{notes}")
        slides_md.append("\n\n".join(lines))
    return "\n\n---\n\n".join(slides_md)


def _convert_html(path: Path) -> str:
    from bs4 import BeautifulSoup
    from markdownify import markdownify as md

    html = _read_text_bytes(path.read_bytes())
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    return md(str(soup), heading_style="ATX").strip()


def convert_file_to_markdown(path: Path | str) -> str:
    """按后缀将单个本地文件转为 Markdown 文本。"""
    target = Path(path)
    ext = target.suffix.lower()
    if ext == ".docx":
        return _convert_docx(target)
    if ext == ".pdf":
        return _convert_pdf(target)
    if ext == ".xlsx":
        return _convert_xlsx(target)
    if ext == ".xls":
        return _convert_xls(target)
    if ext == ".pptx":
        return _convert_pptx(target)
    if ext in (".html", ".htm"):
        return _convert_html(target)
    if ext in _TEXT_SUFFIXES:
        return _read_text_bytes(target.read_bytes())
    raise UnsupportedFormatError(f"暂不支持的文件后缀：{ext or '无后缀'}")
