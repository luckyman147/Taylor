"""Unit tests for reverting refused AI tailoring changes."""

import copy

from app.services.diff_revert import is_revertible, revert_rejected_changes

ORIGINAL = {
    "summary": "Old summary",
    "workExperience": [{"description": ["Built API", "Fixed bugs", "Led team"]}],
    "education": [{"description": "Old edu"}],
    "additional": {"technicalSkills": ["Python", "SQL"]},
}
IMPROVED = {
    "summary": "New summary",
    "workExperience": [{"description": ["Built REST API", "Fixed bugs", "Led team", "Added CI"]}],
    "education": [{"description": "New edu"}],
    "additional": {"technicalSkills": ["Python", "Go"]},
}


def _revert(*changes: dict) -> dict:
    return revert_rejected_changes(ORIGINAL, IMPROVED, list(changes))


def test_does_not_mutate_inputs_and_noop_without_rejections() -> None:
    before = copy.deepcopy(IMPROVED)
    assert _revert() == IMPROVED
    _revert({"field_path": "summary", "change_type": "modified"})
    assert IMPROVED == before


def test_reverts_summary_and_education() -> None:
    out = _revert(
        {"field_path": "summary", "change_type": "modified"},
        {"field_path": "education[0].description", "change_type": "modified"},
    )
    assert out["summary"] == "Old summary"
    assert out["education"][0]["description"] == "Old edu"


def test_reverts_bullet_modified_and_added() -> None:
    out = _revert(
        {
            "field_path": "workExperience[0].description",
            "change_type": "modified",
            "original_value": "Built API",
            "new_value": "Built REST API",
        },
        {
            "field_path": "workExperience[0].description",
            "change_type": "added",
            "new_value": "Added CI",
        },
    )
    assert out["workExperience"][0]["description"] == ["Built API", "Fixed bugs", "Led team"]


def test_reverts_removed_bullet_to_original_position() -> None:
    improved = copy.deepcopy(IMPROVED)
    improved["workExperience"][0]["description"] = ["Built API", "Led team"]
    out = revert_rejected_changes(
        ORIGINAL,
        improved,
        [
            {
                "field_path": "workExperience[0].description",
                "change_type": "removed",
                "original_value": "Fixed bugs",
            }
        ],
    )
    assert out["workExperience"][0]["description"] == ["Built API", "Fixed bugs", "Led team"]


def test_reverts_added_and_removed_skills_case_insensitively() -> None:
    out = _revert(
        {"field_path": "additional.technicalSkills", "change_type": "added", "new_value": "go"},
        {"field_path": "additional.technicalSkills", "change_type": "removed", "original_value": "SQL"},
    )
    assert sorted(out["additional"]["technicalSkills"]) == ["Python", "SQL"]


def test_skill_groups_stay_in_sync_with_flat_skills() -> None:
    improved = copy.deepcopy(IMPROVED)
    improved["additional"]["skillGroups"] = [
        {"name": "Languages", "skills": ["Python", "Go"]},
        {"name": "Other", "skills": []},
    ]
    out = revert_rejected_changes(
        ORIGINAL,
        improved,
        [
            {"field_path": "additional.technicalSkills", "change_type": "added", "new_value": "Go"},
            {
                "field_path": "additional.technicalSkills",
                "change_type": "removed",
                "original_value": "SQL",
            },
        ],
    )
    groups = {g["name"]: g["skills"] for g in out["additional"]["skillGroups"]}
    assert groups == {"Languages": ["Python"], "Other": ["SQL"]}
    assert "Go" not in out["additional"]["technicalSkills"]


def test_entry_level_paths_are_not_revertible() -> None:
    assert not is_revertible("workExperience[0]")
    assert not is_revertible("personalProjects[1]")
    assert is_revertible("summary")
    assert is_revertible("workExperience[2].description")
    out = _revert({"field_path": "workExperience[0]", "change_type": "modified"})
    assert out == IMPROVED
