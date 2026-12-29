import type { SystemStatus } from '@/lib/api/config';

export const ONBOARDING_DONE_KEY = 'onboarding_completed';

export const ONBOARDING_PATH = '/onboarding';
/** Dashboard opens the resume-upload dialog when it sees this query param. */
export const UPLOAD_AFTER_ONBOARDING = '/dashboard?onboarding=upload';
/** No LLM key -> user fills the career profile by hand. */
export const MANUAL_PROFILE_PATH = '/profile';

export function isOnboardingDone(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingDone(): void {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, '1');
  } catch {
    // Storage blocked: the gate may re-show once per visit, which is harmless.
  }
}

/**
 * First-run detection: a fresh clone has no LLM configured and no master
 * resume. Once the user finishes (or skips) onboarding we never redirect again.
 */
export function shouldStartOnboarding(
  status: Pick<SystemStatus, 'llm_configured' | 'has_master_resume'> | null,
  done: boolean
): boolean {
  if (!status || done) return false;
  return !status.llm_configured && !status.has_master_resume;
}

/** LLM configured -> upload a resume; otherwise edit the profile manually. */
export function onboardingDestination(llmConfigured: boolean): string {
  return llmConfigured ? UPLOAD_AFTER_ONBOARDING : MANUAL_PROFILE_PATH;
}
