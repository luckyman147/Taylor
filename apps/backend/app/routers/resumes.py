"""Resume management endpoints."""

import asyncio
import copy
import hashlib
import json
import logging
import re
import time
import unicodedata
from collections.abc import Awaitable
from pathlib import Path
from typing import Any, NoReturn
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, ValidationError

from app.llm import is_transient_llm_error
from app.config_cache import get_content_language, load_config as _load_config
from app.database import db
from app.pdf import render_resume_pdf, PDFRenderError
from app.config import settings

logger = logging.getLogger(__name__)
from app.schemas import (
    ATSScore,
    ATSSubScores,
    BatchUploadResultItem,
    GenerateContentRequest,
    GenerateContentResponse,
    GenerateInterviewPrepResponse,
    ImproveResumeConfirmRequest,
    ImproveResumeRequest,
    ImproveResumeResponse,
    ImproveResumeData,
    InterviewPrepData,
    ProjectSuggestion,
    ProjectSuggestionsData,
    ProjectSuggestionsResponse,
    RefinementStats,
    ResumeDiffSummary,
    ResumeFieldDiff,
    ResumeData,
    ResumeFetchData,
    ResumeFetchResponse,
    ResumeListResponse,
    ResumeSummary,
    ResumeUploadResponse,
    RawResume,
    SaveAsMasterResponse,
    CoverLetterSettings,
    CoverLetterSettingsUpdateRequest,
    CoverLetterSettingsUpdateResponse,
    TemplateSettingsUpdateRequest,
    TemplateSettingsUpdateResponse,
    UpdateCoverLetterRequest,
    UpdateOutreachMessageRequest,
    UpdateTitleRequest,
    normalize_resume_data,
)
from app.services.parser import parse_document, parse_resume_to_json, restore_dates_from_markdown
from app.services.improver import (
    MONTH_PATTERN,
    apply_diffs,
    extract_job_keywords,
    generate_improvements,
    generate_skill_target_plan,
    generate_resume_diffs,
    improve_resume,
    verify_skill_target_plan,
    verify_diff_result,
    _prepare_keywords_for_prompt,
)
from app.services.diff_revert import revert_rejected_changes
from app.services.mcp.github import get_matched_repos_for_job
from app.services.refiner import (
    refine_resume,
    calculate_keyword_match,
    _restore_missing_projects,
    _restore_missing_work_experience,
)
from app.services.ats import compute_ats_score
from app.schemas.refinement import RefinementConfig
from app.services.cover_letter import (
    build_fallback_resume_title,
    generate_cover_letter,
    generate_general_cover_letter,
    generate_outreach_message,
    generate_resume_title,
    strip_ats_analysis,
)
from app.services.interview_prep import generate_interview_prep
from app.services.matched_projects import (
    merge_matched_projects,
    suggest_matched_projects,
)
from app.services.skill_presentation import trim_and_group_skills
from app.services.language_unify import collect_text_refs, unify_resume_language
from app.prompts.language import resolve_tailoring_language
from app.services.career_graph import fulfill_profile_from_resume
from app.prompts import (
    DEFAULT_IMPROVE_PROMPT_ID,
    IMPROVE_PROMPT_OPTIONS,
    resolve_correspondence_language,
)


def _tailored_filename(parent_filename: str | None) -> str:
    """Derive a tailored-resume filename from its parent, prefixing once.

    Re-tailoring an already-tailored resume must not compound the prefix
    (``tailored_tailored_...``); any existing ``tailored_`` prefixes are
    stripped before exactly one is re-added.
    """
    name = (parent_filename or "").strip() or "resume"
    while name.startswith("tailored_"):
        name = name[len("tailored_") :]
    return f"tailored_{name}"


async def _auto_create_tracker_application(
    *,
    job_id: str,
    tailored_resume_id: str,
    master_resume_id: str,
    job: dict[str, Any] | None,
    title: str | None,
) -> None:
    """Best-effort: drop an ``applied`` card on the tracker after a tailoring.

    Company/role come from the cached job (zero extra LLM call). Wrapped so a
    tracker failure can never break the tailoring flow.
    """
    try:
        job_kw = (job or {}).get("job_keywords") or {}
        company = (job or {}).get("company") or job_kw.get("company") or ""
        # Prefer the parsed job role: the generated title embeds the candidate
        # name ("Mohamed - Engineer @ Co") and must not pollute the role field.
        role = (job or {}).get("role") or job_kw.get("role") or title or ""
        await db.create_application(
            job_id=job_id,
            resume_id=tailored_resume_id,
            master_resume_id=master_resume_id,
            status="applied",
            company=company,
            role=role,
        )
    except Exception as e:  # noqa: BLE001 - tracker is non-critical
        logger.warning("Failed to auto-create tracker application: %s", e)


def _get_default_prompt_id() -> str:
    """Get configured default prompt id from config file."""
    config = _load_config()
    option_ids = {option["id"] for option in IMPROVE_PROMPT_OPTIONS}
    prompt_id = config.get("default_prompt_id", DEFAULT_IMPROVE_PROMPT_ID)
    return prompt_id if prompt_id in option_ids else DEFAULT_IMPROVE_PROMPT_ID


def _hash_job_content(content: str) -> str:
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def _normalize_payload(value: Any) -> Any:
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value)
    if isinstance(value, list):
        return [_normalize_payload(item) for item in value]
    if isinstance(value, dict):
        normalized: dict[Any, Any] = {}
        for key, val in value.items():
            normalized_key = (
                unicodedata.normalize("NFC", key) if isinstance(key, str) else key
            )
            normalized[normalized_key] = _normalize_payload(val)
        return normalized
    return value


def _serialize_interview_prep(interview_prep: InterviewPrepData | None) -> str | None:
    if interview_prep is None:
        return None
    return json.dumps(interview_prep.model_dump(mode="json"), ensure_ascii=False)


def _parse_interview_prep(
    raw: Any,
    *,
    resume_id: str | None = None,
) -> InterviewPrepData | None:
    if raw in (None, ""):
        return None
    try:
        payload = json.loads(raw) if isinstance(raw, str) else raw
        return InterviewPrepData.model_validate(payload)
    except (TypeError, json.JSONDecodeError, ValidationError, ValueError) as e:
        logger.warning(
            "Invalid interview_prep payload for resume %s: %s",
            resume_id or "<unknown>",
            e,
        )
        return None


def _hash_improved_data(data: dict[str, Any]) -> str:
    """Hash canonicalized improved data for preview/confirm validation.

    Canonicalize through ``ResumeData`` first so a payload that merely omits
    optional fields (which the schema defaults) hashes identically to its
    schema-complete form. Without this, ``improve/preview`` (which hashes the
    raw ``improved_data`` dict) and ``improve/confirm`` (which hashes the
    ``ResumeData`` round-trip, ``request.improved_data.model_dump()``) disagree
    for any stored resume whose ``processed_data`` is not schema-complete, and a
    valid tailoring is rejected with 400 ("preview hash mismatch").
    """
    try:
        canonical: dict[str, Any] = ResumeData.model_validate(data).model_dump()
    except ValidationError:
        canonical = data  # not a full resume payload; hash as-is
    normalized = _normalize_payload(canonical)
    serialized = json.dumps(
        normalized,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,  # Preserve original behavior for hash stability
        default=str,  # Handle non-serializable types gracefully
    )
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _normalize_personal_info_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value).strip()
    if isinstance(value, (int, float, bool)):
        return str(value)
    normalized = _normalize_payload(value)
    return json.dumps(
        normalized, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )


def _raise_improve_error(
    action: str,
    stage: str,
    error: Exception,
    detail: str,
) -> NoReturn:
    logger.error("Resume %s failed during %s: %s", action, stage, error)
    raise HTTPException(status_code=500, detail=detail)


def _resolve_tailoring_language(resume: dict[str, Any], job: dict[str, Any]) -> str:
    """One language for the whole tailored resume (setting > resume's own > JD > en)."""
    data = _get_original_resume_data(resume)
    sample = " ".join(ref.text for ref in collect_text_refs(copy.deepcopy(data))) if data else ""
    if not sample:
        sample = str(resume.get("original_markdown") or resume.get("content") or "")[:4000]
    return resolve_tailoring_language(sample, str(job.get("content") or ""))


def _get_original_resume_data(resume: dict[str, Any]) -> dict[str, Any] | None:
    original_data = resume.get("processed_data")
    if not original_data and resume.get("content_type") == "json":
        try:
            original_data = json.loads(resume["content"])
        except json.JSONDecodeError as e:
            logger.warning("Skipping resume diff due to JSON parse failure: %s", e)
    return original_data


def _get_original_markdown(resume: dict[str, Any]) -> str | None:
    """Get the original markdown content from a resume.

    Checks ``original_markdown`` first (persisted at upload), then
    falls back to ``content`` if it's still in markdown format.
    """
    md = resume.get("original_markdown")
    if md and isinstance(md, str):
        return md
    if resume.get("content_type") == "md":
        content = resume.get("content", "")
        if content and isinstance(content, str):
            return content
    return None


def _has_month(date_str: str) -> bool:
    """Return True if the date string contains a month name."""
    return bool(MONTH_PATTERN.search(date_str))


def _restore_original_dates(
    original_data: dict[str, Any] | None,
    improved_data: dict[str, Any],
) -> dict[str, Any]:
    """Restore original date/years values that the LLM may have truncated.

    Compares each entry's ``years`` field in the tailored resume against
    the corresponding entry in the original.  If the original has more
    date precision (e.g. includes a month) and the tailored version lost
    it, the original value is restored.
    """
    if not original_data:
        return improved_data

    result = copy.deepcopy(improved_data)

    for section_key in ("workExperience", "education", "personalProjects"):
        orig_entries = original_data.get(section_key, [])
        result_entries = result.get(section_key, [])
        for idx, orig_entry in enumerate(orig_entries):
            if idx >= len(result_entries):
                break
            if not isinstance(orig_entry, dict) or not isinstance(result_entries[idx], dict):
                continue
            orig_years = orig_entry.get("years", "")
            result_years = result_entries[idx].get("years", "")
            if (
                isinstance(orig_years, str)
                and isinstance(result_years, str)
                and orig_years
                and orig_years != result_years
                and _has_month(orig_years)
                and not _has_month(result_years)
            ):
                logger.info(
                    "Restoring date in %s[%d]: %r → %r",
                    section_key,
                    idx,
                    result_years,
                    orig_years,
                )
                result_entries[idx]["years"] = orig_years

    # Custom sections (itemList)
    orig_custom = original_data.get("customSections", {})
    result_custom = result.get("customSections", {})
    if isinstance(orig_custom, dict) and isinstance(result_custom, dict):
        for section_key, orig_section in orig_custom.items():
            if not isinstance(orig_section, dict):
                continue
            result_section = result_custom.get(section_key)
            if not isinstance(result_section, dict):
                continue
            if orig_section.get("sectionType") != "itemList":
                continue
            orig_items = orig_section.get("items", [])
            result_items = result_section.get("items", [])
            for idx, orig_item in enumerate(orig_items):
                if idx >= len(result_items):
                    break
                if not isinstance(orig_item, dict) or not isinstance(result_items[idx], dict):
                    continue
                orig_years = orig_item.get("years", "")
                result_years = result_items[idx].get("years", "")
                if (
                    isinstance(orig_years, str)
                    and isinstance(result_years, str)
                    and orig_years
                    and orig_years != result_years
                    and _has_month(orig_years)
                    and not _has_month(result_years)
                ):
                    result_items[idx]["years"] = orig_years

    return result


def _preserve_projects(
    original_data: dict[str, Any] | None,
    improved_data: dict[str, Any],
) -> dict[str, Any]:
    """Restore the original Projects section exactly.

    Used when the user explicitly asked to keep their current projects: the
    matched-project merge is skipped and any project edits made by the diff
    generator, keyword injection, or refinement are reverted. Returns the
    input unchanged when structured resume data is unavailable.
    """
    if not original_data:
        return improved_data

    original_projects = original_data.get("personalProjects")
    if not isinstance(original_projects, list):
        original_projects = []

    result = copy.deepcopy(improved_data)
    result["personalProjects"] = copy.deepcopy(original_projects)
    return result


def _preserve_original_skills(
    original_data: dict[str, Any] | None,
    improved_data: dict[str, Any],
) -> dict[str, Any]:
    """Restore any skills, certs, languages, or awards dropped by the LLM.

    This is a hard safety net: regardless of what the LLM returns, no
    original item from these lists is ever lost.  Dropped items are
    appended at the end of the improved list.
    """
    if not original_data:
        return improved_data

    result = copy.deepcopy(improved_data)

    orig_additional = original_data.get("additional", {})
    if not isinstance(orig_additional, dict):
        return result
    result_additional = result.setdefault("additional", {})

    list_fields = [
        "technicalSkills",
        "certificationsTraining",
        "languages",
        "awards",
    ]
    for field in list_fields:
        orig_items = orig_additional.get(field, [])
        if not isinstance(orig_items, list) or not orig_items:
            continue
        current_items = result_additional.get(field, [])
        if not isinstance(current_items, list):
            current_items = []

        # Build a case-insensitive index of what the LLM kept
        current_lower = {
            item.casefold() for item in current_items if isinstance(item, str)
        }

        # Append any originals that were dropped
        restored = 0
        for item in orig_items:
            if isinstance(item, str) and item.casefold() not in current_lower:
                current_items.append(item)
                current_lower.add(item.casefold())
                restored += 1

        if restored:
            logger.info("Restored %d dropped items in additional.%s", restored, field)
        result_additional[field] = current_items

    return result


