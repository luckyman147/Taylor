"""Resume translator: only text is touched, structure is preserved."""

import json

import pytest

from app.services import translator


@pytest.mark.asyncio
async def test_translates_text_and_headings_but_keeps_structure(monkeypatch):
    async def fake_complete_json(prompt, **kwargs):
        payload = json.loads(prompt.split("\n\n", 1)[1])
        return {k: f"FR:{v}" for k, v in payload.items()}

    monkeypatch.setattr(translator, "complete_json", fake_complete_json)
    data = {
        "personalInfo": {"name": "Jane Doe", "title": "Engineer", "email": "a@b.c"},
        "summary": "Builds things",
        "workExperience": [
            {"id": 1, "title": "Dev", "company": "Acme", "years": "2020 - 2021",
             "description": ["Did stuff"]}
        ],
        "additional": {"technicalSkills": ["Python"], "languages": ["English"]},
        "sectionMeta": [{"id": "summary", "key": "summary", "displayName": "Summary"}],
        "customSections": {},
    }
    out = await translator.translate_resume(data, "fr")

    assert out["summary"] == "FR:Builds things"
    assert out["workExperience"][0]["description"] == ["FR:Did stuff"]
    assert out["sectionMeta"][0]["displayName"] == "FR:Summary"
    assert out["additional"]["languages"] == ["FR:English"]
    # untouched: names, companies, skills, ids, contact data
    assert out["personalInfo"]["name"] == "Jane Doe"
    assert out["personalInfo"]["email"] == "a@b.c"
    assert out["workExperience"][0]["company"] == "Acme"
    assert out["workExperience"][0]["id"] == 1
    assert out["additional"]["technicalSkills"] == ["Python"]
    assert data["summary"] == "Builds things"  # input not mutated


@pytest.mark.asyncio
async def test_missing_llm_keys_keep_original(monkeypatch):
    async def fake_complete_json(prompt, **kwargs):
        return {}

    monkeypatch.setattr(translator, "complete_json", fake_complete_json)
    out = await translator.translate_resume({"summary": "Hello"}, "fr")
    assert out["summary"] == "Hello"
