import { apiPost } from './client';

export interface CompetitorReviewResult {
  weak_points: string[];
  competitor_has: string[];
  already_level: string[];
  exact_changes: Array<{ section: string; change: string }>;
  improved_summary: string;
  to_confirm: string[];
  ats_before: number;
  ats_after: number;
  raise_score_tips: string[];
}

export async function fetchCompetitorReview(
  resumeData: unknown,
  jobDescription: string
): Promise<CompetitorReviewResult> {
  const res = await apiPost(
    '/competitor-review',
    { resume_data: resumeData, job_description: jobDescription },
    180_000
  );
  if (!res.ok) {
    throw new Error(`Competitor review failed (status ${res.status})`);
  }
  return res.json();
}
