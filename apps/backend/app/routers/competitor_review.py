"""CV competitor review: weak points, competitor gap, fixes and ATS score."""

import json
import logging
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config_cache import get_content_language
from app.llm import complete_json, is_transient_llm_error
from app.prompts.competitor_review import COMPETITOR_REVIEW_PROMPT
from app.prompts.templates import get_language_name

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/competitor-review", tags=["Competitor Review"])

ATS_MAX: dict[str, int] = {
    "keyword_match": 45,
    "skills_backed": 15,
    "quantified_impact": 15,
    "project_relevance": 10,
    "format_quality": 10,
    "duration_location": 5,
}


class CompetitorReviewRequest(BaseModel):
    resume_data: dict[str, Any]
    job_description: str = Field(min_length=20, max_length=20000)


class ExactChange(BaseModel):
    section: str = ""
    change: str = ""


class CompetitorReviewResponse(BaseModel):
    weak_points: list[str] = []
    competitor_has: list[str] = []
    already_level: list[str] = []
    exact_changes: list[ExactChange] = []
    improved_summary: str = ""
    to_confirm: list[str] = []
    ats_before: int = 0
    ats_after: int = 0
    raise_score_tips: list[str] = []


def _score(raw: Any) -> int:
    """Sum rubric items, clamping each to its maximum."""
    if not isinstance(raw, dict):
        return 0
    total = 0
    for key, cap in ATS_MAX.items():
        try:
            value = int(raw.get(key, 0))
        except (TypeError, ValueError):
            value = 0
        total += max(0, min(cap, value))
    return total


def _strings(raw: Any) -> list[str]:
    if not isinstance(raw, list):
        return []
    return [str(x) for x in raw if str(x).strip()]


@router.post("", response_model=CompetitorReviewResponse)
async def competitor_review(payload: CompetitorReviewRequest) -> CompetitorReviewResponse:
    """Play the strongest competing candidate and score the CV against the job."""
    language = get_language_name(get_content_language())
    prompt = COMPETITOR_REVIEW_PROMPT.format(
        job_description=payload.job_description,
        resume_data=json.dumps(payload.resume_data, ensure_ascii=False),
        output_language=language,
    )
    try:
        data = await complete_json(prompt, max_tokens=4096, schema_type="enrichment")
    except Exception as e:
        logger.error("Competitor review failed: %s", e)
        if is_transient_llm_error(e):
            raise HTTPException(
                status_code=503,
                detail="The AI service is busy right now. Please try again in a moment.",
                headers={"Retry-After": "10"},
            )
        raise HTTPException(status_code=500, detail="Review failed. Please try again.")

    changes = [
        ExactChange(section=str(c.get("section", "")), change=str(c.get("change", "")))
        for c in (data.get("exact_changes") or [])
        if isinstance(c, dict)
    ]
    return CompetitorReviewResponse(
        weak_points=_strings(data.get("weak_points")),
        competitor_has=_strings(data.get("competitor_has")),
        already_level=_strings(data.get("already_level")),
        exact_changes=changes,
        improved_summary=str(data.get("improved_summary") or ""),
        to_confirm=_strings(data.get("to_confirm")),
        ats_before=_score(data.get("ats_before")),
        ats_after=_score(data.get("ats_after")),
        raise_score_tips=_strings(data.get("raise_score_tips")),
    )
