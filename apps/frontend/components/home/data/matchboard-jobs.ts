export type MatchboardJobKey = 'stravos' | 'oodrive' | 'tevora';

export interface MatchboardJob {
  key: MatchboardJobKey;
  initial: string;
  badgeColor: string;
  roleTitle: string;
  companyLine: string;
  fitLabel: string;
  statusLabel: string;
  dotColor: string;
  outputTitle: string;
  keywords: string[];
  delta: string;
  pct: number;
  before: string;
  after: string;
}

export const MATCHBOARD_JOBS: MatchboardJob[] = [
  {
    key: 'stravos',
    initial: 'S',
    badgeColor: 'bg-emerald-600',
    roleTitle: 'Full-Stack Engineer',
    companyLine: 'Stravos · Paris / Remote',
    fitLabel: '94% FIT',
    statusLabel: 'Ready to tailor',
    dotColor: 'bg-success',
    outputTitle: 'Full-Stack @ Stravos',
    keywords: ['Next.js 15', 'TypeScript', 'PostgreSQL', 'CI/CD'],
    delta: '62% -> 94%',
    pct: 94,
    before:
      'Built web features using React and Node.js and helped maintain backend APIs for internal teams.',
    after:
      'Architected Next.js 15 & TypeScript workflows backed by indexed PostgreSQL queries, cutting P95 latency by 42% across 18k weekly users.',
  },
  {
    key: 'oodrive',
    initial: 'O',
    badgeColor: 'bg-primary',
    roleTitle: 'Senior Frontend Dev',
    companyLine: 'Oodrive · Hybrid',
    fitLabel: '91% FIT',
    statusLabel: 'Click to preview match',
    dotColor: 'bg-primary',
    outputTitle: 'Senior Frontend @ Oodrive',
    keywords: ['React 19', 'Design System', 'Vitest', 'Accessibility'],
    delta: '58% -> 91%',
    pct: 91,
    before: 'Created reusable UI components and wrote unit tests for the frontend dashboard.',
    after:
      'Led modular React 19 component architecture with WCAG AA compliance, raising Vitest coverage from 41% to 89% across 14 modules.',
  },
  {
    key: 'tevora',
    initial: 'T',
    badgeColor: 'bg-amber-600',
    roleTitle: 'Platform Engineer',
    companyLine: 'Tevora · Remote',
    fitLabel: '88% FIT',
    statusLabel: 'Click to preview match',
    dotColor: 'bg-warning',
    outputTitle: 'Platform Eng @ Tevora',
    keywords: ['Docker', 'FastAPI', 'GitHub Actions', 'Observability'],
    delta: '54% -> 88%',
    pct: 88,
    before: 'Worked on deployment scripts and monitored backend services for errors.',
    after:
      'Containerized FastAPI microservices and automated GitHub Actions canary rollouts, reducing deployment rollbacks to <1%.',
  },
];
