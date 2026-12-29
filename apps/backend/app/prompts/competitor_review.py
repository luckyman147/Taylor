"""Prompt for the CV competitor review (strongest-competing-candidate analysis)."""

COMPETITOR_REVIEW_PROMPT = """You are the strongest competing candidate for the job below. Compare your CV to the user's CV, find why a recruiter would reject the user, and propose exact fixes.

Job description:
{job_description}

User's CV (JSON):
{resume_data}

Rules:
- NEVER invent facts. Use only what is in the CV. Anything the user must confirm goes in "to_confirm", never in "improved_summary" or "exact_changes" as if true.
- Do not add a skill or technology the user has not used. If the job needs one the user lacks, say so in "weak_points" and suggest a small project in "raise_score_tips".
- Do not inflate numbers. If a metric is missing, ask for it in "to_confirm".
- Flag any claim a recruiter could test in an interview that the CV does not support.
- Be direct and practical. No filler.
- Write all text values in {output_language}.

ATS rubric (estimate, 1-100): keyword_match max 45, skills_backed max 15, quantified_impact max 15, project_relevance max 10, format_quality max 10, duration_location max 5.

Return ONLY valid JSON with this exact shape:
{{
  "weak_points": ["specific reason a recruiter would reject, ordered by impact"],
  "competitor_has": ["what the strongest realistic competitor has that the user lacks"],
  "already_level": ["where the user is already level with that competitor"],
  "exact_changes": [{{"section": "section name", "change": "what to remove or write"}}],
  "improved_summary": "an improved professional summary using only supported facts",
  "to_confirm": ["facts or metrics the user must confirm before using"],
  "ats_before": {{"keyword_match": 0, "skills_backed": 0, "quantified_impact": 0, "project_relevance": 0, "format_quality": 0, "duration_location": 0}},
  "ats_after": {{"keyword_match": 0, "skills_backed": 0, "quantified_impact": 0, "project_relevance": 0, "format_quality": 0, "duration_location": 0}},
  "raise_score_tips": ["what would raise the score further"]
}}"""
