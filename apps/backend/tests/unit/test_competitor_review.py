"""Unit tests for the competitor review ATS scoring and endpoint mapping."""

from unittest.mock import AsyncMock, patch

import pytest

from app.routers.competitor_review import (
    CompetitorReviewRequest,
    _score,
    competitor_review,
)


def test_score_sums_and_clamps_each_item() -> None:
    raw = {
        "keyword_match": 99,  # clamped to 45
        "skills_backed": 10,
        "quantified_impact": -5,  # clamped to 0
        "project_relevance": "7",
        "format_quality": "bad",  # invalid -> 0
        "duration_location": 5,
    }
    assert _score(raw) == 45 + 10 + 0 + 7 + 0 + 5


def test_score_handles_non_dict() -> None:
    assert _score(None) == 0


@pytest.mark.asyncio
async def test_endpoint_maps_llm_output() -> None:
    llm_out = {
        "weak_points": ["No metrics", ""],
        "exact_changes": [{"section": "Skills", "change": "Add FastAPI"}, "junk"],
        "improved_summary": "Backend dev.",
        "ats_before": {"keyword_match": 20},
        "ats_after": {"keyword_match": 35, "skills_backed": 10},
    }
    with patch(
        "app.routers.competitor_review.complete_json", new=AsyncMock(return_value=llm_out)
    ):
        res = await competitor_review(
            CompetitorReviewRequest(
                resume_data={"summary": "x"}, job_description="Looking for a backend developer."
            )
        )
    assert res.weak_points == ["No metrics"]
    assert [c.section for c in res.exact_changes] == ["Skills"]
    assert res.ats_before == 20
    assert res.ats_after == 45
