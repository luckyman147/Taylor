"""Pure resume translation: same content, another language.

Only human-readable text is sent to the LLM (as a flat id -> text map) and
written back into the original structure, so ids, dates' structure, links,
ordering and every other field are preserved byte for byte. Nothing is
rewritten, tailored or improved - the prompt demands a faithful translation.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from app.llm import complete_json
from app.prompts import get_language_name

logger = logging.getLogger(__name__)

# Strings per LLM call; keeps each response well under the token limit.
_CHUNK_SIZE = 25
_MAX_CONCURRENCY = 5

# (container, key) pairs: container[key] is a translatable string.
_Slot = tuple[Any, Any]

_SYSTEM_PROMPT = """You are a professional translator for resumes/CVs.
Translate every value of the given JSON object into {language}.

Rules:
- Translate faithfully and completely. Do NOT rewrite, improve, shorten, expand,
  reorder, add or remove anything. Keep the same meaning, tone and level of detail.
- Keep the same keys exactly. Return ONLY a JSON object with the same keys.
- Section headings and job titles must be translated to their natural, standard
  equivalent in {language} (e.g. "Experience", "Education", "Skills", "Summary").
- Do NOT translate: person names, company names, school/university names,
  product, tool, framework and programming-language names, acronyms,
  URLs, e-mails, numbers.
- Translate month names and words such as "Present"/"Current" in date ranges,
  keeping the same format.
- Keep any markdown, bullets, line breaks and punctuation style unchanged.
- If a value is already in {language}, return it unchanged.
"""


def _is_text(value: Any) -> bool:
    return isinstance(value, str) and any(ch.isalpha() for ch in value)


def _add(slots: list[_Slot], container: Any, key: Any) -> None:
    try:
        value = container[key]
    except (KeyError, IndexError, TypeError):
        return
    if _is_text(value):
        slots.append((container, key))


def _add_list(slots: list[_Slot], container: Any, key: str) -> None:
    items = container.get(key) if isinstance(container, dict) else None
    if isinstance(items, list):
        for i in range(len(items)):
            _add(slots, items, i)


def collect_slots(data: dict[str, Any]) -> list[_Slot]:
    """Locate every translatable string inside a dumped ``ResumeData``."""
    slots: list[_Slot] = []

    _add(slots, data.get("personalInfo", {}), "title")
    _add(slots, data.get("personalInfo", {}), "location")
    _add(slots, data, "summary")

    for exp in data.get("workExperience") or []:
        for key in ("title", "location", "years"):
            _add(slots, exp, key)
        _add_list(slots, exp, "description")

    for edu in data.get("education") or []:
        for key in ("degree", "years", "description"):
            _add(slots, edu, key)

    for proj in data.get("personalProjects") or []:
        for key in ("role", "years"):
            _add(slots, proj, key)
        _add_list(slots, proj, "description")

    additional = data.get("additional") or {}
    for key in ("languages", "certificationsTraining", "awards"):
        _add_list(slots, additional, key)
    for group in additional.get("skillGroups") or []:
        _add(slots, group, "name")

    for meta in data.get("sectionMeta") or []:
        _add(slots, meta, "displayName")

    for section in (data.get("customSections") or {}).values():
        _add_list(slots, section, "strings")
        _add(slots, section, "text")
        for item in section.get("items") or []:
            for key in ("title", "subtitle", "location", "years"):
                _add(slots, item, key)
            _add_list(slots, item, "description")

    return slots


async def _translate_chunk(chunk: dict[str, str], language: str) -> dict[str, str]:
    result = await complete_json(
        prompt=(
            "Translate every value of this JSON object. Return the same keys.\n\n"
            + _dumps(chunk)
        ),
        system_prompt=_SYSTEM_PROMPT.format(language=language),
        max_tokens=4096,
        schema_type="translation",
        temperature=0.0,
        metadata={"feature": "translate_resume"},
    )
    return {
        k: v for k, v in result.items() if k in chunk and isinstance(v, str) and v.strip()
    }


def _dumps(value: Any) -> str:
    import json

    return json.dumps(value, ensure_ascii=False)


ProgressCallback = Callable[[int, int], Awaitable[None]]


async def translate_resume(
    data: dict[str, Any],
    target_language: str,
    on_progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Return a copy of ``data`` with all human-readable text translated.

    ``on_progress(done_chunks, total_chunks)`` is awaited as each chunk finishes.
    """
    import copy

    language = get_language_name(target_language)
    result = copy.deepcopy(data)
    slots = collect_slots(result)
    if not slots:
        return result

    texts = {str(i): container[key] for i, (container, key) in enumerate(slots)}
    ids = list(texts)
    chunks = [
        {i: texts[i] for i in ids[n : n + _CHUNK_SIZE]}
        for n in range(0, len(ids), _CHUNK_SIZE)
    ]

    sem = asyncio.Semaphore(_MAX_CONCURRENCY)

    translated: dict[str, str] = {}
    done = 0
    if on_progress:
        await on_progress(0, len(chunks))

    async def run(chunk: dict[str, str]) -> None:
        nonlocal done
        async with sem:
            translated.update(await _translate_chunk(chunk, language))
        done += 1
        if on_progress:
            await on_progress(done, len(chunks))

    await asyncio.gather(*(run(c) for c in chunks))

    missing = len(texts) - len(translated)
    if missing:
        logger.warning("Translation left %d/%d strings untranslated", missing, len(texts))

    for i, (container, key) in enumerate(slots):
        new = translated.get(str(i))
        if new is not None:
            container[key] = new
    return result
