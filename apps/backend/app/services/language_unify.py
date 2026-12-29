"""Make a tailored resume one language.

Tailoring touches only some fields (summary, a few bullets, injected keywords), so
when the generator or the keyword-injection pass writes in a different language than
the rest of the resume the result is a French/English mix. This step detects text
blocks that are not in the target language and translates just those with a single
LLM call. It is a no-op (no LLM call) for a resume that is already consistent.
"""

import copy
import json
import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from app.llm import complete_json
from app.prompts.language import detect_language, get_language_name
from app.prompts.language_unify import (
    UNIFY_LANGUAGE_PROMPT,
    UNIFY_LANGUAGE_SYSTEM_PROMPT,
)

logger = logging.getLogger(__name__)

# Too short to detect a language reliably (job titles, tool lists, ...).
_MIN_WORDS_TO_JUDGE = 6
_MAX_ITEMS_PER_CALL = 40
# Reject translations that are wildly shorter/longer than the source.
_MIN_LENGTH_RATIO = 0.3
_MAX_LENGTH_RATIO = 3.0


@dataclass
class TextRef:
    """A text block in the resume and how to write a replacement back."""

    text: str
    setter: Callable[[str], None]


def _as_text(value: Any) -> str | None:
    return value if isinstance(value, str) and value.strip() else None


def _list_refs(container: dict[str, Any], key: str, refs: list[TextRef]) -> None:
    items = container.get(key)
    if not isinstance(items, list):
        return
    for index, value in enumerate(items):
        text = _as_text(value)
        if text is not None:
            refs.append(
                TextRef(text, lambda new, items=items, index=index: items.__setitem__(index, new))
            )


def collect_text_refs(data: dict[str, Any]) -> list[TextRef]:
    """Free-text fields worth language-checking: summary and description bullets."""
    refs: list[TextRef] = []

    summary = _as_text(data.get("summary"))
    if summary is not None:
        refs.append(TextRef(summary, lambda new: data.__setitem__("summary", new)))

    for section in ("workExperience", "personalProjects"):
        entries = data.get(section)
        if isinstance(entries, list):
            for entry in entries:
                if isinstance(entry, dict):
                    _list_refs(entry, "description", refs)

    education = data.get("education")
    if isinstance(education, list):
        for entry in education:
            if isinstance(entry, dict) and _as_text(entry.get("description")):
                refs.append(
                    TextRef(
                        entry["description"],
                        lambda new, entry=entry: entry.__setitem__("description", new),
                    )
                )

    custom = data.get("customSections")
    if isinstance(custom, dict):
        for section in custom.values():
            if not isinstance(section, dict):
                continue
            text = _as_text(section.get("text"))
            if text is not None:
                refs.append(
                    TextRef(text, lambda new, section=section: section.__setitem__("text", new))
                )
            _list_refs(section, "strings", refs)
            items = section.get("items")
            if isinstance(items, list):
                for item in items:
                    if isinstance(item, dict):
                        _list_refs(item, "description", refs)
    return refs


def is_other_language(text: str, target: str) -> bool:
    """True when ``text`` is confidently written in a language other than ``target``."""
    if len(text.split()) < _MIN_WORDS_TO_JUDGE:
        return False
    detected = detect_language(text)
    return detected is not None and detected != target


async def unify_resume_language(
    data: dict[str, Any], target_language: str
) -> tuple[dict[str, Any], list[str]]:
    """Return ``data`` with every text block in ``target_language``.

    Never raises: on any failure the input is returned unchanged with a warning.
    """
    result = copy.deepcopy(data)
    refs = collect_text_refs(result)
    mismatched = [ref for ref in refs if is_other_language(ref.text, target_language)]
    if not mismatched:
        return data, []

    truncated = len(mismatched) > _MAX_ITEMS_PER_CALL
    batch = mismatched[:_MAX_ITEMS_PER_CALL]
    language_name = get_language_name(target_language)
    payload = [{"id": str(i), "text": ref.text} for i, ref in enumerate(batch)]
    prompt = UNIFY_LANGUAGE_PROMPT.format(
        output_language=language_name,
        items_json=json.dumps(payload, ensure_ascii=False, indent=2),
    )
    try:
        response = await complete_json(
            prompt=prompt,
            system_prompt=UNIFY_LANGUAGE_SYSTEM_PROMPT,
            schema_type="keywords",
            max_tokens=4096,
        )
    except Exception as e:
        logger.warning("Language unification failed, keeping mixed text: %s", e)
        return data, ["Could not unify the resume language automatically"]

    translations: dict[str, str] = {}
    for item in response.get("items") or []:
        if isinstance(item, dict) and isinstance(item.get("id"), str):
            text = _as_text(item.get("text"))
            if text is not None:
                translations[item["id"]] = text.strip()

    applied = 0
    for i, ref in enumerate(batch):
        new_text = translations.get(str(i))
        if not new_text:
            continue
        ratio = len(new_text) / max(len(ref.text), 1)
        if not (_MIN_LENGTH_RATIO <= ratio <= _MAX_LENGTH_RATIO):
            logger.warning("Rejected implausible translation (length ratio %.2f)", ratio)
            continue
        ref.setter(new_text)
        applied += 1

    logger.info(
        "Language unification: %d/%d block(s) translated to %s",
        applied,
        len(mismatched),
        target_language,
    )
    warnings: list[str] = []
    if applied:
        warnings.append(
            f"{applied} text block(s) were translated to {language_name} to keep the resume in one language"
        )
    if truncated or applied < len(batch):
        warnings.append("Some text could not be translated; please review the language")
    return (result if applied else data), warnings
