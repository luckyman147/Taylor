import { apiPost } from './client';

export interface ResumeScore {
  resume_id: string;
  title: string;
  overall_score: number;
  keyword_match: number;
  skills_coverage: number;
  section_completeness: number;
  quantification: number;
  action_verbs: number;
  missing_keywords: string[];
}

export interface CompareResult {
  a: ResumeScore;
  b: ResumeScore;
  winner: 'a' | 'b' | 'tie';
  reasons: string[];
}

export async function compareResumes(
  resumeAId: string,
  resumeBId: string,
  jobDescription: string
): Promise<CompareResult> {
  const res = await apiPost(
    '/resume-compare',
    { resume_a_id: resumeAId, resume_b_id: resumeBId, job_description: jobDescription },
    120_000
  );
  if (!res.ok) {
    throw new Error(`Resume comparison failed (status ${res.status})`);
  }
  return res.json();
}