def _protect_custom_sections(
    original_data: dict[str, Any] | None,
    improved_data: dict[str, Any],
) -> dict[str, Any]:
    """Protect custom sections from LLM hallucination.

    - If an item originally had description: [], revert any fabricated descriptions.
    - If the LLM added items that weren't in the original, remove them.
    """
    if not original_data:
        return improved_data

    orig_custom = original_data.get("customSections")
    if not isinstance(orig_custom, dict) or not orig_custom:
        return improved_data

    result = copy.deepcopy(improved_data)
    result_custom = result.get("customSections")
    if not isinstance(result_custom, dict):
        return result

    for section_key, orig_section in orig_custom.items():
        if not isinstance(orig_section, dict):
            continue
        result_section = result_custom.get(section_key)
        if not isinstance(result_section, dict):
            # Section was removed by LLM — restore original
            result_custom[section_key] = copy.deepcopy(orig_section)
            logger.info("Restored missing custom section: %s", section_key)
            continue

        section_type = orig_section.get("sectionType", "")
        if section_type == "itemList":
            orig_items = orig_section.get("items", [])
            result_items = result_section.get("items", [])
            if not isinstance(orig_items, list) or not isinstance(result_items, list):
                continue

            # Trim any items the LLM added beyond the original count
            if len(result_items) > len(orig_items):
                logger.info(
                    "Trimming %d hallucinated items from customSections.%s",
                    len(result_items) - len(orig_items),
                    section_key,
                )
                result_items = result_items[: len(orig_items)]

            # Revert fabricated descriptions on items that had empty descriptions
            for idx, orig_item in enumerate(orig_items):
                if idx >= len(result_items):
                    break
                if not isinstance(orig_item, dict):
                    continue
                orig_desc = orig_item.get("description")
                if isinstance(orig_desc, list) and len(orig_desc) == 0:
                    result_desc = result_items[idx].get("description")
                    if isinstance(result_desc, list) and len(result_desc) > 0:
                        logger.info(
                            "Reverted fabricated description on customSections.%s.items[%d]",
                            section_key,
                            idx,
                        )
                        result_items[idx]["description"] = []

            result_section["items"] = result_items

    result["customSections"] = result_custom
    return result


def _preserve_personal_info(
    original_data: dict[str, Any] | None,
    improved_data: dict[str, Any],
) -> tuple[dict[str, Any], list[str]]:
    """Preserve personal info from original, return warnings if unable.

    Uses deep copy to prevent mutation of original data.
    """
    warnings: list[str] = []

    if not original_data:
        warnings.append(
            "Original resume data unavailable - personal info may be AI-generated"
        )
        return improved_data, warnings

    original_info = original_data.get("personalInfo")
    if not isinstance(original_info, dict):
        warnings.append("Original personal info missing or invalid")
        return improved_data, warnings

    # SVC-001: Use deep copy to prevent any mutation of original data
    result = copy.deepcopy(improved_data)
    result["personalInfo"] = copy.deepcopy(original_info)
    return result, warnings


def _build_ats_score(
    improved_data: dict[str, Any],
    job_keywords: dict[str, Any],
    refinement_result: Any,
    refinement_successful: bool,
) -> ATSScore | None:
    """Build ATSScore from refinement result and resume data."""
    try:
        kw_analysis = (
            refinement_result.keyword_analysis
            if refinement_successful and refinement_result is not None
            else None
        )
        final_match = (
            refinement_result.final_match_percentage
            if refinement_successful and refinement_result is not None
            else calculate_keyword_match(improved_data, job_keywords)
        )
        ats_raw = compute_ats_score(
            refined_resume=improved_data,
            job_keywords=job_keywords,
            keyword_match_percentage=final_match,
            missing_keywords=kw_analysis.non_injectable_keywords if kw_analysis else [],
            injectable_keywords=kw_analysis.injectable_keywords if kw_analysis else [],
        )
        return ATSScore(
            overall_score=ats_raw["overall_score"],
            sub_scores=ATSSubScores(**ats_raw["sub_scores"]),
            missing_keywords=ats_raw["missing_keywords"],
            injectable_keywords=ats_raw["injectable_keywords"],
            recommendations=ats_raw["recommendations"],
        )
    except Exception as e:
        logger.warning("ATS score computation failed", exc_info=True)
        return None


def _calculate_diff_from_resume(
    resume: dict[str, Any],
    improved_data: dict[str, Any],
) -> tuple[ResumeDiffSummary | None, list[ResumeFieldDiff] | None, str | None]:
    """Calculate resume diffs when structured data is available.

    Returns (summary, changes, error_reason). Error reason is None on success,
    or a string describing why diff calculation failed.
    """
    original_data = _get_original_resume_data(resume)
    if not original_data:
        return None, None, "original_data_missing"
    from app.services.improver import calculate_resume_diff

    try:
        summary, changes = calculate_resume_diff(original_data, improved_data)
        return summary, changes, None
    except Exception as e:
        logger.warning("Skipping resume diff due to calculation failure: %s", e)
        return None, None, f"calculation_error: {str(e)}"


def _validate_confirm_payload(
    original_data: dict[str, Any] | None,
    improved_data: dict[str, Any],
) -> None:
    if not original_data:
        logger.warning(
            "Skipping confirm payload validation; structured resume data unavailable."
        )
        return
    original_info = original_data.get("personalInfo")
    improved_info = improved_data.get("personalInfo")
    # JSON-008: Explicit null checks with clear error messages
    if original_info is None:
        raise ValueError("Original resume missing personalInfo")
    if improved_info is None:
        raise ValueError("Improved resume missing personalInfo")
    if not isinstance(original_info, dict):
        raise ValueError(
            f"Original personalInfo is not a dict: {type(original_info).__name__}"
        )
    if not isinstance(improved_info, dict):
        raise ValueError(
            f"Improved personalInfo is not a dict: {type(improved_info).__name__}"
        )
    # contactDisplay is a builder-only display preference the LLM never touches;
    # stored (LLM-parsed) resumes lack it while the preview echo carries the
    # schema default `{}`, so exclude it from the identity comparison.
    fields = (set(original_info.keys()) | set(improved_info.keys())) - {"contactDisplay"}
    mismatches = [
        field
        for field in sorted(fields)
        if _normalize_personal_info_value(original_info.get(field))
        != _normalize_personal_info_value(improved_info.get(field))
    ]
    if mismatches:
        raise ValueError(f"personalInfo fields changed: {', '.join(mismatches)}")


def _job_identity(
    job: dict[str, Any],
    job_keywords: dict[str, Any] | None = None,
) -> tuple[str | None, str | None, dict[str, Any] | None]:
    """Return (company, role, keywords) from a job record for generation prompts."""
    keywords = job_keywords or job.get("job_keywords") or {}
    if not isinstance(keywords, dict):
        keywords = {}
    company = job.get("company") or keywords.get("company")
    role = job.get("role") or keywords.get("role")
    company_name = (
        company.strip() if isinstance(company, str) and company.strip() else None
    )
    job_title = role.strip() if isinstance(role, str) and role.strip() else None
    return company_name, job_title, keywords or None


async def _generate_auxiliary_messages(
    improved_data: dict[str, Any],
    job_content: str,
    language: str,
    enable_cover_letter: bool,
    enable_outreach: bool,
    enable_interview_prep: bool,
    *,
    company_name: str | None = None,
    job_title: str | None = None,
    job_keywords: dict[str, Any] | None = None,
) -> tuple[str | None, str | None, str | None, InterviewPrepData | None, list[str]]:
    """Generate cover letter, outreach, interview prep, and resume title.

    Returns (cover_letter, outreach_message, title, interview_prep, warnings).
    """
    cover_letter = None
    outreach_message = None
    title = None
    interview_prep = None
    warnings: list[str] = []
    generation_tasks: list[Awaitable[str | InterviewPrepData]] = []
    task_labels: list[str] = []

    # Title generation is always on (no feature flag)
    candidate_name = improved_data.get("personalInfo", {}).get("name", "")
    generation_tasks.append(generate_resume_title(job_content, language, candidate_name))
    task_labels.append("title")

    if enable_cover_letter:
        generation_tasks.append(
            generate_cover_letter(
                improved_data,
                job_content,
                language,
                company_name=company_name,
                job_title=job_title,
                job_keywords=job_keywords,
            )
        )
        task_labels.append("cover_letter")
    if enable_outreach:
        generation_tasks.append(
            generate_outreach_message(
                improved_data,
                job_content,
                language,
                company_name=company_name,
                job_title=job_title,
                job_keywords=job_keywords,
            )
        )
        task_labels.append("outreach")
    if enable_interview_prep:
        generation_tasks.append(
            generate_interview_prep(improved_data, job_content, language)
        )
        task_labels.append("interview_prep")

    results = await asyncio.gather(*generation_tasks, return_exceptions=True)
    for label, result in zip(task_labels, results):
        if isinstance(result, Exception):
            logger.warning(
                "%s generation failed: %s",
                label,
                result,
                exc_info=result,
            )
            if label != "title":
                warnings.append(f"{label.replace('_', ' ').title()} generation failed")
        else:
            if label == "title":
                title = result
            elif label == "cover_letter":
                cover_letter = result
            elif label == "outreach":
                outreach_message = result
            elif label == "interview_prep":
                interview_prep = result

    # Never store an empty/garbage title: fall back to a deterministic
    # identity-based name built from data we already have (no LLM call).
    if not title or not title.strip():
        title = build_fallback_resume_title(candidate_name, job_title, company_name)

    return cover_letter, outreach_message, title, interview_prep, warnings


router = APIRouter(prefix="/resumes", tags=["Resumes"])

ALLOWED_TYPES = {
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}
MAX_FILE_SIZE = 4 * 1024 * 1024  # 4MB


@router.post("/upload", response_model=ResumeUploadResponse)
async def upload_resume(
    file: UploadFile = File(...), as_master: bool = Query(False)
) -> ResumeUploadResponse:
    """Upload and process a resume file (PDF/DOCX).

    Converts the file to Markdown and stores it in the database.
    Optionally parses to structured JSON if LLM is configured.
    ``as_master`` marks the upload as a master (base) resume; otherwise the
    first upload auto-becomes master.
    """
    # Validate file type
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file type: {file.content_type}. Allowed: PDF, DOC, DOCX",
        )

    # Read and validate size
    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum size: {MAX_FILE_SIZE // (1024 * 1024)}MB",
        )

    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Empty file")

    # Convert to markdown
    try:
        markdown_content = await parse_document(content, file.filename or "resume.pdf")
    except Exception as e:
        logger.error(f"Document parsing failed: {e}")
        raise HTTPException(
            status_code=422,
            detail="Failed to parse document. Please ensure it's a valid PDF or DOCX file.",
        )

    # Validate extracted text is not empty (image-based PDFs / scanned documents)
    if not markdown_content or not markdown_content.strip():
        raise HTTPException(
            status_code=422,
            detail="Could not extract text from the uploaded file. The document may be image-based or scanned. Please upload a file with selectable text.",
        )

    # Store in database first with "processing" status (atomic master assignment)
    # original_markdown is preserved permanently for date reference even after
    # builder saves overwrite `content` with JSON.
    resume = await db.create_resume_atomic_master(
        content=markdown_content,
        content_type="md",
        filename=file.filename,
        processed_data=None,
        processing_status="processing",
        original_markdown=markdown_content,
        as_master=as_master,
    )

    # Try to parse to structured JSON (optional, may fail if LLM not configured)
    try:
        processed_data = await parse_resume_to_json(markdown_content)
        await db.update_resume(
            resume["resume_id"],
            {
                "processed_data": processed_data,
                "processing_status": "ready",
            },
        )
        resume["processed_data"] = processed_data
        resume["processing_status"] = "ready"
    except Exception as e:
        # LLM parsing failed, update status to failed
        logger.warning(f"Resume parsing to JSON failed for {file.filename}: {e}")
        await db.update_resume(resume["resume_id"], {"processing_status": "failed"})
        resume["processing_status"] = "failed"

    # Auto-fulfill the career profile from a freshly parsed master resume:
    # the profile must be ready the moment an import succeeds. Seeding is
    # best-effort — it must never fail the upload that triggered it.
    if resume["processing_status"] == "ready" and resume.get("is_master", False):
        try:
            await fulfill_profile_from_resume(resume)
        except Exception as e:
            logger.error(f"Auto-fulfill from master resume failed: {e}")

    # Return accurate status to client (API-001 fix)
    return ResumeUploadResponse(
        message=(
            f"File {file.filename} uploaded successfully"
            if resume["processing_status"] == "ready"
            else f"File {file.filename} uploaded but parsing failed"
        ),
        request_id=str(uuid4()),
        resume_id=resume["resume_id"],
        processing_status=resume["processing_status"],
        is_master=resume.get("is_master", False),
    )


@router.get("", response_model=ResumeFetchResponse)
async def get_resume(resume_id: str = Query(...)) -> ResumeFetchResponse:
    """Fetch resume details by ID.

    Returns both raw markdown and structured data (if available),
    plus cover letter and outreach message if they exist.
    Applies lazy migration for section metadata if needed.
    """
    resume = await db.get_resume(resume_id)

    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Get processing status (default to "pending" for old records)
    processing_status = resume.get("processing_status", "pending")

    # Build response
    raw_resume = RawResume(
        id=None,  # TinyDB doesn't have numeric IDs like SQL
        content=resume["content"],
        content_type=resume["content_type"],
        created_at=resume["created_at"],
        processing_status=processing_status,
    )

    # Get processed data if available (no more on-demand parsing)
    processed_data = resume.get("processed_data")

    # Apply lazy migration - add section metadata to old resumes
    if processed_data:
        processed_data = normalize_resume_data(processed_data)

    processed_resume = (
        ResumeData.model_validate(processed_data) if processed_data else None
    )

    return ResumeFetchResponse(
        request_id=str(uuid4()),
        data=ResumeFetchData(
            resume_id=resume_id,
            raw_resume=raw_resume,
            processed_resume=processed_resume,
            cover_letter=strip_ats_analysis(resume.get("cover_letter") or "") or None,
            outreach_message=resume.get("outreach_message"),
            interview_prep=_parse_interview_prep(
                resume.get("interview_prep"),
                resume_id=resume_id,
            ),
            parent_id=resume.get("parent_id"),
            title=resume.get("title"),
            is_master=resume.get("is_master", False),
            template_settings=resume.get("template_settings"),
            cover_letter_settings=resume.get("cover_letter_settings"),
        ),
    )


