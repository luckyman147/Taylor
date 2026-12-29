export interface WorkspaceModuleItem {
  href: string;
  title: string;
  subtitle: string;
}

export interface WelcomeFeatureItem {
  tag: string;
  title: string;
  desc: string;
  dotColor: string;
  tagColor: string;
  featured?: boolean;
}

export interface WorkflowStepItem {
  num: string;
  title: string;
  desc: string;
}

export const WORKSPACE_MODULES: WorkspaceModuleItem[] = [
  { href: '/resume-wizard', title: '+ Create Resume', subtitle: 'AI-tailored for a job' },
  { href: '/job-scraper', title: 'Scrape Jobs', subtitle: 'Find opportunities' },
  { href: '/companies', title: 'Company Tracker', subtitle: 'Track companies' },
  { href: '/contacts', title: 'Contact Tracker', subtitle: 'Manage your contacts' },
  { href: '/interview-practice', title: 'Interview Practice', subtitle: 'Practice interviews' },
];

export const WELCOME_FEATURES: WelcomeFeatureItem[] = [
  {
    tag: '01 · CORE ENGINE',
    title: 'AI-Powered Tailoring',
    desc: 'Every resume is rewritten to match the job description. Keyword-optimized, ATS-friendly, and grounded in your real experience.',
    dotColor: 'bg-emerald-400',
    tagColor: 'text-white/70',
    featured: true,
  },
  {
    tag: '02 · SCORING',
    title: 'ATS Match Scoring',
    desc: 'See your match score and missing keywords before you apply. Know exactly where your resume stands.',
    dotColor: 'bg-success',
    tagColor: 'text-success',
  },
  {
    tag: '03 · CONTROL',
    title: 'Inline Diff Preview',
    desc: 'Inspect every single change the AI makes. Accept, reject, or regenerate individual bullets with full control.',
    dotColor: 'bg-warning',
    tagColor: 'text-warning',
  },
  {
    tag: '04 · DISCOVERY',
    title: 'Multi-Source Job Scraping',
    desc: 'Pull jobs from LinkedIn, RemoteOK, and freelance boards into one unified feed ready for instant tailoring.',
    dotColor: 'bg-primary',
    tagColor: 'text-primary',
  },
  {
    tag: '05 · TYPESETTING',
    title: 'LaTeX & PDF Templates',
    desc: 'Recruiter-approved single-column, modern two-column, and Computer Modern LaTeX layouts with zero formatting fluff.',
    dotColor: 'bg-ink',
    tagColor: 'text-ink-soft',
  },
  {
    tag: '06 · PIPELINE',
    title: 'Kanban Tracker & Prep',
    desc: 'Track every application, company, and recruiter contact alongside AI-guided interview practice.',
    dotColor: 'bg-destructive',
    tagColor: 'text-destructive',
  },
];

export const WORKFLOW_STEPS: WorkflowStepItem[] = [
  {
    num: '01',
    title: 'Upload Master',
    desc: 'Drop your PDF or DOCX resume. Taylor parses it into structured, reusable blocks.',
  },
  {
    num: '02',
    title: 'Paste Job JD',
    desc: 'Paste any job description or pick a scraped role. One click extracts key signals.',
  },
  {
    num: '03',
    title: 'Review Diff',
    desc: 'Compare before and after side-by-side. Approve the edits you like, reject the rest.',
  },
  {
    num: '04',
    title: 'Export & Track',
    desc: 'Download a crisp LaTeX PDF and move the application onto your Kanban board.',
  },
];
