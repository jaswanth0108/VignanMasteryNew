import io
import re
from typing import Any

from django.conf import settings


class MissingDependencyError(Exception):
    """Raised when an optional document-parsing dependency is not installed."""


class OCRDisabledError(Exception):
    """Raised when a scanned PDF is uploaded while ENABLE_OCR is False."""


QUESTION_START_RE = re.compile(
    r"^\s*(?:Q(?:uestion)?\s*#?\s*\d+[\.\)\:]|\d+[\.\)])\s+(.+)$",
    re.IGNORECASE,
)
OPTION_RE = re.compile(
    r"^\s*(?:\(([a-hA-H])\)|([a-hA-H])[\.\)])\s+(.+)$"
)
CODE_FENCE_RE = re.compile(r"```(?:\w+)?\n(.*?)```", re.DOTALL)


def extract_text_from_docx(file_obj) -> str:
    """Extract paragraph and table text from a .docx file using python-docx."""
    try:
        import docx  # type: ignore
    except ImportError as exc:
        raise MissingDependencyError(
            "python-docx is not installed on the server. Install python-docx to parse .docx files."
        ) from exc

    file_obj.seek(0)
    document = docx.Document(io.BytesIO(file_obj.read()))
    lines = [p.text for p in document.paragraphs if p.text and p.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
            if cells:
                lines.append(" | ".join(cells))
    return "\n".join(lines)


def extract_text_from_pdf(file_obj) -> tuple[str, bool]:
    """Extract text from a .pdf using pdfplumber; handle scanned PDFs via ENABLE_OCR."""
    try:
        import pdfplumber  # type: ignore
    except ImportError as exc:
        raise MissingDependencyError(
            "pdfplumber is not installed on the server. Install pdfplumber to parse .pdf files."
        ) from exc

    file_obj.seek(0)
    raw_bytes = file_obj.read()
    pages_text: list[str] = []
    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""
            if text.strip():
                pages_text.append(text)

    combined = "\n".join(pages_text).strip()
    if combined:
        return combined, False

    # No selectable text found -> scanned PDF
    if not getattr(settings, "ENABLE_OCR", False):
        raise OCRDisabledError(
            "Scanned PDF detected (no selectable text), but OCR is disabled behind feature flag ENABLE_OCR."
        )

    # OCR enabled: attempt pytesseract if available
    try:
        import pytesseract  # type: ignore
        from PIL import Image  # type: ignore
    except ImportError as exc:
        raise MissingDependencyError(
            "ENABLE_OCR is True, but pytesseract/Pillow is not installed to run OCR on scanned PDFs."
        ) from exc

    ocr_pages: list[str] = []
    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        for page in pdf.pages:
            pil_img = page.to_image(resolution=200).original
            if isinstance(pil_img, Image.Image):
                text = pytesseract.image_to_string(pil_img) or ""
                if text.strip():
                    ocr_pages.append(text)
    return "\n".join(ocr_pages).strip(), True


def _finalize_candidate(idx: int, title: str, body_lines: list[str], options: list[dict[str, str]]) -> dict[str, Any]:
    raw_body = "\n".join(body_lines).strip()
    code_blocks = [m.strip() for m in CODE_FENCE_RE.findall(raw_body) if m.strip()]
    statement = CODE_FENCE_RE.sub("", raw_body).strip()
    if not statement:
        statement = title

    has_code = bool(code_blocks) or bool(re.search(r"\b(input|output|constraints)\s*:", raw_body, re.IGNORECASE))
    if options:
        qtype = "mcq_single"
    elif has_code:
        qtype = "coding"
    else:
        qtype = "mcq_single"

    return {
        "index": idx,
        "title": title[:255] if title else f"Imported Question {idx + 1}",
        "statement": statement,
        "question_type": qtype,
        "options": options,
        "code_block": "\n\n".join(code_blocks),
        "suggested_marks": 10 if qtype == "coding" else 1,
        "difficulty": "medium",
        "topic": "",
    }


def parse_questions_from_text(text: str) -> list[dict[str, Any]]:
    """Parse extracted document text into candidate question dicts for teacher review."""
    cleaned = (text or "").strip()
    if not cleaned:
        return []

    candidates: list[dict[str, Any]] = []
    current_title: str | None = None
    current_lines: list[str] = []
    current_options: list[dict[str, str]] = []
    in_code_fence = False

    for line in cleaned.splitlines():
        stripped = line.strip()
        if stripped.startswith("```"):
            in_code_fence = not in_code_fence
            if current_title is not None:
                current_lines.append(line)
            continue

        if not in_code_fence:
            q_match = QUESTION_START_RE.match(line)
            if q_match:
                if current_title is not None:
                    candidates.append(
                        _finalize_candidate(len(candidates), current_title, current_lines, current_options)
                    )
                current_title = q_match.group(1).strip()
                current_lines = [current_title]
                current_options = []
                continue

            opt_match = OPTION_RE.match(line)
            if opt_match and current_title is not None:
                opt_id = (opt_match.group(1) or opt_match.group(2)).lower()
                opt_text = opt_match.group(3).strip()
                current_options.append({"id": opt_id, "text": opt_text})
                continue

        if current_title is not None:
            current_lines.append(line)

    if current_title is not None:
        candidates.append(
            _finalize_candidate(len(candidates), current_title, current_lines, current_options)
        )

    if not candidates:
        first_line = cleaned.splitlines()[0].strip()
        candidates.append(
            _finalize_candidate(0, first_line[:255], cleaned.splitlines(), [])
        )

    return candidates