@router.patch(
    "/{resume_id}/template-settings",
    response_model=TemplateSettingsUpdateResponse,
)
async def update_template_settings(
    resume_id: str, request: TemplateSettingsUpdateRequest
) -> TemplateSettingsUpdateResponse:
    """Persist a resume's template/design settings (stored in resume metadata)."""
    existing = await db.get_resume(resume_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Resume not found")

    updated = await db.update_resume(
        resume_id, {"metadata": {"template_settings": request.template_settings}}
    )
    if not updated:
        raise HTTPException(status_code=500, detail="Failed to update template settings")

    return TemplateSettingsUpdateResponse(
        resume_id=resume_id, template_settings=request.template_settings
    )


def _inherited_design_metadata(resume: dict[str, Any]) -> dict[str, Any] | None:
    """Design settings a tailored resume inherits from its base resume."""
    inherited = {
        key: resume[key]
        for key in ("template_settings", "cover_letter_settings")
        if resume.get(key)
    }
    return inherited or None


@router.patch(
    "/{resume_id}/cover-letter-settings",
    response_model=CoverLetterSettingsUpdateResponse,
)
async def update_cover_letter_settings(
    resume_id: str, request: CoverLetterSettingsUpdateRequest
) -> CoverLetterSettingsUpdateResponse:
    """Persist a resume's cover letter design settings (stored in resume metadata).

    Same convention as ``template_settings``: per-resume, kept in
    ``metadata_json`` (no schema migration). The payload is validated/bounded
    by ``CoverLetterSettings`` because the print page trusts what is stored.
    """
    existing = await db.get_resume(resume_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Resume not found")

    settings_dict = request.cover_letter_settings.model_dump()
    updated = await db.update_resume(
        resume_id, {"metadata": {"cover_letter_settings": settings_dict}}
    )
    if not updated:
        raise HTTPException(status_code=500, detail="Failed to update cover letter settings")

    return CoverLetterSettingsUpdateResponse(
        resume_id=resume_id, cover_letter_settings=request.cover_letter_settings
    )


@router.get("/list", response_model=ResumeListResponse)
async def list_resumes(include_master: bool = Query(False)) -> ResumeListResponse:
    """List resumes, optionally including the master resume."""
    resumes = await db.list_resumes()
    if not include_master:
        resumes = [resume for resume in resumes if not resume.get("is_master", False)]

    resumes.sort(key=lambda item: item.get("updated_at", ""), reverse=True)
    job_snippets = await db.get_job_snippets()

    summaries = [
        ResumeSummary(
            resume_id=resume["resume_id"],
            filename=resume.get("filename"),
            is_master=resume.get("is_master", False),
            parent_id=resume.get("parent_id"),
            processing_status=resume.get("processing_status", "pending"),
            created_at=resume.get("created_at", ""),
            updated_at=resume.get("updated_at", ""),
            title=resume.get("title"),
            job_snippet=job_snippets.get(resume["resume_id"]),
        )
        for resume in resumes
    ]

    return ResumeListResponse(request_id=str(uuid4()), data=summaries)


@router.get("/{resume_id}/content")
async def get_resume_content(resume_id: str) -> dict:
    """Get resume raw markdown content for viewing."""
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    content = resume.get("original_markdown") or ""
    if not content:
        # Fallback to processed_data as text
        data = resume.get("processed_data") or {}
        parts = []
        if pi := data.get("personalInfo"):
            for v in pi.values():
                if isinstance(v, str):
                    parts.append(v)
        if summary := data.get("summary"):
            parts.append(summary)
        for section in data.get("workExperience", []):
            parts.append(section.get("company", ""))
            parts.append(section.get("title", ""))
            for d in section.get("description", []):
                if isinstance(d, str):
                    parts.append(d)
        content = "\n".join(parts)

    return {
        "resume_id": resume_id,
        "filename": resume.get("filename") or resume.get("title") or "Untitled",
        "content": content,
    }


class TranslateResumeRequest(BaseModel):
    """Resume content to translate (not persisted) and the target language code."""

    resume: ResumeData
    target_language: str


@router.post("/translate")
async def translate_resume_endpoint(request: TranslateResumeRequest) -> StreamingResponse:
    """Translate a resume (including section headings) into another language.

    Pure translation: nothing is rewritten or tailored, and nothing is saved -
    the caller applies the result and persists it through the normal save flow.
    Streams NDJSON: ``{"type":"progress","done":n,"total":m}`` lines, then one
    ``{"type":"result","data":<ResumeData>}`` (or ``{"type":"error"}``).
    """
    from app.prompts.language import LANGUAGE_NAMES
    from app.services.translator import translate_resume

    if request.target_language not in LANGUAGE_NAMES:
        raise HTTPException(status_code=400, detail="Unsupported target language")

    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    async def on_progress(done: int, total: int) -> None:
        await queue.put({"type": "progress", "done": done, "total": total})

    async def work() -> None:
        try:
            translated = await translate_resume(
                request.resume.model_dump(), request.target_language, on_progress
            )
            data = ResumeData.model_validate(translated).model_dump()
            await queue.put({"type": "result", "data": data})
        except Exception as e:
            logger.error(f"Resume translation failed: {e}")
            busy = is_transient_llm_error(e)
            await queue.put(
                {
                    "type": "error",
                    "detail": "The AI model is overloaded right now. Please try again in a minute."
                    if busy
                    else "Translation failed. Please try again.",
                }
            )
        finally:
            await queue.put(None)

    async def stream() -> Any:
        task = asyncio.create_task(work())
        try:
            while (event := await queue.get()) is not None:
                yield json.dumps(event, ensure_ascii=False) + "\n"
        finally:
            task.cancel()

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@router.post("/improve/preview", response_model=ImproveResumeResponse)
async def improve_resume_preview_endpoint(
    request: ImproveResumeRequest,
) -> ImproveResumeResponse:
    """Preview a tailored resume without persisting it.

    The response includes resume_preview data but leaves resume_id null.
    """
    resume = await db.get_resume(request.resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    job = await db.get_job(request.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job description not found")

    language = _resolve_tailoring_language(resume, job)
    prompt_id = request.prompt_id or _get_default_prompt_id()

    stage: list[str] = ["load_job_keywords"]
    detail = "Failed to preview resume. Please try again."
    try:
        return await asyncio.wait_for(
            _improve_preview_flow(
                request=request,
                resume=resume,
                job=job,
                language=language,
                prompt_id=prompt_id,
                stage=stage,
            ),
            timeout=settings.request_timeout_seconds,
        )
    except asyncio.TimeoutError:
        logger.error(
            "Improve preview timed out after %ss for resume %s / job %s",
            settings.request_timeout_seconds,
            request.resume_id,
            request.job_id,
        )
        raise HTTPException(
            status_code=504,
            detail=(
                f"Resume tailoring timed out after {settings.request_timeout_seconds}s. "
                "If you are running a local LLM, raise REQUEST_TIMEOUT_SECONDS (and the "
                "matching frontend NEXT_PUBLIC_REQUEST_TIMEOUT_MS); otherwise try a shorter "
                "job description or a simpler prompt."
            ),
        )
    except Exception as e:
        _raise_improve_error("preview", stage[0], e, detail)


@router.post("/improve/projects-suggestions", response_model=ProjectSuggestionsResponse)
async def suggest_projects_endpoint(
    request: ImproveResumeRequest,
) -> ProjectSuggestionsResponse:
    """Suggest JD-matched career projects (with drafted bullets) to choose from.

    This is the picker step before tailoring: it returns the top matching
    career-graph projects for the job, each with drafted Problem -> Solution
    -> Result bullets, so the user can decide which projects the tailored
    resume's Projects section will be replaced with (passed back as
    ``selected_projects`` on the preview/improve requests).
    """
    resume = await db.get_resume(request.resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    job = await db.get_job(request.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job description not found")

    language = get_content_language()
    try:
        return await asyncio.wait_for(
            _suggest_projects_flow(
                resume=resume,
                job=job,
                language=language,
            ),
            timeout=settings.request_timeout_seconds,
        )
    except asyncio.TimeoutError:
        logger.error(
            "Project suggestions timed out after %ss for resume %s / job %s",
            settings.request_timeout_seconds,
            request.resume_id,
            request.job_id,
        )
        raise HTTPException(
            status_code=504,
            detail=(
                f"Project suggestions timed out after {settings.request_timeout_seconds}s. "
                "Try a shorter job description or check your LLM connection."
            ),
        )
    except Exception as e:
        logger.error("Project suggestions failed: %s", e)
        raise HTTPException(
            status_code=500,
            detail="Failed to suggest projects. Please try again.",
        )


async def _suggest_projects_flow(
    *,
    resume: dict[str, Any],
    job: dict[str, Any],
    language: str,
) -> ProjectSuggestionsResponse:
    """Inner flow for improve/projects-suggestions (wrapped in wait_for)."""
    job_keywords = job.get("job_keywords")
    job_keywords_hash = job.get("job_keywords_hash")
    content_hash = _hash_job_content(job["content"])
    if not job_keywords or job_keywords_hash != content_hash:
        job_keywords = await extract_job_keywords(job["content"])
        try:
            await db.update_job(
                job["job_id"],
                {"job_keywords": job_keywords, "job_keywords_hash": content_hash},
            )
        except Exception as e:
            logger.warning("Failed to persist job keywords for suggestions: %s", e)

    original_resume_data = _get_original_resume_data(resume)
    original_projects = (original_resume_data or {}).get("personalProjects") or []
    if not isinstance(original_projects, list):
        original_projects = []

    career_projects = await db.list_career_projects()
    # Every career project is offered (best matches first, then the rest) so the
    # user can choose any of them, not only the top keyword matches.
    suggestions = suggest_matched_projects(
        career_projects,
        original_projects,
        job_keywords,
        limit=len(career_projects) or 1,
        include_unmatched=True,
    )

    warnings: list[str] = []
    suggestions_payload: list[ProjectSuggestion] = []
    if not suggestions:
        return ProjectSuggestionsResponse(
            request_id=str(uuid4()),
            data=ProjectSuggestionsData(projects=[], warnings=warnings),
        )

    # The picker only needs names and scores, so no LLM call happens here: it
    # opens as soon as keywords are ready. Bullets are written (once) for the
    # projects the user actually selects, in ``merge_matched_projects`` during
    # the preview. Projects already in the resume show their current bullets.
    for match, score in suggestions:
        project = match.project
        name = str(project.get("name") or "").strip()
        if not name:
            continue
        entry_bullets: list[str] = []
        if match.already_in_resume:
            entry_bullets = [
                str(b)
                for b in (project.get("description") or [])
                if str(b).strip()
            ]
        suggestions_payload.append(
            ProjectSuggestion(
                name=name,
                role=str(project.get("role") or ""),
                years=str(project.get("years") or ""),
                github=project.get("github"),
                website=project.get("website"),
                score=score,
                already_in_resume=match.already_in_resume,
                description=entry_bullets,
            )
        )

    return ProjectSuggestionsResponse(
        request_id=str(uuid4()),
        data=ProjectSuggestionsData(projects=suggestions_payload, warnings=warnings),
    )


async def _improve_preview_flow(
    *,
    request: ImproveResumeRequest,
    resume: dict[str, Any],
    job: dict[str, Any],
    language: str,
    prompt_id: str,
    stage: list[str],
) -> ImproveResumeResponse:
    """Inner flow for improve/preview, extracted so it can be wrapped in wait_for.

    ``stage`` is a single-element list mutated in place so the caller's
    exception handler can report the phase that actually failed.
    """
    flow_start = time.perf_counter()
    job_keywords = job.get("job_keywords")
    job_keywords_hash = job.get("job_keywords_hash")
    content_hash = _hash_job_content(job["content"])
    if not job_keywords or job_keywords_hash != content_hash:
        job_keywords = await extract_job_keywords(job["content"])
        # Cache extracted keywords with a content hash for basic invalidation.
        # Also surface company/role to the job's top level so the tracker's
        # auto-create-on-confirm path can read them without an extra LLM call.
        cache_updates: dict[str, Any] = {
            "job_keywords": job_keywords,
            "job_keywords_hash": content_hash,
        }
        # LLM output isn't guaranteed to be a string — guard before .strip().
        raw_company = job_keywords.get("company")
        raw_role = job_keywords.get("role")
        company = raw_company.strip() if isinstance(raw_company, str) else ""
        role = raw_role.strip() if isinstance(raw_role, str) else ""
        if company:
            cache_updates["company"] = company
        if role:
            cache_updates["role"] = role
        raw_website = job_keywords.get("website")
        website = raw_website.strip() if isinstance(raw_website, str) else ""
        if website:
            cache_updates["website"] = website
        raw_industry = job_keywords.get("industry")
        industry = raw_industry.strip() if isinstance(raw_industry, str) else ""
        if industry:
            cache_updates["industry"] = industry
        try:
            updated_job = await db.update_job(
                request.job_id,
                cache_updates,
            )
            if not updated_job:
                logger.warning(
                    "Failed to persist job keywords for job %s.",
                    request.job_id,
                )
        except Exception as e:
            logger.warning(
                "Failed to persist job keywords for job %s: %s",
                request.job_id,
                e,
            )
    logger.info(
        "Tailor timing: keywords %.1fs (since start)",
        time.perf_counter() - flow_start,
    )
    original_resume_data = _get_original_resume_data(resume)
    # Collect warnings throughout the process
    response_warnings: list[str] = []

    # Projects are only replaced when the caller explicitly opts in: either by
    # selecting career projects or by setting keep_projects=False (auto top
    # matches). Defaulting to keep prevents tailoring from silently swapping
    # out the user's own projects.
    replace_projects = bool(request.selected_projects) or not request.keep_projects
    projects_baseline: list[dict[str, Any]] = []
    github_repos = ""

    # Diff-based improvement: generate targeted changes, apply with verification
    if original_resume_data:
        stage[0] = "plan_skill_targets"
        skill_targets: list[dict[str, Any]] = []

        async def _plan_skills() -> tuple[list[dict[str, Any]], list[str]]:
            targets: list[dict[str, Any]] = []
            warns: list[str] = []
            try:
                raw_skill_plan = await generate_skill_target_plan(
                    original_resume_data=original_resume_data,
                    job_description=job["content"],
                    job_keywords=job_keywords,
                    language=language,
                )
                verified_skill_plan = verify_skill_target_plan(
                    raw_skill_plan,
                    original_resume_data=original_resume_data,
                    job_keywords=job_keywords,
                    job_description=job["content"],
                )
                accepted_targets = verified_skill_plan.get("accepted", [])
                if isinstance(accepted_targets, list):
                    targets = [t for t in accepted_targets if isinstance(t, dict)]
                rejected_targets = verified_skill_plan.get("rejected", [])
                if isinstance(rejected_targets, list) and rejected_targets:
                    warns.append(
                        f"{len(rejected_targets)} unsupported skill target(s) rejected"
                    )
            except Exception as e:
                logger.warning(
                    "Skill target planning failed, continuing without it: %s", e
                )
                warns.append("Skill target planning failed")
            return targets, warns

        async def _fetch_github() -> str:
            try:
                keywords_str = _prepare_keywords_for_prompt(job_keywords)
                return await get_matched_repos_for_job(keywords_str)
            except Exception as e:
                logger.debug("Failed to fetch GitHub repos for tailoring: %s", e)
                return ""

        # The skill plan (LLM) and the GitHub fetch (HTTP) are independent, so
        # run them together instead of paying for them back to back.
        (skill_targets, plan_warnings), github_repos = await asyncio.gather(
            _plan_skills(), _fetch_github()
        )
        response_warnings.extend(plan_warnings)
        logger.info(
            "Tailor timing: skill_plan+github %.1fs (since start)",
            time.perf_counter() - flow_start,
        )

        stage[0] = "generate_resume_diffs"
        diff_result = await generate_resume_diffs(
            original_resume=resume["content"],
            job_description=job["content"],
            job_keywords=job_keywords,
            language=language,
            prompt_id=prompt_id,
            original_resume_data=original_resume_data,
            skill_targets=skill_targets,
            github_repos=github_repos,
        )

        stage[0] = "apply_diffs"
        improved_data, applied_changes, rejected_changes = apply_diffs(
            original=original_resume_data,
            changes=diff_result.changes,
            allowed_skill_targets=skill_targets,
        )

        stage[0] = "verify_diff_result"
        diff_warnings = verify_diff_result(
            original=original_resume_data,
            result=improved_data,
            applied_changes=applied_changes,
            job_keywords=job_keywords,
        )
        response_warnings.extend(diff_warnings)

        if rejected_changes:
            response_warnings.append(
                f"{len(rejected_changes)} change(s) rejected during verification"
            )

        logger.info(
            "Diff-based improve: %d applied, %d rejected, %d warnings",
            len(applied_changes),
            len(rejected_changes),
            len(diff_warnings),
        )
        logger.info(
            "Tailor timing: diffs done %.1fs (since start)",
            time.perf_counter() - flow_start,
        )
    else:
        # Fallback to full-output mode when no structured data available
        stage[0] = "improve_resume"
        improved_data = await improve_resume(
            original_resume=resume["content"],
            job_description=job["content"],
            job_keywords=job_keywords,
            language=language,
            prompt_id=prompt_id,
            original_resume_data=original_resume_data,
            github_context=github_repos,
        )

    # Safety nets (defense in depth — should rarely activate with diff-based flow)
    stage[0] = "apply_safety_nets"
    improved_data, preserve_warnings = _preserve_personal_info(
        original_resume_data,
        improved_data,
    )
    response_warnings.extend(preserve_warnings)

    improved_data = _restore_original_dates(original_resume_data, improved_data)
    original_markdown = _get_original_markdown(resume)
    if original_markdown:
        improved_data = restore_dates_from_markdown(improved_data, original_markdown)
    improved_data = _preserve_original_skills(original_resume_data, improved_data)
    improved_data = _protect_custom_sections(original_resume_data, improved_data)

    # JD-matched career projects: replace the Projects section only when the
    # caller explicitly opted in — the user's picked projects, or the auto
    # top-2 when keep_projects=False. The default is to keep the current
    # section untouched. No-op when nothing matches or the LLM is unavailable.
    if replace_projects:
        stage[0] = "merge_matched_projects"
        try:
            career_projects = await db.list_career_projects()
            improved_data, matched_warnings = await merge_matched_projects(
                original_data=original_resume_data,
                improved_data=improved_data,
                career_projects=career_projects,
                job_keywords=job_keywords,
                language=language,
                selected_names=request.selected_projects,
            )
            response_warnings.extend(matched_warnings)
        except Exception as e:
            logger.warning(
                "Matched-project merge failed, continuing without it: %s", e
            )
        # Refinement runs after the merge and may drop entries; snapshot the
        # chosen section so we can restore anything it loses.
        merged_projects = improved_data.get("personalProjects")
        projects_baseline = (
            copy.deepcopy(merged_projects) if isinstance(merged_projects, list) else []
        )

    # Multi-pass refinement: keyword injection, AI phrase removal, alignment validation
    stage[0] = "refine_resume"
    refinement_stats: RefinementStats | None = None
    refinement_result = None
    refinement_attempted = False
    refinement_successful = False
    try:
        # Alignment source of truth: the base resume's own data, or the resume
        # it descends from (``parent_id``) when the base is a tailored copy.
        # Multi-master model — never the single global master.
        alignment_resume = resume
        if resume.get("parent_id"):
            parent_resume = await db.get_resume(resume["parent_id"])
            if parent_resume is not None:
                alignment_resume = parent_resume
        master_data = _get_original_resume_data(alignment_resume)
        if master_data:
            initial_match = calculate_keyword_match(improved_data, job_keywords)
            refinement_attempted = True
            refinement_result = await refine_resume(
                initial_tailored=improved_data,
                master_resume=master_data,
                job_description=job["content"],
                job_keywords=job_keywords,
                config=RefinementConfig(),
            )
            improved_data = refinement_result.refined_data
            refinement_stats = RefinementStats(
                passes_completed=refinement_result.passes_completed,
                keywords_injected=(
                    len(refinement_result.keyword_analysis.injectable_keywords)
                    if refinement_result.keyword_analysis
                    else 0
                ),
                ai_phrases_removed=refinement_result.ai_phrases_removed,
                alignment_violations_fixed=(
                    len(
                        [
                            v
                            for v in refinement_result.alignment_report.violations
                            if v.severity == "critical"
                        ]
                    )
                    if refinement_result.alignment_report
                    else 0
                ),
                initial_match_percentage=initial_match,
                final_match_percentage=refinement_result.final_match_percentage,
            )
            refinement_successful = True
            logger.info(
                "Refinement completed: %d passes, %d AI phrases removed",
                refinement_result.passes_completed,
                len(refinement_result.ai_phrases_removed),
            )
    except Exception as e:
        logger.warning("Refinement failed, using unrefined result: %s", e)
        if refinement_attempted:
            response_warnings.append(f"Refinement failed: {str(e)}")

    if replace_projects:
        # Restore any chosen project entries that refinement dropped.
        improved_data, project_warnings = _restore_missing_projects(
            {"personalProjects": projects_baseline},
            improved_data,
        )
        response_warnings.extend(project_warnings)
    else:
        # Keep the user's current Projects section intact: this reverts any
        # project edits made by diff generation, keyword injection, or
        # refinement.
        improved_data = _preserve_projects(original_resume_data, improved_data)

    # Router-level guard: restore work experience if refinement lost entries
    # (defense in depth - also covers full-output fallback path)
    stage[0] = "finalize_resume"
    if master_data:
        improved_data, restore_warnings = _restore_missing_work_experience(
            master_data, improved_data
        )
        response_warnings.extend(restore_warnings)

    # Keep the whole resume in ONE language: the diff generator, the keyword
    # injection pass and the preserved master text can disagree (e.g. an English
    # summary over French bullets). No-op without a detected mismatch.
    stage[0] = "unify_language"
    improved_data, language_warnings = await unify_resume_language(improved_data, language)
    response_warnings.extend(language_warnings)

    # Deterministic skill presentation: trim to JD-relevant, evidenced skills
    # and group them by category (additional.skillGroups). Runs after
    # refinement so refiner-injected JD skills survive the trim.
    improved_data, skill_warnings = trim_and_group_skills(improved_data, job_keywords)
    response_warnings.extend(skill_warnings)

    stage[0] = "build_response"
    improved_text = json.dumps(improved_data, indent=2)
    preview_hash = _hash_improved_data(improved_data)
    preview_hashes = job.get("preview_hashes")
    if not isinstance(preview_hashes, dict):
        preview_hashes = {}
    preview_hashes[prompt_id] = preview_hash
    # NOTE: preview_hashes updates are last-write-wins; concurrent previews can race.
    try:
        updated_job = await db.update_job(
            request.job_id,
            {
                "preview_hash": preview_hash,
                "preview_prompt_id": prompt_id,
                "preview_hashes": preview_hashes,
            },
        )
        if not updated_job:
            logger.warning(
                "Failed to persist preview hash for job %s.", request.job_id
            )
    except Exception as e:
        logger.warning(
            "Failed to persist preview hash for job %s: %s", request.job_id, e
        )
    diff_summary, detailed_changes, diff_error = _calculate_diff_from_resume(
        resume,
        improved_data,
    )
    if diff_error:
        response_warnings.append(f"Could not calculate changes: {diff_error}")
    improvements = generate_improvements(job_keywords)

    request_id = str(uuid4())
    return ImproveResumeResponse(
        request_id=request_id,
        data=ImproveResumeData(
            request_id=request_id,
            resume_id=None,
            job_id=request.job_id,
            resume_preview=ResumeData.model_validate(improved_data),
            improvements=[
                {
                    "suggestion": imp["suggestion"],
                    "lineNumber": imp.get("lineNumber"),
                }
                for imp in improvements
            ],
            markdownOriginal=resume["content"],
            markdownImproved=improved_text,
            cover_letter=None,
            outreach_message=None,
            interview_prep=None,
            diff_summary=diff_summary,
            detailed_changes=detailed_changes,
            refinement_stats=refinement_stats,
            ats_score=_build_ats_score(
                improved_data,
                job_keywords,
                refinement_result,
                refinement_successful,
            ),
            warnings=response_warnings,
            refinement_attempted=refinement_attempted,
            refinement_successful=refinement_successful,
        ),
    )


@router.post("/improve/confirm", response_model=ImproveResumeResponse)
async def improve_resume_confirm_endpoint(
    request: ImproveResumeConfirmRequest,
) -> ImproveResumeResponse:
    """Confirm and persist a tailored resume."""
    resume = await db.get_resume(request.resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    job = await db.get_job(request.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job description not found")

    feature_config = _load_config()
    enable_cover_letter = feature_config.get("enable_cover_letter", False)
    enable_outreach = feature_config.get("enable_outreach_message", False)
    enable_interview_prep = feature_config.get("enable_interview_prep", False)
    company_name, job_title, job_keywords = _job_identity(job)
    language = resolve_correspondence_language(job["content"])

    stage = "serialize_improved_data"
    detail = "Failed to confirm resume. Please try again."
    try:
        improved_data = request.improved_data.model_dump()
        improved_text = json.dumps(improved_data, indent=2)
        # NOTE: This endpoint relies on preview-hash validation to ensure the payload matches a prior preview.
        # Stronger guarantees would require server-side preview storage or re-running the improvement.
        try:
            _validate_confirm_payload(_get_original_resume_data(resume), improved_data)
        except ValueError as e:
            logger.warning("Resume confirm rejected: %s", e)
            raise HTTPException(
                status_code=400,
                detail="Invalid improved resume data. Please retry preview.",
            )
        preview_hashes = job.get("preview_hashes")
        allowed_hashes: set[str] = set()
        if isinstance(preview_hashes, dict):
            allowed_hashes.update(preview_hashes.values())
        elif isinstance(preview_hashes, list):
            allowed_hashes.update(
                [value for value in preview_hashes if isinstance(value, str)]
            )
        else:
            preview_hash = job.get("preview_hash")
            if isinstance(preview_hash, str):
                allowed_hashes.add(preview_hash)

        if not allowed_hashes:
            logger.warning(
                "Rejecting confirm; preview hash missing for job %s.",
                request.job_id,
            )
            raise HTTPException(
                status_code=400,
                detail="Preview required before confirmation. Please retry preview.",
            )

        request_hash = _hash_improved_data(improved_data)
        if request_hash not in allowed_hashes:
            logger.warning("Resume confirm rejected due to preview hash mismatch.")
            raise HTTPException(
                status_code=400,
                detail="Invalid improved resume data. Please retry preview.",
            )

        # The user may refuse individual changes in the review dialog. The hash
        # gate above validated the full preview; roll the refused ones back now.
        confirmed_resume_data = request.improved_data
        if request.rejected_changes:
            stage = "revert_rejected_changes"
            improved_data = revert_rejected_changes(
                _get_original_resume_data(resume),
                improved_data,
                [c.model_dump() for c in request.rejected_changes],
            )
            confirmed_resume_data = ResumeData.model_validate(improved_data)
            improved_data = confirmed_resume_data.model_dump()
            improved_text = json.dumps(improved_data, indent=2)

        stage = "calculate_diff"
        response_warnings: list[str] = []
        diff_summary, detailed_changes, diff_error = _calculate_diff_from_resume(
            resume,
            improved_data,
        )
        if diff_error:
            response_warnings.append(f"Could not calculate changes: {diff_error}")

        stage = "generate_auxiliary_messages"
        (
            cover_letter,
            outreach_message,
            title,
            interview_prep,
            aux_warnings,
        ) = await _generate_auxiliary_messages(
            improved_data,
            job["content"],
            language,
            enable_cover_letter,
            enable_outreach,
            enable_interview_prep,
            company_name=company_name,
            job_title=job_title,
            job_keywords=job_keywords,
        )
        response_warnings.extend(aux_warnings)

        stage = "create_resume"
        tailored_resume = await db.create_resume(
            content=improved_text,
            content_type="json",
            filename=_tailored_filename(resume.get("filename")),
            is_master=False,
            parent_id=request.resume_id,
            processed_data=improved_data,
            processing_status="ready",
            cover_letter=cover_letter,
            outreach_message=outreach_message,
            interview_prep=_serialize_interview_prep(interview_prep),
            title=title,
            metadata=_inherited_design_metadata(resume),
        )

        improvements_payload = [imp.model_dump() for imp in request.improvements]
        stage = "create_improvement"
        request_id = str(uuid4())
        await db.create_improvement(
            original_resume_id=request.resume_id,
            tailored_resume_id=tailored_resume["resume_id"],
            job_id=request.job_id,
            improvements=improvements_payload,
        )

        await _auto_create_tracker_application(
            job_id=request.job_id,
            tailored_resume_id=tailored_resume["resume_id"],
            master_resume_id=request.resume_id,
            job=job,
            title=title,
        )

        return ImproveResumeResponse(
            request_id=request_id,
            data=ImproveResumeData(
                request_id=request_id,
                resume_id=tailored_resume["resume_id"],
                job_id=request.job_id,
                resume_preview=confirmed_resume_data,
                improvements=request.improvements,
                markdownOriginal=resume["content"],
                markdownImproved=improved_text,
                cover_letter=cover_letter,
                outreach_message=outreach_message,
                interview_prep=interview_prep,
                diff_summary=diff_summary,
                detailed_changes=detailed_changes,
                warnings=response_warnings,
            ),
        )
    except HTTPException:
        raise
    except Exception as e:
        _raise_improve_error("confirm", stage, e, detail)


@router.post("/improve", response_model=ImproveResumeResponse)
async def improve_resume_endpoint(
    request: ImproveResumeRequest,
) -> ImproveResumeResponse:
    """Improve/tailor a resume for a specific job description.

    Uses LLM to analyze the job and generate an optimized resume version
    with improvement suggestions. Also generates cover letter and outreach
    message if enabled in feature configuration.
    Persists the tailored resume and returns a non-null resume_id.
    """
    # Fetch resume
    resume = await db.get_resume(request.resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Fetch job description
    job = await db.get_job(request.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job description not found")

    # Load feature configuration and content language
    feature_config = _load_config()
    enable_cover_letter = feature_config.get("enable_cover_letter", False)
    enable_outreach = feature_config.get("enable_outreach_message", False)
    enable_interview_prep = feature_config.get("enable_interview_prep", False)
    language = _resolve_tailoring_language(resume, job)
    aux_language = resolve_correspondence_language(job["content"])

    try:
        # Extract keywords from job description
        job_keywords = await extract_job_keywords(job["content"])

        # Generate improved resume in the configured language
        prompt_id = request.prompt_id or _get_default_prompt_id()

        original_resume_data = _get_original_resume_data(resume)
        # Collect warnings throughout the process
        response_warnings: list[str] = []

        # Explicit opt-in only: picked projects or keep_projects=False.
        replace_projects = (
            bool(request.selected_projects) or not request.keep_projects
        )
        projects_baseline: list[dict[str, Any]] = []

        # Fetch matched GitHub repos for project context
        github_repos = ""
        try:
            keywords_str = _prepare_keywords_for_prompt(job_keywords)
            github_repos = await get_matched_repos_for_job(keywords_str)
        except Exception as e:
            logger.debug("Failed to fetch GitHub repos for tailoring: %s", e)

        # Diff-based improvement: generate targeted changes, apply with verification
        if original_resume_data:
            diff_result = await generate_resume_diffs(
                original_resume=resume["content"],
                job_description=job["content"],
                job_keywords=job_keywords,
                language=language,
                prompt_id=prompt_id,
                original_resume_data=original_resume_data,
                github_repos=github_repos,
            )

            improved_data, applied_changes, rejected_changes = apply_diffs(
                original=original_resume_data,
                changes=diff_result.changes,
            )

            diff_warnings = verify_diff_result(
                original=original_resume_data,
                result=improved_data,
                applied_changes=applied_changes,
                job_keywords=job_keywords,
            )
            response_warnings.extend(diff_warnings)

            if rejected_changes:
                response_warnings.append(
                    f"{len(rejected_changes)} change(s) rejected during verification"
                )

            logger.info(
                "Diff-based improve (legacy): %d applied, %d rejected, %d warnings",
                len(applied_changes),
                len(rejected_changes),
                len(diff_warnings),
            )
        else:
            # Fallback to full-output mode when no structured data available
            improved_data = await improve_resume(
                original_resume=resume["content"],
                job_description=job["content"],
                job_keywords=job_keywords,
                language=language,
                prompt_id=prompt_id,
                original_resume_data=original_resume_data,
                github_context=github_repos,
            )

        # Safety nets (defense in depth)
        improved_data, preserve_warnings = _preserve_personal_info(
            original_resume_data,
            improved_data,
        )
        response_warnings.extend(preserve_warnings)

        improved_data = _restore_original_dates(original_resume_data, improved_data)
        original_markdown = _get_original_markdown(resume)
        if original_markdown:
            improved_data = restore_dates_from_markdown(improved_data, original_markdown)
        improved_data = _preserve_original_skills(original_resume_data, improved_data)
        improved_data = _protect_custom_sections(original_resume_data, improved_data)

        # JD-matched career projects: explicit opt-in only (picked projects or
        # keep_projects=False). Default keeps the current section untouched.
        if replace_projects:
            try:
                career_projects = await db.list_career_projects()
                improved_data, matched_warnings = await merge_matched_projects(
                    original_data=original_resume_data,
                    improved_data=improved_data,
                    career_projects=career_projects,
                    job_keywords=job_keywords,
                    language=language,
                    selected_names=request.selected_projects,
                )
                response_warnings.extend(matched_warnings)
            except Exception as e:
                logger.warning(
                    "Matched-project merge failed, continuing without it: %s", e
                )
            merged_projects = improved_data.get("personalProjects")
            projects_baseline = (
                copy.deepcopy(merged_projects)
                if isinstance(merged_projects, list)
                else []
            )

        # Multi-pass refinement: keyword injection, AI phrase removal, alignment validation
        refinement_stats: RefinementStats | None = None
        refinement_result = None
        refinement_attempted = False
        refinement_successful = False
        try:
            # Alignment source of truth: the base resume's own data, or the resume
            # it descends from (``parent_id``) when the base is a tailored copy.
            # Multi-master model — never the single global master.
            alignment_resume = resume
            if resume.get("parent_id"):
                parent_resume = await db.get_resume(resume["parent_id"])
                if parent_resume is not None:
                    alignment_resume = parent_resume
            master_data = _get_original_resume_data(alignment_resume)
            if master_data:
                initial_match = calculate_keyword_match(improved_data, job_keywords)
                refinement_attempted = True
                refinement_result = await refine_resume(
                    initial_tailored=improved_data,
                    master_resume=master_data,
                    job_description=job["content"],
                    job_keywords=job_keywords,
                    config=RefinementConfig(),
                )
                improved_data = refinement_result.refined_data
                refinement_stats = RefinementStats(
                    passes_completed=refinement_result.passes_completed,
                    keywords_injected=(
                        len(refinement_result.keyword_analysis.injectable_keywords)
                        if refinement_result.keyword_analysis
                        else 0
                    ),
                    ai_phrases_removed=refinement_result.ai_phrases_removed,
                    alignment_violations_fixed=(
                        len(
                            [
                                v
                                for v in refinement_result.alignment_report.violations
                                if v.severity == "critical"
                            ]
                        )
                        if refinement_result.alignment_report
                        else 0
                    ),
                    initial_match_percentage=initial_match,
                    final_match_percentage=refinement_result.final_match_percentage,
                )
                refinement_successful = True
                logger.info(
                    "Refinement completed: %d passes, %d AI phrases removed",
                    refinement_result.passes_completed,
                    len(refinement_result.ai_phrases_removed),
                )
        except Exception as e:
            logger.warning("Refinement failed, using unrefined result: %s", e)
            if refinement_attempted:
                response_warnings.append(f"Refinement failed: {str(e)}")

        if replace_projects:
            improved_data, project_warnings = _restore_missing_projects(
                {"personalProjects": projects_baseline},
                improved_data,
            )
            response_warnings.extend(project_warnings)
        else:
            # Keep the user's current Projects section intact: this reverts
            # any project edits made by diff generation, keyword injection, or
            # refinement.
            improved_data = _preserve_projects(
                original_resume_data, improved_data
            )

        # Router-level guard: restore work experience if refinement lost entries
        # (defense in depth - also covers full-output fallback path)
        if master_data:
            improved_data, restore_warnings = _restore_missing_work_experience(
                master_data, improved_data
            )
            response_warnings.extend(restore_warnings)

        # Keep the whole resume in ONE language (see the preview flow).
        improved_data, language_warnings = await unify_resume_language(
            improved_data, language
        )
        response_warnings.extend(language_warnings)

        # Deterministic skill presentation: trim to JD-relevant, evidenced
        # skills and group them by category (additional.skillGroups). Runs
        # after refinement so refiner-injected JD skills survive the trim.
        improved_data, skill_warnings = trim_and_group_skills(
            improved_data, job_keywords
        )
        response_warnings.extend(skill_warnings)

        # Convert improved data to JSON string for storage
        improved_text = json.dumps(improved_data, indent=2)

        # Calculate differences between original and improved resume
        diff_summary, detailed_changes, diff_error = _calculate_diff_from_resume(
            resume,
            improved_data,
        )
        if diff_error:
            response_warnings.append(f"Could not calculate changes: {diff_error}")

        # Generate improvement suggestions
        improvements = generate_improvements(job_keywords)

        # Generate cover letter, outreach message, and title in parallel if enabled
        company_name, job_title, _ = _job_identity(job, job_keywords)
        (
            cover_letter,
            outreach_message,
            title,
            interview_prep,
            aux_warnings,
        ) = await _generate_auxiliary_messages(
            improved_data,
            job["content"],
            aux_language,
            enable_cover_letter,
            enable_outreach,
            enable_interview_prep,
            company_name=company_name,
            job_title=job_title,
            job_keywords=job_keywords,
        )
        response_warnings.extend(aux_warnings)

        # Store the tailored resume with cover letter, outreach message, and title
        tailored_resume = await db.create_resume(
            content=improved_text,
            content_type="json",
            filename=_tailored_filename(resume.get("filename")),
            is_master=False,
            parent_id=request.resume_id,
            processed_data=improved_data,
            processing_status="ready",
            cover_letter=cover_letter,
            outreach_message=outreach_message,
            interview_prep=_serialize_interview_prep(interview_prep),
            title=title,
            metadata=_inherited_design_metadata(resume),
        )

        # Store improvement record
        request_id = str(uuid4())
        await db.create_improvement(
            original_resume_id=request.resume_id,
            tailored_resume_id=tailored_resume["resume_id"],
            job_id=request.job_id,
            improvements=improvements,
        )

        await _auto_create_tracker_application(
            job_id=request.job_id,
            tailored_resume_id=tailored_resume["resume_id"],
            master_resume_id=request.resume_id,
            job=job,
            title=title,
        )

        return ImproveResumeResponse(
            request_id=request_id,
            data=ImproveResumeData(
                request_id=request_id,
                resume_id=tailored_resume["resume_id"],
                job_id=request.job_id,
                resume_preview=ResumeData.model_validate(improved_data),
                improvements=[
                    {
                        "suggestion": imp["suggestion"],
                        "lineNumber": imp.get("lineNumber"),
                    }
                    for imp in improvements
                ],
                markdownOriginal=resume["content"],
                markdownImproved=improved_text,
                cover_letter=cover_letter,
                outreach_message=outreach_message,
                interview_prep=interview_prep,
                # Diff metadata
                diff_summary=diff_summary,
                detailed_changes=detailed_changes,
                refinement_stats=refinement_stats,
                ats_score=_build_ats_score(
                    improved_data,
                    job_keywords,
                    refinement_result,
                    refinement_successful,
                ),
                warnings=response_warnings,
                refinement_attempted=refinement_attempted,
                refinement_successful=refinement_successful,
            ),
        )

    except Exception as e:
        logger.error(f"Resume improvement failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to improve resume. Please try again.",
        )


@router.patch("/{resume_id}", response_model=ResumeFetchResponse)
async def update_resume_endpoint(
    resume_id: str, resume_data: ResumeData
) -> ResumeFetchResponse:
    """Update a resume with new structured data."""
    existing = await db.get_resume(resume_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Resume not found")

    updated_data = resume_data.model_dump()
    updated_content = json.dumps(updated_data, indent=2)

    updated = await db.update_resume(
        resume_id,
        {
            "content": updated_content,
            "content_type": "json",
            "processed_data": updated_data,
            "processing_status": "ready",
        },
    )

    if not updated:
        raise HTTPException(status_code=500, detail="Failed to update resume")

    raw_resume = RawResume(
        id=None,
        content=updated["content"],
        content_type=updated["content_type"],
        created_at=updated["created_at"],
        processing_status=updated.get("processing_status", "pending"),
    )

    processed_resume = (
        ResumeData.model_validate(updated.get("processed_data"))
        if updated.get("processed_data")
        else None
    )

    return ResumeFetchResponse(
        request_id=str(uuid4()),
        data=ResumeFetchData(
            resume_id=resume_id,
            raw_resume=raw_resume,
            processed_resume=processed_resume,
            cover_letter=updated.get("cover_letter"),
            outreach_message=updated.get("outreach_message"),
            interview_prep=_parse_interview_prep(
                updated.get("interview_prep"),
                resume_id=resume_id,
            ),
            parent_id=updated.get("parent_id"),
            title=updated.get("title"),
        ),
    )


@router.post("/{resume_id}/copy", response_model=SaveAsMasterResponse)
async def copy_resume_endpoint(resume_id: str) -> SaveAsMasterResponse:
    """Create a standalone copy of a resume (not a master, no parent link).

    The copy keeps the source's content, processed data, template settings,
    cover letter/outreach/interview prep, and title (suffixed with
    " (Copy)"), so it can be edited or tailored independently.
    """
    source = await db.get_resume(resume_id)
    if not source:
        raise HTTPException(status_code=404, detail="Resume not found")

    metadata = copy.deepcopy(source.get("metadata_json") or {})
    processed = copy.deepcopy(source.get("processed_data"))
    original_markdown = source.get("original_markdown")
    base_title = (source.get("title") or source.get("filename") or "Resume").strip()
    copy_title = f"{base_title} (Copy)" if not base_title.lower().endswith("(copy)") else base_title

    created = await db.create_resume(
        content=source.get("content") or "",
        content_type=source.get("content_type") or "md",
        filename=source.get("filename"),
        is_master=False,
        parent_id=None,
        processed_data=processed,
        processing_status=source.get("processing_status") or "pending",
        cover_letter=source.get("cover_letter"),
        outreach_message=source.get("outreach_message"),
        interview_prep=source.get("interview_prep"),
        title=copy_title,
        original_markdown=original_markdown,
        metadata=metadata,
    )

    return SaveAsMasterResponse(resume_id=created["resume_id"], is_master=False)


@router.post("/{resume_id}/save-as-master", response_model=SaveAsMasterResponse)
async def save_resume_as_master(resume_id: str) -> SaveAsMasterResponse:
    """Promote a resume to master (multi-master model: no demotion).

    Mirrors the upload flow: once a resume is a master, the career profile is
    (best-effort) fulfilled from its content so future tailoring has a base.
    Idempotent — promoting an already-master resume is a no-op.
    """
    existing = await db.get_resume(resume_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Resume not found")

    if not existing.get("is_master", False):
        promoted = await db.set_master_resume(resume_id)
        if not promoted:
            raise HTTPException(status_code=500, detail="Failed to promote resume to master")

    resume = await db.get_resume(resume_id)
    if resume and resume.get("processing_status") == "ready":
        try:
            await fulfill_profile_from_resume(resume)
        except Exception as e:
            logger.error(f"Auto-fulfill from master resume failed: {e}")

    return SaveAsMasterResponse(resume_id=resume_id, is_master=True)


@router.get("/{resume_id}/pdf")
async def download_resume_pdf(
    resume_id: str,
    template: str = Query("swiss-single"),
    pageSize: str = Query("A4", pattern="^(A4|LETTER)$"),
    marginTop: int = Query(10, ge=0, le=40),
    marginBottom: int = Query(10, ge=0, le=40),
    marginLeft: int = Query(10, ge=0, le=40),
    marginRight: int = Query(10, ge=0, le=40),
    marginUnit: str = Query("mm", pattern="^(mm|percent)$"),
    sectionSpacing: int = Query(3, ge=1, le=5),
    itemSpacing: int = Query(2, ge=1, le=5),
    lineHeight: int = Query(135, ge=100, le=200),
    listLineHeight: int = Query(125, ge=100, le=200),
    dateFormat: str = Query("short", pattern="^(short|long|mmmyyyy|years)$"),
    headerAlign: str = Query("center", pattern="^(left|center|right)$"),
    dateAlign: str = Query("right", pattern="^(left|center|right)$"),
    locationAlign: str = Query("left", pattern="^(left|center|right)$"),
    skillsLayout: str = Query("comma", pattern="^(comma|list|columns)$"),
    fontSize: int = Query(3, ge=1, le=5),
    headerScale: int = Query(3, ge=1, le=5),
    headerFont: str = Query("serif", pattern="^(serif|sans-serif|mono|times-roman)$"),
    bodyFont: str = Query("sans-serif", pattern="^(serif|sans-serif|mono|times-roman)$"),
    compactMode: bool = Query(False),
    showContactIcons: bool = Query(False),
    accentColor: str = Query("blue", pattern="^(blue|green|orange|red)$"),
    customAccentColor: str | None = Query(None, pattern="^#[0-9a-fA-F]{6}$"),
    workShowBy: str = Query("position", pattern="^(company|position)$"),
    workDatesBy: str = Query("position", pattern="^(company|position|both)$"),
    workLocationBy: str = Query("company", pattern="^(company|position|none)$"),
    educationShowBy: str = Query("institution", pattern="^(degree|institution)$"),
    educationLayout: str = Query("stacked", pattern="^(stacked|inline)$"),
    bulletMarker: str = Query("•", pattern="^(\\*|-|>>|->|•)$"),
    listSeparator: str = Query(",", pattern="^(\\*|-|,|\\|)$"),
    sizeFullName: float = Query(21, ge=4, le=40),
    sizePrimaryHeading: float = Query(12, ge=4, le=40),
    sizeSecondaryHeading: float = Query(10.5, ge=4, le=40),
    sizeSectionTitle: float = Query(12.5, ge=4, le=40),
    sizeBodyCopy: float = Query(10.5, ge=4, le=40),
    sizeMinorCopy: float = Query(8, ge=4, le=40),
    weightFullName: str = Query("bold", pattern="^(light|regular|bold|extralight)$"),
    weightPrimaryHeading: str = Query("regular", pattern="^(light|regular|bold|extralight)$"),
    weightSecondaryHeading: str = Query("bold", pattern="^(light|regular|bold|extralight)$"),
    weightSectionTitle: str = Query("bold", pattern="^(light|regular|bold|extralight)$"),
    weightBodyCopy: str = Query("regular", pattern="^(light|regular|bold|extralight)$"),
    weightMinorCopy: str = Query("regular", pattern="^(light|regular|bold|extralight)$"),
    transformFullName: str = Query("as-written", pattern="^(uppercase|as-written|capitalize)$"),
    transformPrimaryHeading: str = Query(
        "as-written", pattern="^(uppercase|as-written|capitalize)$"
    ),
    transformSecondaryHeading: str = Query(
        "as-written", pattern="^(uppercase|as-written|capitalize)$"
    ),
    transformSectionTitle: str = Query("uppercase", pattern="^(uppercase|as-written|capitalize)$"),
    transformBodyCopy: str = Query("as-written", pattern="^(uppercase|as-written|capitalize)$"),
    transformMinorCopy: str = Query("as-written", pattern="^(uppercase|as-written|capitalize)$"),
    vspaceBetweenSections: float = Query(12, ge=0, le=40),
    vspaceTitlesContent: float = Query(3, ge=0, le=40),
    vspacePrimarySecondary: float = Query(3, ge=0, le=40),
    vspaceContentBlocks: float = Query(3, ge=0, le=40),
    vspaceListItems: float = Query(2, ge=0, le=40),
    borderAboveHeader: float = Query(0, ge=0, le=10),
    borderBelowHeader: float = Query(0, ge=0, le=10),
    borderSectionTitles: float = Query(1, ge=0, le=10),
    avatarShow: bool = Query(False),
    avatarShape: str = Query("circle", pattern="^(circle|rounded|square|none)$"),
    avatarSize: str = Query("medium", pattern="^(small|medium|large)$"),
    avatarBorder: float = Query(0, ge=0, le=10),
    avatarPosition: str = Query("left", pattern="^(left|center|right)$"),
    avatarInfoGap: int = Query(3, ge=1, le=5),
    lang: str | None = Query(None, pattern="^[a-z]{2}(-[A-Z]{2})?$"),
) -> Response:
    """Generate a PDF for a resume using headless Chromium.

    Accepts template settings for customization:
    - template: swiss-single, swiss-two-column, modern, modern-two-column, latex, clean, or vivid
    - pageSize: A4 or LETTER
    - marginTop/Bottom/Left/Right: page margins in mm (0-40) or percent of the
      page (0-40) when marginUnit is 'percent' (percent of height for
      top/bottom, percent of width for left/right)
    - sectionSpacing: gap between sections (1-5)
    - itemSpacing: gap between items (1-5)
    - lineHeight: text line height in percent (100-200)
    - listLineHeight: list/bullet line height in percent (100-200)
    - dateFormat: short, long, mmmyyyy, or years
    - headerAlign/dateAlign/locationAlign: left, center, or right
    - skillsLayout: comma, list, or columns
    - fontSize: base font size (1-5)
    - headerScale: header size scale (1-5)
    - headerFont: serif, sans-serif, or mono
    - bodyFont: serif, sans-serif, or mono
    - compactMode: enable tighter spacing
    - showContactIcons: show icons in contact info
    - workShowBy: field shown first in work entries (company or position)
    - workDatesBy: line carrying the date range (company, position, or both)
    - workLocationBy: line carrying the location (company, position, or none)
    - educationShowBy: field shown first in education entries (degree or institution)
    - educationLayout: stacked or inline education entries
    - bulletMarker: list bullet character (*, -, >>, ->, or the default bullet)
    - listSeparator: inline separator for skills joins (*, -, comma, or pipe)
    - sizeFullName/PrimaryHeading/SecondaryHeading/SectionTitle/BodyCopy/MinorCopy:
      text sizes in pt (4-40)
    - weight*: light, regular, bold, or extralight per text target
    - transform*: uppercase, as-written, or capitalize per text target
    - vspace*: vertical spacing controls in pt (0-40)
    - border*: border widths in pt (0 = hidden)
    - lang: locale used for print page translations
    """
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Percent margins are resolved against the page dimensions (top/bottom use
    # the page height, left/right the page width) before being handed to the
    # print page, which only understands millimeters.
    if marginUnit == "percent":
        page_width, page_height = _page_dimensions_mm(pageSize)
        marginTop = round((marginTop / 100) * page_height, 1)
        marginBottom = round((marginBottom / 100) * page_height, 1)
        marginLeft = round((marginLeft / 100) * page_width, 1)
        marginRight = round((marginRight / 100) * page_width, 1)

    # Build print URL with all settings
    params = (
        f"template={template}"
        f"&pageSize={pageSize}"
        f"&marginTop={marginTop}"
        f"&marginBottom={marginBottom}"
        f"&marginLeft={marginLeft}"
        f"&marginRight={marginRight}"
        f"&sectionSpacing={sectionSpacing}"
        f"&itemSpacing={itemSpacing}"
        f"&lineHeight={lineHeight}"
        f"&listLineHeight={listLineHeight}"
        f"&dateFormat={dateFormat}"
        f"&headerAlign={headerAlign}"
        f"&dateAlign={dateAlign}"
        f"&locationAlign={locationAlign}"
        f"&skillsLayout={skillsLayout}"
        f"&fontSize={fontSize}"
        f"&headerScale={headerScale}"
        f"&headerFont={headerFont}"
        f"&bodyFont={bodyFont}"
        f"&compactMode={str(compactMode).lower()}"
        f"&showContactIcons={str(showContactIcons).lower()}"
        f"&accentColor={accentColor}"
        f"{f'&customAccentColor={quote(customAccentColor)}' if customAccentColor else ''}"
        f"&workShowBy={workShowBy}"
        f"&workDatesBy={workDatesBy}"
        f"&workLocationBy={workLocationBy}"
        f"&educationShowBy={educationShowBy}"
        f"&educationLayout={educationLayout}"
        f"&bulletMarker={bulletMarker}"
        f"&listSeparator={listSeparator}"
        f"&sizeFullName={sizeFullName}"
        f"&sizePrimaryHeading={sizePrimaryHeading}"
        f"&sizeSecondaryHeading={sizeSecondaryHeading}"
        f"&sizeSectionTitle={sizeSectionTitle}"
        f"&sizeBodyCopy={sizeBodyCopy}"
        f"&sizeMinorCopy={sizeMinorCopy}"
        f"&weightFullName={weightFullName}"
        f"&weightPrimaryHeading={weightPrimaryHeading}"
        f"&weightSecondaryHeading={weightSecondaryHeading}"
        f"&weightSectionTitle={weightSectionTitle}"
        f"&weightBodyCopy={weightBodyCopy}"
        f"&weightMinorCopy={weightMinorCopy}"
        f"&transformFullName={transformFullName}"
        f"&transformPrimaryHeading={transformPrimaryHeading}"
        f"&transformSecondaryHeading={transformSecondaryHeading}"
        f"&transformSectionTitle={transformSectionTitle}"
        f"&transformBodyCopy={transformBodyCopy}"
        f"&transformMinorCopy={transformMinorCopy}"
        f"&vspaceBetweenSections={vspaceBetweenSections}"
        f"&vspaceTitlesContent={vspaceTitlesContent}"
        f"&vspacePrimarySecondary={vspacePrimarySecondary}"
        f"&vspaceContentBlocks={vspaceContentBlocks}"
        f"&vspaceListItems={vspaceListItems}"
        f"&borderAboveHeader={borderAboveHeader}"
        f"&borderBelowHeader={borderBelowHeader}"
        f"&borderSectionTitles={borderSectionTitles}"
        f"&avatarShow={str(avatarShow).lower()}"
        f"&avatarShape={avatarShape}"
        f"&avatarSize={avatarSize}"
        f"&avatarBorder={avatarBorder}"
        f"&avatarPosition={avatarPosition}"
        f"&avatarInfoGap={avatarInfoGap}"
    )
    if lang:
        params = f"{params}&lang={lang}"
    url = f"{settings.frontend_base_url}/print/resumes/{resume_id}?{params}"

    avatar_url = resume.get("processed_data", {}).get("personalInfo", {}).get("avatar", "")
    logger.info(
        "PDF render: resume_id=%s avatarShow=%s avatar_url=%s print_url=%s",
        resume_id,
        avatarShow,
        avatar_url or "(empty)",
        url,
    )

    # Use the exact margins provided; compact mode only affects spacing.
    pdf_margins = {
        "top": marginTop,
        "right": marginRight,
        "bottom": marginBottom,
        "left": marginLeft,
    }

    # Render PDF with margins applied to every page
    try:
        pdf_bytes = await render_resume_pdf(url, pageSize, margins=pdf_margins)
    except PDFRenderError as e:
        raise HTTPException(status_code=503, detail=str(e))

    headers = {"Content-Disposition": _pdf_content_disposition(resume, resume_id)}
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)


def _pdf_content_disposition(resume: dict[str, Any], resume_id: str) -> str:
    """Build a Content-Disposition header for a resume PDF attachment.

    Uses the resume title when available, sanitized like the frontend
    ``sanitizeFilename`` (invalid filename characters replaced, whitespace
    collapsed, ≤100 chars), falling back to ``resume_{id}.pdf``. Non-ASCII
    titles are sent both as an ASCII-folded ``filename`` and an RFC 5987
    ``filename*`` so browsers keep accents/CJK intact.
    """
    title = (resume.get("title") or "").strip()
    if title:
        safe = unicodedata.normalize("NFC", title)
        safe = re.sub(r'[/\\:*?"<>|]', "-", safe)
        safe = re.sub(r"\s+", " ", safe).strip()[:100].strip()
    else:
        safe = ""
    base = safe or f"resume_{resume_id}"
    ascii_base = (
        base.encode("ascii", "replace")
        .decode("ascii")
        .replace('"', "-")
        .replace("?", "-")
    )
    return (
        f'attachment; filename="{ascii_base}.pdf"; '
        f"filename*=UTF-8''{quote(f'{base}.pdf', safe='')}"
    )


def _page_dimensions_mm(page_size: str) -> tuple[float, float]:
    """Return (width, height) in millimeters for the supported page sizes."""
    if page_size == "LETTER":
        return (215.9, 279.4)
    return (210.0, 297.0)


@router.delete("/{resume_id}")
async def delete_resume(resume_id: str) -> dict:
    """Delete a resume by ID."""
    if not await db.delete_resume(resume_id):
        raise HTTPException(status_code=404, detail="Resume not found")

    return {"message": "Resume deleted successfully"}


@router.post("/{resume_id}/retry-processing", response_model=ResumeUploadResponse)
async def retry_processing(resume_id: str) -> ResumeUploadResponse:
    """Retry AI processing for a failed or stuck resume.

    Re-runs parse_resume_to_json() on the stored markdown content.
    Works for resumes with processing_status == "failed" or "processing".
    """
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    if resume.get("processing_status") not in ("failed", "processing"):
        raise HTTPException(
            status_code=400,
            detail="Only resumes with 'failed' or 'processing' status can be retried.",
        )

    markdown_content = resume.get("content", "")
    if not markdown_content:
        raise HTTPException(
            status_code=400,
            detail="Resume has no stored content to re-process.",
        )

    try:
        processed_data = await parse_resume_to_json(markdown_content)
        await db.update_resume(
            resume_id,
            {
                "processed_data": processed_data,
                "processing_status": "ready",
            },
        )
        return ResumeUploadResponse(
            message="Resume processing succeeded on retry",
            request_id=str(uuid4()),
            resume_id=resume_id,
            processing_status="ready",
            is_master=resume.get("is_master", False),
        )
    except Exception as e:
        logger.warning(f"Retry processing failed for resume {resume_id}: {e}")
        await db.update_resume(resume_id, {"processing_status": "failed"})
        return ResumeUploadResponse(
            message="Retry processing failed",
            request_id=str(uuid4()),
            resume_id=resume_id,
            processing_status="failed",
            is_master=resume.get("is_master", False),
        )


@router.patch("/{resume_id}/cover-letter")
async def update_cover_letter(
    resume_id: str, request: UpdateCoverLetterRequest
) -> dict:
    """Update the cover letter for a resume."""
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    await db.update_resume(resume_id, {"cover_letter": request.content})
    return {"message": "Cover letter updated successfully"}


@router.patch("/{resume_id}/outreach-message")
async def update_outreach_message(
    resume_id: str, request: UpdateOutreachMessageRequest
) -> dict:
    """Update the outreach message for a resume."""
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    await db.update_resume(resume_id, {"outreach_message": request.content})
    return {"message": "Outreach message updated successfully"}


@router.patch("/{resume_id}/title")
async def update_title(resume_id: str, request: UpdateTitleRequest) -> dict:
    """Update the title for a resume."""
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    title = request.title.strip()[:80]
    await db.update_resume(resume_id, {"title": title})
    return {"message": "Title updated successfully"}


@router.post(
    "/{resume_id}/generate-cover-letter", response_model=GenerateContentResponse
)
async def generate_cover_letter_endpoint(
    resume_id: str,
    request: GenerateContentRequest | None = None,
) -> GenerateContentResponse:
    """Generate a cover letter on-demand.

    This endpoint allows users to generate a cover letter after a resume has been
    tailored, without needing to re-tailor the entire resume. It requires:
    - The resume must be a tailored resume (has parent_id)
    - The resume must have an associated job context in the improvements table
    """
    # Get the resume
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Resume data
    resume_data = resume.get("processed_data")
    if not resume_data:
        raise HTTPException(
            status_code=400,
            detail="Resume has no processed data. Please re-upload the resume.",
        )

    # Job context is optional: tailored resumes get a job-specific letter,
    # anything else gets a general "who I am + my projects" introduction.
    job = None
    if resume.get("parent_id"):
        improvement = await db.get_improvement_by_tailored_resume(resume_id)
        if improvement:
            job = await db.get_job(improvement["job_id"])

    if job is None:
        try:
            content = await generate_general_cover_letter(
                resume_data,
                get_content_language(),
                instruction=request.instruction if request else None,
            )
        except Exception as e:
            logger.error(f"General cover letter generation failed: {e}")
            if is_transient_llm_error(e):
                raise HTTPException(
                    status_code=503,
                    detail="The AI model is overloaded right now. "
                    "Please try again in a minute.",
                )
            raise HTTPException(
                status_code=500,
                detail="Failed to generate cover letter. Please try again.",
            )
        await db.update_resume(resume_id, {"cover_letter": content})
        return GenerateContentResponse(
            content=content,
            message="Cover letter generated successfully",
        )

    language = resolve_correspondence_language(job["content"])
    company_name, job_title, job_keywords = _job_identity(job)

    # Generate cover letter
    try:
        cover_letter_content = await generate_cover_letter(
            resume_data,
            job["content"],
            language,
            instruction=request.instruction if request else None,
            company_name=company_name,
            job_title=job_title,
            job_keywords=job_keywords,
        )
    except Exception as e:
        logger.error(f"Cover letter generation failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to generate cover letter. Please try again.",
        )

    # Save to resume record
    await db.update_resume(resume_id, {"cover_letter": cover_letter_content})

    return GenerateContentResponse(
        content=cover_letter_content,
        message="Cover letter generated successfully",
    )


@router.post("/{resume_id}/generate-outreach", response_model=GenerateContentResponse)
async def generate_outreach_endpoint(
    resume_id: str,
    request: GenerateContentRequest | None = None,
) -> GenerateContentResponse:
    """Generate an outreach message on-demand for an existing tailored resume.

    This endpoint allows users to generate a cold outreach message after a resume
    has been tailored. It requires:
    - The resume must be a tailored resume (has parent_id)
    - The resume must have an associated job context in the improvements table
    """
    # Get the resume
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Check if it's a tailored resume (has parent_id)
    if not resume.get("parent_id"):
        raise HTTPException(
            status_code=400,
            detail="Outreach message can only be generated for tailored resumes. "
            "Please tailor this resume to a job description first.",
        )

    # Get improvement record to find the job_id
    improvement = await db.get_improvement_by_tailored_resume(resume_id)
    if not improvement:
        raise HTTPException(
            status_code=400,
            detail="No job context found for this resume. "
            "The resume may have been created before job tracking was implemented.",
        )

    # Get the job description
    job = await db.get_job(improvement["job_id"])
    if not job:
        raise HTTPException(
            status_code=404,
            detail="The associated job description was not found.",
        )

    # Get resume data
    resume_data = resume.get("processed_data")
    if not resume_data:
        raise HTTPException(
            status_code=400,
            detail="Resume has no processed data. Please re-upload the resume.",
        )

    language = resolve_correspondence_language(job["content"])
    company_name, job_title, job_keywords = _job_identity(job)

    # Generate outreach message
    try:
        outreach_content = await generate_outreach_message(
            resume_data,
            job["content"],
            language,
            instruction=request.instruction if request else None,
            company_name=company_name,
            job_title=job_title,
            job_keywords=job_keywords,
        )
    except Exception as e:
        logger.error(f"Outreach message generation failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to generate outreach message. Please try again.",
        )

    # Save to resume record
    await db.update_resume(resume_id, {"outreach_message": outreach_content})

    return GenerateContentResponse(
        content=outreach_content,
        message="Outreach message generated successfully",
    )


@router.post(
    "/{resume_id}/generate-interview-prep",
    response_model=GenerateInterviewPrepResponse,
)
async def generate_interview_prep_endpoint(
    resume_id: str,
    request: GenerateContentRequest | None = None,
) -> GenerateInterviewPrepResponse:
    """Generate interview preparation on-demand for an existing tailored resume."""
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    if not resume.get("parent_id"):
        raise HTTPException(
            status_code=400,
            detail="Interview preparation can only be generated for tailored resumes. "
            "Please tailor this resume to a job description first.",
        )

    improvement = await db.get_improvement_by_tailored_resume(resume_id)
    if not improvement:
        raise HTTPException(
            status_code=400,
            detail="No job context found for this resume. "
            "The resume may have been created before job tracking was implemented.",
        )

    job = await db.get_job(improvement["job_id"])
    if not job:
        raise HTTPException(
            status_code=404,
            detail="The associated job description was not found.",
        )

    resume_data = resume.get("processed_data")
    if not resume_data:
        raise HTTPException(
            status_code=400,
            detail="Resume has no processed data. Please re-upload the resume.",
        )

    language = resolve_correspondence_language(job["content"])

    try:
        interview_prep = await generate_interview_prep(
            resume_data,
            job["content"],
            language,
            instruction=request.instruction if request else None,
        )
    except Exception as e:
        logger.exception("Interview preparation generation failed: %s", e)
        raise HTTPException(
            status_code=500,
            detail="Failed to generate interview preparation. Please try again.",
        )

    await db.update_resume(
        resume_id,
        {"interview_prep": _serialize_interview_prep(interview_prep)},
    )

    return GenerateInterviewPrepResponse(
        interview_prep=interview_prep,
        message="Interview preparation generated successfully",
    )


@router.get("/{resume_id}/job-description")
async def get_job_description_for_resume(
    resume_id: str,
    ensure_keywords: bool = Query(False),
) -> dict:
    """Get the job description used to tailor this resume.

    This endpoint retrieves the original job description that was used
    to tailor a resume. Only works for tailored resumes (those with parent_id).

    With ``ensure_keywords=true`` and no stored keywords, they are extracted
    (LLM, memoized) and saved on the job; failures just return an empty list.
    """
    # Get the resume
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Check if it's a tailored resume (has parent_id)
    if not resume.get("parent_id"):
        raise HTTPException(
            status_code=400,
            detail="Job description is only available for tailored resumes.",
        )

    # Get improvement record to find the job_id
    improvement = await db.get_improvement_by_tailored_resume(resume_id)
    if not improvement:
        raise HTTPException(
            status_code=400,
            detail="No job context found for this resume. "
            "The resume may have been created before job tracking was implemented.",
        )

    # Get the job description
    job = await db.get_job(improvement["job_id"])
    if not job:
        raise HTTPException(
            status_code=404,
            detail="The associated job description was not found.",
        )

    # Surface company/role/website/industry from the job record.
    # For older jobs the fields may only exist inside job_keywords.
    kw = job.get("job_keywords") or {}

    if ensure_keywords and not kw and (job.get("content") or "").strip():
        try:
            kw = await asyncio.wait_for(extract_job_keywords(job["content"]), timeout=45)
            if kw:
                await db.update_job(job["job_id"], {"job_keywords": kw})
        except Exception as e:
            logger.warning(f"On-demand job keyword extraction failed: {e}")
            kw = {}

    # Curated keyword list (same sources the backend ATS scorer uses) so the
    # builder's live score matches instead of treating every JD word as a keyword.
    curated: list[str] = []
    seen: set[str] = set()
    for field in ("required_skills", "preferred_skills", "keywords"):
        values = kw.get(field) or []
        if not isinstance(values, list):
            continue
        for value in values:
            if not isinstance(value, str):
                continue
            cleaned = value.strip()
            if cleaned and cleaned.lower() not in seen:
                seen.add(cleaned.lower())
                curated.append(cleaned)

    return {
        "job_id": job["job_id"],
        "content": job["content"],
        "company": job.get("company") or kw.get("company") or "",
        "role": job.get("role") or kw.get("role") or "",
        "website": job.get("website") or kw.get("website") or "",
        "industry": job.get("industry") or kw.get("industry") or "",
        "keywords": curated,
    }


@router.get("/{resume_id}/cover-letter/pdf")
async def download_cover_letter_pdf(
    resume_id: str,
    pageSize: str | None = Query(None, pattern="^(A4|LETTER)$"),
    lang: str | None = Query(None, pattern="^[a-z]{2}(-[A-Z]{2})?$"),
) -> Response:
    """Generate a PDF for a cover letter using headless Chromium.

    The print page loads the persisted ``cover_letter_settings`` itself, so the
    PDF matches the builder's live preview without any style query params.

    Args:
        resume_id: The ID of the resume containing the cover letter
        pageSize: A4 or LETTER; overrides the stored setting when given,
            otherwise the stored ``cover_letter_settings.pageSize`` (default A4)
        lang: locale used for print page translations
    """
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    cover_letter = resume.get("cover_letter")
    if not cover_letter:
        raise HTTPException(
            status_code=404, detail="No cover letter found for this resume"
        )

    if pageSize is None:
        stored = resume.get("cover_letter_settings")
        stored_size = stored.get("pageSize") if isinstance(stored, dict) else None
        pageSize = stored_size if stored_size in ("A4", "LETTER") else "A4"

    # Build print URL (same pattern as resume PDF)
    url = f"{settings.frontend_base_url}/print/cover-letter/{resume_id}?pageSize={pageSize}"
    if lang:
        url = f"{url}&lang={lang}"

    # Render PDF with cover letter selector
    try:
        pdf_bytes = await render_resume_pdf(
            url, pageSize, selector=".cover-letter-print"
        )
    except PDFRenderError as e:
        raise HTTPException(status_code=503, detail=str(e))

    headers = {
        "Content-Disposition": f'attachment; filename="cover_letter_{resume_id}.pdf"'
    }
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)


# ---------------------------------------------------------------------------
# Batch upload & bulk export
# ---------------------------------------------------------------------------

MAX_BATCH_FILES = 10


@router.post("/upload/batch", response_model=list[BatchUploadResultItem])
async def upload_resumes_batch(
    files: list[UploadFile] = File(...),
) -> list[BatchUploadResultItem]:
    """Upload and process multiple resume files (PDF/DOCX) at once.

    Each file goes through the same pipeline as a single upload:
    parse to Markdown → optional LLM parse to structured JSON.
    No file is auto-promoted to master.
    """
    if len(files) > MAX_BATCH_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Too many files. Maximum: {MAX_BATCH_FILES}",
        )

    results: list[BatchUploadResultItem] = []

    for upload_file in files:
        filename = upload_file.filename or "resume.pdf"

        # Validate file type
        if upload_file.content_type not in ALLOWED_TYPES:
            results.append(
                BatchUploadResultItem(
                    filename=filename,
                    error=f"Invalid file type: {upload_file.content_type}",
                )
            )
            continue

        # Read and validate size
        content = await upload_file.read()
        if len(content) > MAX_FILE_SIZE:
            results.append(
                BatchUploadResultItem(
                    filename=filename,
                    error=f"File too large. Maximum: {MAX_FILE_SIZE // (1024 * 1024)}MB",
                )
            )
            continue

        if len(content) == 0:
            results.append(
                BatchUploadResultItem(filename=filename, error="Empty file")
            )
            continue

        # Convert to markdown
        try:
            markdown_content = await parse_document(content, filename)
        except Exception as e:
            logger.error(f"Document parsing failed for {filename}: {e}")
            results.append(
                BatchUploadResultItem(
                    filename=filename,
                    error="Failed to parse document",
                )
            )
            continue

        if not markdown_content or not markdown_content.strip():
            results.append(
                BatchUploadResultItem(
                    filename=filename,
                    error="Could not extract text from file",
                )
            )
            continue

        # Store in database
        resume = await db.create_resume_atomic_master(
            content=markdown_content,
            content_type="md",
            filename=filename,
            processed_data=None,
            processing_status="processing",
            original_markdown=markdown_content,
            as_master=False,
        )

        # Try LLM parse
        try:
            processed_data = await parse_resume_to_json(markdown_content)
            await db.update_resume(
                resume["resume_id"],
                {
                    "processed_data": processed_data,
                    "processing_status": "ready",
                },
            )
            results.append(
                BatchUploadResultItem(
                    filename=filename,
                    resume_id=resume["resume_id"],
                    processing_status="ready",
                )
            )
        except Exception as e:
            logger.warning(f"Resume parsing to JSON failed for {filename}: {e}")
            await db.update_resume(
                resume["resume_id"], {"processing_status": "failed"}
            )
            results.append(
                BatchUploadResultItem(
                    filename=filename,
                    resume_id=resume["resume_id"],
                    processing_status="failed",
                    error="LLM parsing failed",
                )
            )

    return results


@router.get("/export/all-pdf")
async def export_all_resumes_pdf(
    filter: str = Query("all", pattern="^(all|masters|tailored)$"),
) -> Response:
    """Export ready resumes as a ZIP of PDF files.

    Args:
        filter: "all", "masters", or "tailored"

    Each resume is rendered with its own template_settings (fonts, layout, etc.)
    via the shared Playwright browser, up to 5 in parallel.
    """
    import io
    import zipfile

    CONCURRENT_LIMIT = 5

    resumes = await db.list_resumes()
    ready_resumes = [r for r in resumes if r.get("processing_status") == "ready"]

    if filter == "masters":
        ready_resumes = [r for r in ready_resumes if r.get("is_master")]
    elif filter == "tailored":
        ready_resumes = [r for r in ready_resumes if not r.get("is_master")]

    if not ready_resumes:
        raise HTTPException(
            status_code=404, detail="No ready resumes to export"
        )

    # Fetch full resume data (with template_settings) for each
    full_resumes: list[dict[str, Any]] = []
    for r in ready_resumes:
        full = await db.get_resume(r["resume_id"])
        if full:
            full_resumes.append(full)

    semaphore = asyncio.Semaphore(CONCURRENT_LIMIT)

    def _build_print_url(resume: dict[str, Any]) -> str:
        """Build the frontend print URL with all template settings."""
        resume_id = resume["resume_id"]
        ts = resume.get("template_settings") or {}

        def _get(*keys: str, default: Any = "") -> Any:
            val = ts
            for k in keys:
                if isinstance(val, dict):
                    val = val.get(k)
                else:
                    return default
            return val if val is not None else default

        def _bool(val: Any) -> str:
            return str(bool(val)).lower()

        params = (
            f"template={_get('template', default='swiss-single')}"
            f"&pageSize={_get('pageSize', default='A4')}"
            f"&marginTop={_get('margins', 'top', default=10)}"
            f"&marginBottom={_get('margins', 'bottom', default=10)}"
            f"&marginLeft={_get('margins', 'left', default=10)}"
            f"&marginRight={_get('margins', 'right', default=10)}"
            f"&sectionSpacing={_get('spacing', 'section', default=3)}"
            f"&itemSpacing={_get('spacing', 'item', default=2)}"
            f"&lineHeight={_get('lineHeight', default=135)}"
            f"&listLineHeight={_get('listLineHeight', default=125)}"
            f"&dateFormat={_get('dateFormat', default='short')}"
            f"&headerAlign={_get('alignment', 'header', default='center')}"
            f"&dateAlign={_get('alignment', 'date', default='right')}"
            f"&locationAlign={_get('alignment', 'location', default='left')}"
            f"&skillsLayout={_get('skillsLayout', default='comma')}"
            f"&fontSize={_get('fontSize', 'base', default=3)}"
            f"&headerScale={_get('fontSize', 'headerScale', default=3)}"
            f"&headerFont={_get('fontSize', 'headerFont', default='serif')}"
            f"&bodyFont={_get('fontSize', 'bodyFont', default='sans-serif')}"
            f"&compactMode={_bool(_get('compactMode', default=False))}"
            f"&showContactIcons={_bool(_get('showContactIcons', default=False))}"
            f"&accentColor={_get('accentColor', default='blue')}"
        )
        custom_color = _get("customAccentColor", default=None)
        if custom_color:
            params += f"&customAccentColor={quote(custom_color)}"

        params += (
            f"&workShowBy={_get('workExperience', 'showBy', default='position')}"
            f"&workDatesBy={_get('workExperience', 'datesBy', default='position')}"
            f"&workLocationBy={_get('workExperience', 'locationBy', default='company')}"
            f"&educationShowBy={_get('education', 'showBy', default='institution')}"
            f"&educationLayout={_get('education', 'layout', default='stacked')}"
            f"&bulletMarker={_get('advanced', 'bulletMarker', default='•')}"
            f"&listSeparator={_get('advanced', 'listSeparator', default=',')}"
            f"&sizeFullName={_get('advanced', 'textSizes', 'fullName', default=21)}"
            f"&sizePrimaryHeading={_get('advanced', 'textSizes', 'primaryHeading', default=12)}"
            f"&sizeSecondaryHeading={_get('advanced', 'textSizes', 'secondaryHeading', default=10.5)}"
            f"&sizeSectionTitle={_get('advanced', 'textSizes', 'sectionTitle', default=12.5)}"
            f"&sizeBodyCopy={_get('advanced', 'textSizes', 'bodyCopy', default=10.5)}"
            f"&sizeMinorCopy={_get('advanced', 'textSizes', 'minorCopy', default=8)}"
            f"&weightFullName={_get('advanced', 'textWeights', 'fullName', default='bold')}"
            f"&weightPrimaryHeading={_get('advanced', 'textWeights', 'primaryHeading', default='regular')}"
            f"&weightSecondaryHeading={_get('advanced', 'textWeights', 'secondaryHeading', default='bold')}"
            f"&weightSectionTitle={_get('advanced', 'textWeights', 'sectionTitle', default='bold')}"
            f"&weightBodyCopy={_get('advanced', 'textWeights', 'bodyCopy', default='regular')}"
            f"&weightMinorCopy={_get('advanced', 'textWeights', 'minorCopy', default='regular')}"
            f"&transformFullName={_get('advanced', 'textTransforms', 'fullName', default='as-written')}"
            f"&transformPrimaryHeading={_get('advanced', 'textTransforms', 'primaryHeading', default='as-written')}"
            f"&transformSecondaryHeading={_get('advanced', 'textTransforms', 'secondaryHeading', default='as-written')}"
            f"&transformSectionTitle={_get('advanced', 'textTransforms', 'sectionTitle', default='uppercase')}"
            f"&transformBodyCopy={_get('advanced', 'textTransforms', 'bodyCopy', default='as-written')}"
            f"&transformMinorCopy={_get('advanced', 'textTransforms', 'minorCopy', default='as-written')}"
            f"&vspaceBetweenSections={_get('advanced', 'verticalSpacing', 'betweenSections', default=12)}"
            f"&vspaceTitlesContent={_get('advanced', 'verticalSpacing', 'titlesContent', default=3)}"
            f"&vspacePrimarySecondary={_get('advanced', 'verticalSpacing', 'primarySecondaryHeadings', default=3)}"
            f"&vspaceContentBlocks={_get('advanced', 'verticalSpacing', 'contentBlocks', default=3)}"
            f"&vspaceListItems={_get('advanced', 'verticalSpacing', 'listItems', default=2)}"
            f"&borderAboveHeader={_get('advanced', 'borders', 'aboveHeader', 'thickness', default=0)}"
            f"&borderBelowHeader={_get('advanced', 'borders', 'belowHeader', 'thickness', default=0)}"
            f"&borderSectionTitles={_get('advanced', 'borders', 'sectionTitles', 'thickness', default=1)}"
            f"&avatarShow={_bool(_get('avatar', 'show', default=False))}"
            f"&avatarShape={_get('avatar', 'shape', default='circle')}"
            f"&avatarSize={_get('avatar', 'size', default='medium')}"
            f"&avatarBorder={_get('avatar', 'border', default=0)}"
            f"&avatarPosition={_get('avatar', 'position', default='left')}"
            f"&avatarInfoGap={_get('avatar', 'infoGap', default=3)}"
        )

        return f"{settings.frontend_base_url}/print/resumes/{resume_id}?{params}"

    async def _render_one(
        resume: dict[str, Any],
    ) -> tuple[str, bytes | None, str | None]:
        resume_id = resume["resume_id"]
        is_master = resume.get("is_master", False)
        title = resume.get("title") or resume.get("filename") or resume_id
        safe_name = (
            title.strip().replace(" ", "_")
            .replace("/", "_")
            .replace("\\", "_")
        )
        prefix = "Master" if is_master else "Tailored"
        pdf_filename = f"{prefix}_{safe_name}.pdf"
        url = _build_print_url(resume)

        async with semaphore:
            try:
                pdf_bytes = await render_resume_pdf(
                    url, page_size="A4", selector=".resume-print"
                )
                return pdf_filename, pdf_bytes, None
            except Exception as e:
                return pdf_filename, None, f"{resume_id} ({title}): {e}"

    tasks = [_render_one(r) for r in full_resumes]
    results = await asyncio.gather(*tasks)

    zip_buffer = io.BytesIO()
    errors: list[str] = []

    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for pdf_filename, pdf_bytes, error in results:
            if error:
                errors.append(error)
            elif pdf_bytes:
                zf.writestr(pdf_filename, pdf_bytes)

        if errors:
            zf.writestr("errors.txt", "\n".join(errors))

    zip_buffer.seek(0)
    return Response(
        content=zip_buffer.read(),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="resumes_export.zip"'
        },
    )
