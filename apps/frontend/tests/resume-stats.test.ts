import { describe, expect, it } from 'vitest';
import type { ResumeData } from '@/components/dashboard/resume-component';
import {
  computeResumeStats,
  countWords,
  extractBullets,
  extractResumeText,
} from '@/lib/utils/resume-stats';

const resume: ResumeData = {
  personalInfo: { name: 'Ada Lovelace', title: 'Engineer', avatar: 'data:image/png;base64,AAAA' },
  summary: 'Backend engineer.',
  workExperience: [
    {
      id: 1,
      title: 'Engineer',
      company: 'Acme',
      description: [
        'Reduced latency by 40% across 12 services', // verb + number
        'Built an internal CLI', // verb, no number
        'Responsible for deployments', // neither
        '<p>Led a team of 5 people</p>', // html, verb + number
      ],
      descriptionStyles: ['bullet', 'bullet', 'bullet', 'bullet'],
    },
  ],
  education: [{ id: 1, institution: 'MIT', degree: 'BSc' }],
  additional: { technicalSkills: ['Python'] },
};

describe('extractBullets', () => {
  it('collects bullets from every section and strips markup', () => {
    const bullets = extractBullets({
      ...resume,
      personalProjects: [{ id: 1, name: 'P', description: ['Shipped it'] }],
      customSections: {
        c1: { sectionType: 'itemList', items: [{ id: 1, description: ['Won an award'] }] },
      },
    });
    expect(bullets).toContain('Led a team of 5 people');
    expect(bullets).toContain('Shipped it');
    expect(bullets).toContain('Won an award');
    expect(bullets).toHaveLength(6);
  });
});

describe('extractResumeText / countWords', () => {
  it('ignores layout data and the avatar data URL', () => {
    const text = extractResumeText(resume);
    expect(text).not.toContain('data:image');
    expect(text.split(' ')).not.toContain('bullet');
    expect(text).toContain('Ada Lovelace');
  });

  it('counts words', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('  one   two\nthree ')).toBe(3);
  });
});

describe('computeResumeStats', () => {
  it('scores quantification, action verbs and sections like the backend scorer', () => {
    const stats = computeResumeStats(resume);
    expect(stats.bulletCount).toBe(4);
    expect(stats.quantifiedBullets).toBe(2); // "40%/12 services", "5 people"
    expect(stats.actionVerbBullets).toBe(3); // Reduced, Built, Led
    expect(stats.scores.quantification).toBe(50);
    expect(stats.scores.actionVerbs).toBe(75);
    // summary + experience + education + skills present
    expect(stats.scores.sectionCompleteness).toBe(100);
    expect(stats.scores.keywordMatch).toBeNull();
  });

  it('renormalizes weights without a job description', () => {
    const stats = computeResumeStats(resume);
    // (100*.15 + 50*.20 + 75*.15) / .50 = 72.5
    expect(stats.overall).toBe(72.5);
  });

  it('adds keyword match when a job description is given', () => {
    const withJd = computeResumeStats(resume, 'Backend engineer with Python and Kubernetes');
    expect(withJd.scores.keywordMatch).not.toBeNull();
    // "backend", "engineer", "python" appear; "kubernetes" does not.
    expect(withJd.scores.keywordMatch).toBe(75);
    // (100*.15 + 50*.20 + 75*.15 + 75*.30) / .80
    expect(withJd.overall).toBe(
      Math.round(((100 * 0.15 + 50 * 0.2 + 75 * 0.15 + 75 * 0.3) / 0.8) * 10) / 10
    );
  });

  it('is zero-safe for an empty resume', () => {
    const stats = computeResumeStats({});
    expect(stats.words).toBe(0);
    expect(stats.bulletCount).toBe(0);
    expect(stats.scores).toEqual({
      sectionCompleteness: 0,
      quantification: 0,
      actionVerbs: 0,
      keywordMatch: null,
    });
    expect(stats.overall).toBe(0);
  });

  it('treats a missing action verb as missing, not as a match', () => {
    const stats = computeResumeStats({
      workExperience: [{ id: 1, description: ['Responsible for things'] }],
    });
    expect(stats.actionVerbBullets).toBe(0);
  });
});
