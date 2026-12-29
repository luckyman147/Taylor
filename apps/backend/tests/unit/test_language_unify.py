"""Tests for keeping a tailored resume in a single language."""

import copy
from unittest.mock import AsyncMock, patch

import pytest

from app.prompts.language import resolve_tailoring_language
from app.routers.resumes import _resolve_tailoring_language
from app.services.language_unify import (
    collect_text_refs,
    is_other_language,
    unify_resume_language,
)

FR_BULLET = (
    "Développement de 3 applications pour une plateforme de fitness avec des "
    "écrans de réservation et des profils pour les membres"
)
EN_SUMMARY = (
    "Software engineering graduate with experience in full-stack development and "
    "data integration for the web and mobile"
)
EN_BULLET = (
    "Built three mobile applications for a fitness platform with booking screens "
    "and member profiles for the gym"
)
FR_SUMMARY = (
    "Étudiant en dernière année d'ingénierie et développeur logiciel junior, "
    "spécialisé dans les solutions web et mobiles"
)


def _mixed_resume() -> dict:
    return {
        "summary": EN_SUMMARY,
        "workExperience": [
            {"title": "Développeur mobile", "description": [FR_BULLET, "Publication de 2 apps"]}
        ],
        "personalProjects": [{"name": "Tunisia_oggi", "description": [FR_BULLET]}],
        "additional": {"technicalSkills": ["React", "Spring Boot"]},
    }


class TestResolveTailoringLanguage:
    def test_explicit_setting_wins(self):
        with patch("app.prompts.language.get_explicit_content_language", return_value="es"):
            assert resolve_tailoring_language(FR_SUMMARY, EN_SUMMARY) == "es"

    def test_unset_follows_the_resume_language_not_english(self):
        with patch("app.prompts.language.get_explicit_content_language", return_value=None):
            assert resolve_tailoring_language(FR_SUMMARY + " " + FR_BULLET, EN_SUMMARY) == "fr"

    def test_unset_and_undetectable_resume_falls_back_to_job_then_english(self):
        with patch("app.prompts.language.get_explicit_content_language", return_value=None):
            assert resolve_tailoring_language("", FR_SUMMARY + " " + FR_BULLET) == "fr"
            assert resolve_tailoring_language("", "") == "en"

    def test_router_helper_samples_the_master_text(self):
        resume = {"processed_data": _mixed_resume() | {"summary": FR_SUMMARY}}
        job = {"content": EN_SUMMARY}
        with (
            patch("app.prompts.language.get_explicit_content_language", return_value=None),
            patch("app.routers.resumes._get_original_resume_data", return_value=resume["processed_data"]),
        ):
            assert _resolve_tailoring_language(resume, job) == "fr"


class TestDetection:
    def test_flags_only_confident_mismatches(self):
        assert is_other_language(EN_SUMMARY, "fr") is True
        assert is_other_language(FR_BULLET, "fr") is False
        assert is_other_language("React Native", "fr") is False  # too short to judge
        assert is_other_language("Node.js Docker AWS Git CI CD", "fr") is False  # no signal

    def test_collects_summary_and_bullets_but_not_skills(self):
        texts = [ref.text for ref in collect_text_refs(_mixed_resume())]
        assert EN_SUMMARY in texts
        assert texts.count(FR_BULLET) == 2
        assert "React" not in texts


class TestUnify:
    async def test_no_llm_call_when_already_one_language(self):
        data = _mixed_resume() | {"summary": FR_SUMMARY}
        with patch("app.services.language_unify.complete_json", new=AsyncMock()) as llm:
            out, warnings = await unify_resume_language(data, "fr")
        llm.assert_not_awaited()
        assert out is data
        assert warnings == []

    async def test_translates_only_the_mismatched_blocks(self):
        data = _mixed_resume()
        original = copy.deepcopy(data)
        translated = "Diplômé en génie logiciel avec une expérience en développement full-stack et en intégration de données web et mobile"
        llm = AsyncMock(return_value={"items": [{"id": "0", "text": translated}]})
        with patch("app.services.language_unify.complete_json", new=llm):
            out, warnings = await unify_resume_language(data, "fr")

        assert llm.await_count == 1  # one batched call
        prompt = llm.await_args.kwargs["prompt"]
        assert EN_SUMMARY in prompt and FR_BULLET not in prompt
        assert "French" in prompt
        assert out["summary"] == translated
        assert out["workExperience"] == original["workExperience"]  # French left alone
        assert out["additional"] == original["additional"]
        assert data == original  # input not mutated
        assert any("translated to French" in w for w in warnings)

    async def test_translates_english_bullets_over_a_french_resume(self):
        data = _mixed_resume() | {"summary": FR_SUMMARY}
        data["workExperience"][0]["description"] = [EN_BULLET, FR_BULLET]
        fr_version = "Création de trois applications mobiles pour une plateforme de fitness avec des écrans de réservation et des profils pour la salle"
        llm = AsyncMock(return_value={"items": [{"id": "0", "text": fr_version}]})
        with patch("app.services.language_unify.complete_json", new=llm):
            out, _ = await unify_resume_language(data, "fr")
        assert out["workExperience"][0]["description"] == [fr_version, FR_BULLET]

    async def test_llm_failure_keeps_text_and_warns(self):
        data = _mixed_resume()
        with patch(
            "app.services.language_unify.complete_json",
            new=AsyncMock(side_effect=RuntimeError("boom")),
        ):
            out, warnings = await unify_resume_language(data, "fr")
        assert out is data
        assert warnings and "boom" not in " ".join(warnings)

    @pytest.mark.parametrize("bad", ["x", "y" * 2000])
    async def test_implausible_translation_is_rejected(self, bad):
        data = _mixed_resume()
        llm = AsyncMock(return_value={"items": [{"id": "0", "text": bad}]})
        with patch("app.services.language_unify.complete_json", new=llm):
            out, _ = await unify_resume_language(data, "fr")
        assert out["summary"] == EN_SUMMARY

    async def test_ignores_unknown_ids_and_malformed_items(self):
        data = _mixed_resume()
        llm = AsyncMock(
            return_value={"items": [{"id": "99", "text": FR_SUMMARY}, "junk", {"id": "0"}]}
        )
        with patch("app.services.language_unify.complete_json", new=llm):
            out, _ = await unify_resume_language(data, "fr")
        assert out["summary"] == EN_SUMMARY
