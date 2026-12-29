"""Revert individual AI tailoring changes the user chose to keep as the original.

The preview/confirm hash gate validates the *full* improved payload. Once that
passes, the changes the user refused are rolled back here, server-side, so the
client can never smuggle arbitrary data past the hash check.

Supported change kinds: summary, string-list fields under ``additional``
(skills, certifications, languages, awards), ``workExperience[i].description``
bullets and ``education[i].description``. Entry-level changes are not revertible.
"""

import copy
import re
from typing import Any

_ADDITIONAL_FIELDS = {
    "additional.technicalSkills",
    "additional.certificationsTraining",
    "additional.languages",
    "additional.awards",
}
_EXPERIENCE_DESC = re.compile(r"^workExperience\[(\d+)\]\.description$")
_EDUCATION_DESC = re.compile(r"^education\[(\d+)\]\.description$")


def _text(item: Any) -> str:
    """Comparable text of a list item (string or object with a name-like key)."""
    if isinstance(item, str):
        return item.strip()
    if isinstance(item, dict):
        for key in ("name", "label", "value"):
            value = item.get(key)
            if isinstance(value, str):
                return value.strip()
    return ""


def is_revertible(field_path: str) -> bool:
    """Whether a change at ``field_path`` can be reverted."""
    return (
        field_path == "summary"
        or field_path in _ADDITIONAL_FIELDS
        or bool(_EXPERIENCE_DESC.match(field_path))
        or bool(_EDUCATION_DESC.match(field_path))
    )


def _revert_string_list(
    target: list[Any],
    original: list[Any],
    change_type: str,
    original_value: str | None,
    new_value: str | None,
    ordered: bool,
) -> None:
    """Undo one added/removed/modified string-list change in place."""
    new_key = (new_value or "").strip().casefold()
    orig_text = (original_value or "").strip()

    def find_new() -> int | None:
        for i, item in enumerate(target):
            if _text(item).casefold() == new_key:
                return i
        return None

    if change_type == "added" and new_key:
        idx = find_new()
        if idx is not None:
            target.pop(idx)
    elif change_type == "removed" and orig_text:
        if any(_text(i).casefold() == orig_text.casefold() for i in target):
            return
        pos = len(target)
        if ordered:
            for i, item in enumerate(original):
                if _text(item) == orig_text:
                    pos = min(i, len(target))
                    break
        target.insert(pos, orig_text)
    elif change_type == "modified" and new_key and orig_text:
        idx = find_new()
        if idx is not None:
            target[idx] = orig_text


def _sync_skill_groups(additional: dict[str, Any]) -> None:
    """Keep ``skillGroups`` (what the resume renders) consistent with ``technicalSkills``.

    Tailoring groups the skills for display, so reverting only the flat list
    would leave the refused skill visible (or the restored one missing).
    """
    groups = additional.get("skillGroups")
    if not isinstance(groups, list) or not groups:
        return
    flat = [s for s in (additional.get("technicalSkills") or []) if isinstance(s, str)]
    allowed = {s.strip().casefold() for s in flat}
    grouped: set[str] = set()
    synced: list[dict[str, Any]] = []
    for group in groups:
        if not isinstance(group, dict):
            continue
        kept = [
            s
            for s in (group.get("skills") or [])
            if isinstance(s, str) and s.strip().casefold() in allowed
        ]
        grouped.update(s.strip().casefold() for s in kept)
        if kept:
            synced.append({**group, "skills": kept})
    missing = [s for s in flat if s.strip().casefold() not in grouped]
    if missing:
        other = next((g for g in synced if g.get("name") == "Other"), None)
        if other:
            other["skills"] = [*other["skills"], *missing]
        else:
            synced.append({"name": "Other", "skills": missing})
    additional["skillGroups"] = synced


def revert_rejected_changes(
    original: dict[str, Any] | None,
    improved: dict[str, Any],
    rejected: list[dict[str, Any]],
) -> dict[str, Any]:
    """Return a copy of ``improved`` with the ``rejected`` changes rolled back."""
    result = copy.deepcopy(improved)
    if not original or not rejected:
        return result

    for change in rejected:
        path = str(change.get("field_path", ""))
        ctype = str(change.get("change_type", ""))
        old = change.get("original_value")
        new = change.get("new_value")

        if path == "summary":
            result["summary"] = original.get("summary") or ""
            continue

        if path in _ADDITIONAL_FIELDS:
            key = path.split(".", 1)[1]
            additional = result.setdefault("additional", {})
            target = additional.get(key)
            if not isinstance(target, list):
                target = []
                additional[key] = target
            orig_list = (original.get("additional") or {}).get(key) or []
            _revert_string_list(target, orig_list, ctype, old, new, ordered=False)
            if key == "technicalSkills":
                _sync_skill_groups(additional)
            continue

        match = _EXPERIENCE_DESC.match(path)
        if match:
            idx = int(match.group(1))
            experiences = result.get("workExperience") or []
            if idx >= len(experiences) or not isinstance(experiences[idx], dict):
                continue
            target = experiences[idx].get("description")
            if not isinstance(target, list):
                target = []
                experiences[idx]["description"] = target
            orig_entries = original.get("workExperience") or []
            orig_list = (
                (orig_entries[idx].get("description") or [])
                if idx < len(orig_entries) and isinstance(orig_entries[idx], dict)
                else []
            )
            _revert_string_list(target, orig_list, ctype, old, new, ordered=True)
            continue

        match = _EDUCATION_DESC.match(path)
        if match:
            idx = int(match.group(1))
            education = result.get("education") or []
            orig_edu = original.get("education") or []
            if idx >= len(education) or not isinstance(education[idx], dict):
                continue
            orig_desc = (
                orig_edu[idx].get("description")
                if idx < len(orig_edu) and isinstance(orig_edu[idx], dict)
                else None
            )
            education[idx]["description"] = orig_desc or ""

    return result
