"""Unit tests for the resume comparison endpoint."""

from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from app.routers.resume_compare import (
    CompareRequest,
    ResumeScore,
    build_comparison,
    compare_resumes,
)

JD = "We need a backend developer with Python, FastAPI and PostgreSQL experience."
KEYWORDS = {"required_skills": ["Python", "FastAPI", "PostgreSQL"], "preferred_skills": [], "keywords": []}

STRONG = {
    "personalInfo": {"name": "A"},
    "summary": "Backend developer using Python, FastAPI and PostgreSQL.",
    "workExperience": [
        {"title": "Dev", "company": "X", "description": ["Built Python FastAPI services on PostgreSQL, cutting latency 40%"]}
    ],
    "additional": {"technicalSkills": ["Python", "FastAPI", "PostgreSQL"]},
}
WEAK = {
    "personalInfo": {"name": "B"},
    "summary": "Designer.",
    "workExperience": [{"title": "Designer", "company": "Y", "description": ["Did design work"]}],
    "additional": {"technicalSkills": ["Figma"]},
}


def _score(overall: float, **kw: float) -> ResumeScore:
    base = dict(
        keyword_match=50, skills_coverage=50, section_completeness=50,
        quantification=50, action_verbs=50, missing_keywords=[],
    )
    base.update(kw)
    return ResumeScore(resume_id="x", title="t", overall_score=overall, **base)


def test_build_comparison_tie_within_margin() -> None:
    winner, reasons = build_comparison(_score(70.0), _score(69.5))
    assert winner == "tie" and reasons


def test_build_comparison_explains_winner() -> None:
    a = _score(60, keyword_match=40)
    b = _score(80, keyword_match=90, missing_keywords=[])
    winner, reasons = build_comparison(a, b)
    assert winner == "b"
    assert any("keyword match" in r for r in reasons)


@pytest.mark.asyncio
async def test_compare_picks_better_resume() -> None:
    resumes = {
        "a": {"resume_id": "a", "title": "Strong", "processed_data": STRONG},
        "b": {"resume_id": "b", "title": "Weak", "processed_data": WEAK},
    }
    with (
        patch("app.routers.resume_compare.db.get_resume", new=AsyncMock(side_effect=lambda i: resumes.get(i))),
        patch("app.routers.resume_compare.extract_job_keywords", new=AsyncMock(return_value=KEYWORDS)),
    ):
        res = await compare_resumes(CompareRequest(resume_a_id="a", resume_b_id="b", job_description=JD))
    assert res.winner == "a"
    assert res.a.overall_score > res.b.overall_score
    assert "Python" in res.b.missing_keywords


@pytest.mark.asyncio
async def test_compare_rejects_missing_data_and_same_resume() -> None:
    with patch(
        "app.routers.resume_compare.db.get_resume",
        new=AsyncMock(return_value={"resume_id": "a", "processed_data": None}),
    ):
        with pytest.raises(HTTPException) as e:
            await compare_resumes(CompareRequest(resume_a_id="a", resume_b_id="b", job_description=JD))
        assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        await compare_resumes(CompareRequest(resume_a_id="a", resume_b_id="a", job_description=JD))
    assert e.value.status_code == 422
