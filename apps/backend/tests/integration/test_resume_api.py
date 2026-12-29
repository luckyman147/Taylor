"""Integration tests for resume CRUD endpoints."""

import json
from unittest.mock import patch, AsyncMock, MagicMock
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.schemas import InterviewPrepData


SAMPLE_INTERVIEW_PREP = {
    "role_fit_analysis": ["Backend API experience maps to the role."],
    "resume_questions": [
        {
            "question": "How did you design the FastAPI service on your resume?",
            "focus_area": "Backend architecture",
            "suggested_answer_points": ["Discuss the documented API work only."],
        }
    ],
    "project_follow_ups": [
        {
            "question": "What tradeoffs did you make in the resume matcher project?",
            "focus_area": "Project implementation",
            "suggested_answer_points": ["Explain real project choices from the resume."],
        }
    ],
    "skill_gaps": [
        {
            "skill": "Kubernetes",
            "why_it_matters": "The job description mentions production deployment.",
            "preparation_suggestion": "Review core concepts without claiming production use.",
        }
    ],
    "talking_points": ["Connect API work to the job's backend requirements."],
}


@pytest.fixture
def client():
    transport = ASGITransport(app=app)
    return AsyncClient(transport=transport, base_url="http://test")


@pytest.fixture
def mock_resume_record(sample_resume):
    """A resume DB record with all fields."""
    return {
        "resume_id": "res-123",
        "content": "# Jane Doe\nSenior Backend Engineer",
        "content_type": "md",
        "filename": "resume.pdf",
        "is_master": True,
        "parent_id": None,
        "processed_data": sample_resume,
        "processing_status": "ready",
        "cover_letter": None,
        "outreach_message": None,
        "interview_prep": None,
        "title": None,
        "original_markdown": "# Jane Doe\nSenior Backend Engineer",
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
    }


class TestGetResume:
    """GET /api/v1/resumes?resume_id=..."""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_fetch_existing_resume(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert data["resume_id"] == "res-123"
        assert data["processed_resume"] is not None
        assert data["processed_resume"]["summary"] != ""
        assert data["interview_prep"] is None
        # Multi-master model: the fetch response exposes is_master (fixture sets it).
        assert data["is_master"] is True

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_invalid_interview_prep_does_not_break_fetch(
        self, mock_db, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "interview_prep": "{not-json",
        }
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})
        assert resp.status_code == 200
        assert resp.json()["data"]["interview_prep"] is None

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_fetch_nonexistent_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "nonexistent"})
        assert resp.status_code == 404


class TestListResumes:
    """GET /api/v1/resumes/list"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_list_excludes_master_by_default(self, mock_db, client):
        mock_db.get_job_snippets.return_value = {}
        mock_db.list_resumes.return_value = [
            {"resume_id": "master", "is_master": True, "created_at": "2026-01-01", "updated_at": "2026-01-01"},
            {"resume_id": "tailored-1", "is_master": False, "created_at": "2026-01-02", "updated_at": "2026-01-02"},
        ]
        async with client:
            resp = await client.get("/api/v1/resumes/list")
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert len(data) == 1
        assert data[0]["resume_id"] == "tailored-1"

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_list_includes_master_when_requested(self, mock_db, client):
        mock_db.get_job_snippets.return_value = {}
        mock_db.list_resumes.return_value = [
            {"resume_id": "master", "is_master": True, "created_at": "2026-01-01", "updated_at": "2026-01-01"},
            {"resume_id": "tailored-1", "is_master": False, "created_at": "2026-01-02", "updated_at": "2026-01-02"},
        ]
        async with client:
            resp = await client.get("/api/v1/resumes/list", params={"include_master": True})
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert len(data) == 2


class TestDeleteResume:
    """DELETE /api/v1/resumes/{resume_id}"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_delete_existing_resume(self, mock_db, client):
        mock_db.delete_resume.return_value = True
        async with client:
            resp = await client.delete("/api/v1/resumes/res-123")
        assert resp.status_code == 200

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_delete_nonexistent_returns_404(self, mock_db, client):
        mock_db.delete_resume.return_value = False
        async with client:
            resp = await client.delete("/api/v1/resumes/nonexistent")
        assert resp.status_code == 404


