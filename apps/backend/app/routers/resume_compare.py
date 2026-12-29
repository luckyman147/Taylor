"""Compare two resumes against a job description (deterministic, no LLM scoring)."""

import logging
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.database import db
from app.services.ats import compute_ats_score
from app.services.improver import extract_job_keywords
from app.services.refiner import analyze_keyword_gaps, calculate_keyword_match

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/resume-compare", tags=["Resume Compare"])

TIE_MARGIN = 1.0  # overall-score difference below which we call it a tie


class CompareRequest(BaseModel):
    resume_a_id: str
    resume_b_id: str
    job_description: str = Field(min_length=20, max_length=20000)


class ResumeScore(BaseModel):
    resume_id: str
    title: str
    overall_score: float
    keyword_match: float
    skills_coverage: float
    section_completeness: float
    quantification: float
    action_verbs: float
    missing_keywords: list[str]


class CompareResponse(BaseModel):
    a: ResumeScore
    b: ResumeScore
    winner: str  # "a" | "b" | "tie"
    reasons: list[str]


_LABELS = {
    "keyword_match": "keyword match",
    "skills_coverage": "skills coverage",
    "section_completeness": "section completeness",
    "quantification": "quantified results",
    "action_verbs": "action verbs",
}


def _title(resume: dict[str, Any]) -> str:
    return str(resume.get("title") or resume.get("filename") or resume["resume_id"])


def _score(
    resume: dict[str, Any], data: dict[str, Any], keywords: dict[str, Any]
) -> ResumeScore:
    gaps = analyze_keyword_gaps(keywords, data, data)
    match = calculate_keyword_match(data, keywords)
    ats = compute_ats_score(
        refined_resume=data,
        job_keywords=keywords,
        keyword_match_percentage=match,
        missing_keywords=gaps.missing_keywords,
        injectable_keywords=[],
    )
    sub = ats["sub_scores"]
    return ResumeScore(
        resume_id=resume["resume_id"],
        title=_title(resume),
        overall_score=ats["overall_score"],
        missing_keywords=sorted(gaps.missing_keywords)[:15],
        **sub,
    )


def build_comparison(a: ResumeScore, b: ResumeScore) -> tuple[str, list[str]]:
    """Pick a winner and explain it from the biggest sub-score differences."""
    diff = a.overall_score - b.overall_score
    if abs(diff) < TIE_MARGIN:
        return "tie", ["The two resumes score about the same for this job."]
    winner, loser, key = (a, b, "a") if diff > 0 else (b, a, "b")
    deltas = sorted(
        (
            (getattr(winner, f) - getattr(loser, f), f)
            for f in _LABELS
            if getattr(winner, f) - getattr(loser, f) >= 5
        ),
        reverse=True,
    )
    reasons = [
        f"Higher {_LABELS[f]} ({getattr(winner, f):.0f} vs {getattr(loser, f):.0f})."
        for _, f in deltas[:3]
    ]
    fewer = len(loser.missing_keywords) - len(winner.missing_keywords)
    if fewer > 0:
        reasons.append(f"Misses {fewer} fewer job keywords.")
    return key, reasons or ["Slightly higher overall ATS score."]


async def _load(resume_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    resume = await db.get_resume(resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    data = resume.get("processed_data")
    if not isinstance(data, dict) or not data:
        raise HTTPException(
            status_code=422, detail="Resume has no structured data to compare yet."
        )
    return resume, data


@router.post("", response_model=CompareResponse)
async def compare_resumes(payload: CompareRequest) -> CompareResponse:
    """Score two resumes against a job description and pick the better fit."""
    if payload.resume_a_id == payload.resume_b_id:
        raise HTTPException(status_code=422, detail="Choose two different resumes.")
    resume_a, data_a = await _load(payload.resume_a_id)
    resume_b, data_b = await _load(payload.resume_b_id)
    try:
        keywords = await extract_job_keywords(payload.job_description)
        a = _score(resume_a, data_a, keywords)
        b = _score(resume_b, data_b, keywords)
    except Exception as e:
        logger.error("Resume comparison failed: %s", e)
        raise HTTPException(status_code=500, detail="Comparison failed. Please try again.")
    winner, reasons = build_comparison(a, b)
    return CompareResponse(a=a, b=b, winner=winner, reasons=reasons)
