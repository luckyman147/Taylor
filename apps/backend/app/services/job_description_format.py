"""Turn noisy OCR text from a job-posting image into an organized job description.

OCR runs in the browser; this step only needs a plain-text LLM, so it works with
every configured provider (no vision support required).
"""

import logging
import re

from app import llm_cache
from app.llm import complete
from app.prompts.templates import (
    FORMAT_JOB_DESCRIPTION_PROMPT,
    FORMAT_JOB_DESCRIPTION_SYSTEM_PROMPT,
    NO_JOB_DESCRIPTION_MARKER,
)
from app.services.improver import _sanitize_user_input

logger = logging.getLogger(__name__)

MAX_OCR_CHARS = 20_000
MIN_OCR_CHARS = 20

_FENCE_RE = re.compile(r"^```[a-zA-Z]*\s*\n?|\n?```\s*$")


class JobDescriptionFormatError(ValueError):
    """Raised for input that cannot become a job description (client error)."""


def _clean_output(text: str) -> str:
    """Strip code fences / stray markers and normalize blank lines."""
    cleaned = _FENCE_RE.sub("", text.strip()).strip()
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned


async def format_job_description(raw_text: str) -> str:
    """Return an organized job description built from raw OCR ``raw_text``.

    Raises:
        JobDescriptionFormatError: input is empty/too short/too long, or the text
            is not a job posting.
    """
    text = (raw_text or "").strip()
    if len(text) < MIN_OCR_CHARS:
        raise JobDescriptionFormatError("Not enough text was found in the image.")
    if len(text) > MAX_OCR_CHARS:
        raise JobDescriptionFormatError("The extracted text is too long.")

    # OCR text is untrusted (it comes from an arbitrary image): neutralize
    # prompt-injection patterns before it reaches the prompt.
    prompt = FORMAT_JOB_DESCRIPTION_PROMPT.format(ocr_text=_sanitize_user_input(text))

    async def _run() -> str:
        return await complete(
            prompt=prompt,
            system_prompt=FORMAT_JOB_DESCRIPTION_SYSTEM_PROMPT,
            max_tokens=4096,
            temperature=0.1,
            allow_reasoning_fallback=False,
        )

    output = await llm_cache.get_or_compute(
        llm_cache.make_key("format_job_description", prompt), _run
    )
    cleaned = _clean_output(output)
    if not cleaned or NO_JOB_DESCRIPTION_MARKER in cleaned:
        raise JobDescriptionFormatError("No job description was found in the image.")
    return cleaned