class TestUpdateTitle:
    """PATCH /api/v1/resumes/{resume_id}/title"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_title(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {**mock_resume_record, "title": "New Title"}
        async with client:
            resp = await client.patch("/api/v1/resumes/res-123/title", json={"title": "New Title"})
        assert resp.status_code == 200

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_title_nonexistent_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None
        async with client:
            resp = await client.patch("/api/v1/resumes/nonexistent/title", json={"title": "X"})
        assert resp.status_code == 404


class TestUpdateCoverLetter:
    """PATCH /api/v1/resumes/{resume_id}/cover-letter"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_cover_letter(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {**mock_resume_record, "cover_letter": "Dear hiring manager..."}
        async with client:
            resp = await client.patch("/api/v1/resumes/res-123/cover-letter", json={"content": "Dear hiring manager..."})
        assert resp.status_code == 200


class TestUpdateOutreachMessage:
    """PATCH /api/v1/resumes/{resume_id}/outreach-message"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_outreach(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {**mock_resume_record, "outreach_message": "Hi, I saw your posting..."}
        async with client:
            resp = await client.patch("/api/v1/resumes/res-123/outreach-message", json={"content": "Hi, I saw your posting..."})
        assert resp.status_code == 200


class TestGenerateInterviewPrep:
    """POST /api/v1/resumes/{resume_id}/generate-interview-prep"""

    @patch("app.routers.resumes.get_content_language", return_value="en")
    @patch("app.routers.resumes.generate_interview_prep", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_success_saves_structured_json(
        self, mock_db, mock_generate, _mock_language, client, mock_resume_record, sample_resume
    ):
        tailored = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_resume.return_value = tailored
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": "Need FastAPI"}
        mock_generate.return_value = InterviewPrepData.model_validate(SAMPLE_INTERVIEW_PREP)

        async with client:
            resp = await client.post(
                "/api/v1/resumes/res-123/generate-interview-prep",
                json={"instruction": "Focus on behavioral questions"},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["message"] == "Interview preparation generated successfully"
        assert data["interview_prep"]["role_fit_analysis"] == SAMPLE_INTERVIEW_PREP[
            "role_fit_analysis"
        ]
        mock_generate.assert_awaited_once_with(
            sample_resume, "Need FastAPI", "en", instruction="Focus on behavioral questions"
        )
        update_payload = mock_db.update_resume.await_args.args[1]
        saved_payload = json.loads(update_payload["interview_prep"])
        assert saved_payload == SAMPLE_INTERVIEW_PREP

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_rejects_non_tailored_resume(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/generate-interview-prep")

        assert resp.status_code == 400
        assert "tailored resumes" in resp.json()["detail"]

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_rejects_missing_improvement_context(
        self, mock_db, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {**mock_resume_record, "parent_id": "master-1"}
        mock_db.get_improvement_by_tailored_resume.return_value = None

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/generate-interview-prep")

        assert resp.status_code == 400
        assert "No job context" in resp.json()["detail"]

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_rejects_missing_processed_data(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": None,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": "Need FastAPI"}

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/generate-interview-prep")

        assert resp.status_code == 400
        assert "processed data" in resp.json()["detail"]

    @patch("app.routers.resumes.generate_interview_prep", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_generation_failure_returns_500(
        self, mock_db, mock_generate, client, mock_resume_record, sample_resume
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": "Need FastAPI"}
        mock_generate.side_effect = RuntimeError("llm failed")

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/generate-interview-prep")

        assert resp.status_code == 500
        assert "Failed to generate interview preparation" in resp.json()["detail"]


class TestGenerateContentInstruction:
    """POST /generate-cover-letter and /generate-outreach forward the optional instruction."""

    @patch("app.routers.resumes.generate_cover_letter", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_cover_letter_passes_instruction(
        self, mock_db, mock_generate, client, mock_resume_record, sample_resume
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": "Need FastAPI"}
        mock_generate.return_value = "Dear hiring manager..."

        async with client:
            resp = await client.post(
                "/api/v1/resumes/res-123/generate-cover-letter",
                json={"instruction": "Mention my Python backend experience"},
            )

        assert resp.status_code == 200
        assert resp.json()["content"] == "Dear hiring manager..."
        mock_generate.assert_awaited_once_with(
            sample_resume,
            "Need FastAPI",
            "en",
            instruction="Mention my Python backend experience",
            company_name=None,
            job_title=None,
            job_keywords=None,
        )
        mock_db.update_resume.assert_awaited_once_with(
            "res-123", {"cover_letter": "Dear hiring manager..."}
        )

    @patch("app.routers.resumes.generate_cover_letter", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_cover_letter_without_body_uses_none_instruction(
        self, mock_db, mock_generate, client, mock_resume_record, sample_resume
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": "Need FastAPI"}
        mock_generate.return_value = "Dear hiring manager..."

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/generate-cover-letter")

        assert resp.status_code == 200
        mock_generate.assert_awaited_once_with(
            sample_resume,
            "Need FastAPI",
            "en",
            instruction=None,
            company_name=None,
            job_title=None,
            job_keywords=None,
        )

    @patch("app.routers.resumes.generate_outreach_message", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_outreach_passes_instruction(
        self, mock_db, mock_generate, client, mock_resume_record, sample_resume
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": "Need FastAPI"}
        mock_generate.return_value = "Hi, I saw your posting..."

        async with client:
            resp = await client.post(
                "/api/v1/resumes/res-123/generate-outreach",
                json={"instruction": "Keep it short"},
            )

        assert resp.status_code == 200
        assert resp.json()["content"] == "Hi, I saw your posting..."
        mock_generate.assert_awaited_once_with(
            sample_resume,
            "Need FastAPI",
            "en",
            instruction="Keep it short",
            company_name=None,
            job_title=None,
            job_keywords=None,
        )
        mock_db.update_resume.assert_awaited_once_with(
            "res-123", {"outreach_message": "Hi, I saw your posting..."}
        )

    @patch("app.routers.resumes.generate_cover_letter", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_cover_letter_uses_job_metadata_and_detects_french(
        self, mock_db, mock_generate, client, mock_resume_record, sample_resume
    ):
        french_jd = (
            "Nous recherchons un stagiaire pour développer des composants d'IA "
            "avec notre équipe."
        )
        job_keywords = {
            "company": "Nugget Finder",
            "role": "Stage PIE",
            "industry": "Gaming",
            "key_responsibilities": ["Développer des composants d'IA"],
            "keywords": ["IA", "LLM"],
        }
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {
            "job_id": "job-1",
            "content": french_jd,
            "job_keywords": job_keywords,
        }
        mock_generate.return_value = "Madame, Monsieur..."

        async with client:
            resp = await client.post(
                "/api/v1/resumes/res-123/generate-cover-letter",
                json={"instruction": "Mentionne mon expérience FastAPI"},
            )

        assert resp.status_code == 200
        mock_generate.assert_awaited_once_with(
            sample_resume,
            french_jd,
            "fr",
            instruction="Mentionne mon expérience FastAPI",
            company_name="Nugget Finder",
            job_title="Stage PIE",
            job_keywords=job_keywords,
        )

    @patch("app.routers.resumes.generate_interview_prep", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_interview_prep_detects_french_job_description(
        self, mock_db, mock_generate, client, mock_resume_record, sample_resume
    ):
        french_jd = (
            "Nous recherchons un stagiaire pour développer des composants d'IA "
            "avec notre équipe."
        )
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "parent_id": "master-1",
            "processed_data": sample_resume,
        }
        mock_db.get_improvement_by_tailored_resume.return_value = {"job_id": "job-1"}
        mock_db.get_job.return_value = {"job_id": "job-1", "content": french_jd}
        mock_generate.return_value = InterviewPrepData.model_validate(
            SAMPLE_INTERVIEW_PREP
        )

        async with client:
            resp = await client.post(
                "/api/v1/resumes/res-123/generate-interview-prep",
                json={"instruction": "Focus sur l'IA"},
            )

        assert resp.status_code == 200
        assert mock_generate.await_args.args[2] == "fr"


class TestRetryProcessing:
    """POST /api/v1/resumes/{resume_id}/retry-processing"""

    @patch("app.routers.resumes.parse_resume_to_json", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_retry_successful(self, mock_db, mock_parse, client, mock_resume_record, sample_resume):
        failed_record = {**mock_resume_record, "processing_status": "failed"}
        mock_db.get_resume.return_value = failed_record
        mock_parse.return_value = sample_resume
        mock_db.update_resume.return_value = {**failed_record, "processing_status": "ready", "processed_data": sample_resume}
        async with client:
            resp = await client.post("/api/v1/resumes/res-123/retry-processing")
        assert resp.status_code == 200
        data = resp.json()
        assert data["processing_status"] == "ready"

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_retry_not_failed_returns_400(self, mock_db, client, mock_resume_record):
        # processing_status is "ready", not "failed"
        mock_db.get_resume.return_value = mock_resume_record
        async with client:
            resp = await client.post("/api/v1/resumes/res-123/retry-processing")
        assert resp.status_code == 400


class TestSaveAsMaster:
    """POST /api/v1/resumes/{resume_id}/save-as-master"""

    @patch("app.routers.resumes.fulfill_profile_from_resume", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_promotes_non_master(
        self, mock_db, mock_fulfill, client, mock_resume_record
    ):
        non_master = {**mock_resume_record, "is_master": False}
        master = {**mock_resume_record, "is_master": True}
        mock_db.get_resume.side_effect = [non_master, master]
        mock_db.set_master_resume.return_value = True

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/save-as-master")

        assert resp.status_code == 200
        data = resp.json()
        assert data["resume_id"] == "res-123"
        assert data["is_master"] is True
        mock_db.set_master_resume.assert_awaited_once_with("res-123")
        # Ready masters trigger the same best-effort profile fulfillment as uploads.
        mock_fulfill.assert_awaited_once()

    @patch("app.routers.resumes.fulfill_profile_from_resume", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_already_master_is_idempotent(
        self, mock_db, mock_fulfill, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = mock_resume_record

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/save-as-master")

        assert resp.status_code == 200
        assert resp.json()["is_master"] is True
        mock_db.set_master_resume.assert_not_called()
        mock_fulfill.assert_awaited_once()

    @patch("app.routers.resumes.fulfill_profile_from_resume", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_unknown_resume_returns_404(
        self, mock_db, mock_fulfill, client
    ):
        mock_db.get_resume.return_value = None

        async with client:
            resp = await client.post("/api/v1/resumes/nonexistent/save-as-master")

        assert resp.status_code == 404
        mock_db.set_master_resume.assert_not_called()
        mock_fulfill.assert_not_called()


class TestCopyResume:
    """POST /api/v1/resumes/{resume_id}/copy"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_copy_creates_standalone_resume(
        self, mock_db, client, mock_resume_record
    ):
        source = {
            **mock_resume_record,
            "is_master": True,
            "title": "Full Stack Engineer",
            "metadata_json": {"template_settings": {"font": "clean"}},
            "outreach_message": "Hi there",
            "interview_prep": "Q1",
            "original_markdown": "# Resume",
        }
        mock_db.get_resume.return_value = source
        mock_db.create_resume.return_value = {
            **source,
            "resume_id": "copy-456",
            "is_master": False,
            "title": "Full Stack Engineer (Copy)",
        }

        async with client:
            resp = await client.post("/api/v1/resumes/res-123/copy")

        assert resp.status_code == 200
        data = resp.json()
        assert data["resume_id"] == "copy-456"
        assert data["is_master"] is False
        _, kwargs = mock_db.create_resume.await_args
        assert kwargs["is_master"] is False
        assert kwargs["parent_id"] is None
        assert kwargs["title"] == "Full Stack Engineer (Copy)"
        assert kwargs["processed_data"] is not None
        assert kwargs["metadata"] == {"template_settings": {"font": "clean"}}
        assert kwargs["outreach_message"] == "Hi there"
        assert kwargs["interview_prep"] == "Q1"
        assert kwargs["original_markdown"] == "# Resume"

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_copy_unknown_resume_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None

        async with client:
            resp = await client.post("/api/v1/resumes/nonexistent/copy")

        assert resp.status_code == 404
        mock_db.create_resume.assert_not_called()


