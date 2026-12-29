import { beforeEach, describe, expect, it } from 'vitest';
import {
  MANUAL_PROFILE_PATH,
  UPLOAD_AFTER_ONBOARDING,
  isOnboardingDone,
  markOnboardingDone,
  onboardingDestination,
  shouldStartOnboarding,
} from '@/lib/onboarding';

describe('shouldStartOnboarding', () => {
  it('starts on a fresh clone (no LLM, no master resume)', () => {
    expect(shouldStartOnboarding({ llm_configured: false, has_master_resume: false }, false)).toBe(
      true
    );
  });
  it('does not start while status is unknown', () => {
    expect(shouldStartOnboarding(null, false)).toBe(false);
  });
  it('does not start once completed', () => {
    expect(shouldStartOnboarding({ llm_configured: false, has_master_resume: false }, true)).toBe(
      false
    );
  });
  it('does not start for configured or existing users', () => {
    expect(shouldStartOnboarding({ llm_configured: true, has_master_resume: false }, false)).toBe(
      false
    );
    expect(shouldStartOnboarding({ llm_configured: false, has_master_resume: true }, false)).toBe(
      false
    );
  });
});

describe('onboardingDestination', () => {
  it('sends configured users to upload and others to the manual profile', () => {
    expect(onboardingDestination(true)).toBe(UPLOAD_AFTER_ONBOARDING);
    expect(onboardingDestination(false)).toBe(MANUAL_PROFILE_PATH);
  });
});

describe('onboarding flag', () => {
  beforeEach(() => localStorage.clear());
  it('persists completion', () => {
    expect(isOnboardingDone()).toBe(false);
    markOnboardingDone();
    expect(isOnboardingDone()).toBe(true);
  });
});
