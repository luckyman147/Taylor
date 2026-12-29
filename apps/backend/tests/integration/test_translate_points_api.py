"""Integration tests for POST /enrichment/translate-points."""

from unittest.mock import AsyncMock, patch

from httpx import ASGITransport, AsyncClient

from app.main import app


async def _post(payload: dict, llm_result: dict):
    transport = ASGITransport(app=app)
    with patch(
        "app.routers.enrichment.complete_json",
        new_callable=AsyncMock,
        return_value=llm_result,
    ) as mock:
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.post(
                "/api/v1/enrichment/translate-points", json=payload
            )
    return response, mock


async def test_translates_points_in_order_and_names_languages() -> None:
    response, mock = await _post(
        {"points": ["<p>Built an API</p>", "Led a team"], "source_language": "en", "target_language": "fr"},
        {"points": ["<p>Conçu une API</p>", "Dirigé une équipe"]},
    )

    assert response.status_code == 200
    assert response.json()["points"] == ["<p>Conçu une API</p>", "Dirigé une équipe"]
    prompt = mock.call_args.args[0]
    assert "from English" in prompt and "into French" in prompt


async def test_count_mismatch_is_rejected_not_truncated() -> None:
    response, _ = await _post(
        {"points": ["a", "b"], "target_language": "es"},
        {"points": ["solo uno"]},
    )

    assert response.status_code == 502


async def test_blank_translation_keeps_original() -> None:
    response, _ = await _post(
        {"points": ["keep me"], "target_language": "es"},
        {"points": [""]},
    )

    assert response.status_code == 200
    assert response.json()["points"] == ["keep me"]