class TestTemplateSettings:
    """PATCH /api/v1/resumes/{resume_id}/template-settings + GET exposure"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_persists_settings(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {
            **mock_resume_record,
            "template_settings": {"template": "modern"},
        }

        async with client:
            resp = await client.patch(
                "/api/v1/resumes/res-123/template-settings",
                json={"template_settings": {"template": "modern", "pageSize": "A4"}},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["resume_id"] == "res-123"
        assert data["template_settings"] == {"template": "modern", "pageSize": "A4"}
        mock_db.update_resume.assert_awaited_once_with(
            "res-123",
            {"metadata": {"template_settings": {"template": "modern", "pageSize": "A4"}}},
        )

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_unknown_resume_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None

        async with client:
            resp = await client.patch(
                "/api/v1/resumes/nonexistent/template-settings",
                json={"template_settings": {}},
            )

        assert resp.status_code == 404
        mock_db.update_resume.assert_not_called()

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_fetch_includes_template_settings(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "template_settings": {"template": "modern", "accentColor": "green"},
        }

        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})

        assert resp.status_code == 200
        assert resp.json()["data"]["template_settings"] == {
            "template": "modern",
            "accentColor": "green",
        }


class TestCoverLetterSettings:
    """PATCH /api/v1/resumes/{resume_id}/cover-letter-settings + fetch + PDF"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_persists_validated_settings(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = mock_resume_record

        async with client:
            resp = await client.patch(
                "/api/v1/resumes/res-123/cover-letter-settings",
                json={
                    "cover_letter_settings": {
                        "pageSize": "LETTER",
                        "headerLayout": "centered",
                        "fontSize": 12,
                    }
                },
            )

        assert resp.status_code == 200
        data = resp.json()["cover_letter_settings"]
        assert data["pageSize"] == "LETTER"
        assert data["headerLayout"] == "centered"
        # Defaults are filled in so the stored blob is always complete.
        assert data["margins"] == {"top": 25, "right": 25, "bottom": 25, "left": 25}
        args = mock_db.update_resume.await_args.args
        assert args[0] == "res-123"
        assert args[1]["metadata"]["cover_letter_settings"]["pageSize"] == "LETTER"

    @pytest.mark.parametrize(
        "bad",
        [
            {"customAccentColor": "red; background:url(x)"},
            {"fontSize": 99},
            {"pageSize": "A3"},
            {"headerLayout": "weird"},
            {"margins": {"top": 0}},
        ],
    )
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_rejects_out_of_range_values(self, mock_db, bad, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record

        async with client:
            resp = await client.patch(
                "/api/v1/resumes/res-123/cover-letter-settings",
                json={"cover_letter_settings": bad},
            )

        assert resp.status_code == 422
        mock_db.update_resume.assert_not_called()

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_unknown_resume_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None

        async with client:
            resp = await client.patch(
                "/api/v1/resumes/nonexistent/cover-letter-settings",
                json={"cover_letter_settings": {}},
            )

        assert resp.status_code == 404
        mock_db.update_resume.assert_not_called()

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_fetch_includes_cover_letter_settings(
        self, mock_db, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "cover_letter_settings": {"accentColor": "green"},
        }

        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})

        assert resp.status_code == 200
        assert resp.json()["data"]["cover_letter_settings"] == {"accentColor": "green"}

    @patch("app.routers.resumes.render_resume_pdf", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_pdf_uses_stored_page_size_when_param_missing(
        self, mock_db, mock_pdf, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "cover_letter": "Dear team",
            "cover_letter_settings": {"pageSize": "LETTER"},
        }
        mock_pdf.return_value = b"%PDF-1.4"

        async with client:
            resp = await client.get("/api/v1/resumes/res-123/cover-letter/pdf")

        assert resp.status_code == 200
        url, page_size = mock_pdf.await_args.args[:2]
        assert page_size == "LETTER"
        assert "/print/cover-letter/res-123?pageSize=LETTER" in url

    @patch("app.routers.resumes.render_resume_pdf", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_pdf_query_param_overrides_stored_page_size(
        self, mock_db, mock_pdf, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "cover_letter": "Dear team",
            "cover_letter_settings": {"pageSize": "LETTER"},
        }
        mock_pdf.return_value = b"%PDF-1.4"

        async with client:
            resp = await client.get(
                "/api/v1/resumes/res-123/cover-letter/pdf",
                params={"pageSize": "A4", "lang": "fr"},
            )

        assert resp.status_code == 200
        url, page_size = mock_pdf.await_args.args[:2]
        assert page_size == "A4"
        assert url.endswith("?pageSize=A4&lang=fr")

    @patch("app.routers.resumes.render_resume_pdf", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_pdf_defaults_to_a4_without_settings(
        self, mock_db, mock_pdf, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {**mock_resume_record, "cover_letter": "Hi"}
        mock_pdf.return_value = b"%PDF-1.4"

        async with client:
            await client.get("/api/v1/resumes/res-123/cover-letter/pdf")

        assert mock_pdf.await_args.args[1] == "A4"
