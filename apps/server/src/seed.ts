import { randomUUID } from 'node:crypto';
import type { Ats, Bank, DB, FilterSettings, Region, Site, Sources, Track } from './types.js';

export const uid = () => randomUUID().slice(0, 8);
const now = () => new Date().toISOString();

export function makeSite(track: Track, region: Region, name: string, url: string, hints: string[] = []): Site {
  return {
    id: uid(),
    track,
    region,
    name,
    url,
    status: 'not_started',
    accountEmail: '',
    notes: '',
    links: url ? [{ id: uid(), label: 'Homepage', url }] : [],
    hints: hints.map((text) => ({ id: uid(), text, done: false })),
    earnings: [],
    assessments: [],
    twitter: TWITTER_HANDLES[name.toLowerCase()] ?? '',
    updates: [],
    updatedAt: now(),
  };
}

/** Known X handles for platforms (editable per site). */
export const TWITTER_HANDLES: Record<string, string> = {
  mercor: 'mercor_ai',
  'micro-1': 'micro1_ai',
  micro1: 'micro1_ai',
  turing: 'turingcom',
  outlier: 'outlier_ai',
  'scale ai / remotasks': 'scale_AI',
  toloka: 'TolokaAI',
  'handshake ai': 'joinhandshake',
};

/** Public careers boards of AI-training platforms and labs (verified slugs). */
export const AI_COMPANY_BOARDS: [string, Ats, string][] = [
  ['Mercor', 'ashby', 'mercor'],
  ['AfterQuery', 'ashby', 'afterquery'],
  ['Toloka', 'greenhouse', 'toloka'],
  ['Invisible Technologies', 'greenhouse', 'invisibletech'],
  ['Scale AI', 'greenhouse', 'scaleai'],
  ['Labelbox (Alignerr)', 'greenhouse', 'labelbox'],
  ['Snorkel AI', 'greenhouse', 'snorkelai'],
  ['Prolific', 'greenhouse', 'prolific'],
  ['Appen', 'greenhouse', 'appen'],
  ['Turing', 'greenhouse', 'turing'],
];

/** Telegram channels that post AI-training jobs (checked Dec 2026: active, one or more jobs per post with title, company and pay). */
export const TELEGRAM_CHANNELS = ['GigFinderNG', 'AITraining_Jobs', 'aitrainerjobs', 'aitrainerwork', 'aitrainingjobsdaily'];

export const defaultSources = (): Sources => ({
  telegramChannels: TELEGRAM_CHANNELS.map((name) => ({ id: uid(), name, track: 'ai' as const, enabled: true })),
  seededChannels: [...TELEGRAM_CHANNELS],
  companyBoards: AI_COMPANY_BOARDS.map(([name, ats, slug]) => ({ id: uid(), name, ats, slug, track: 'ai', enabled: true })),
  myremotejobs: true,
  remoteok: true,
  weworkremotely: true,
  remotive: true,
  jobicy: true,
  himalayas: true,
  expertwoka: true,
});

/** The user's own AI list (Life Planner), in their order. URLs left blank where unknown. */
export const NIGERIAN_AI_SITES: [string, string, string[]?][] = [
  ['Mercor', 'https://work.mercor.com'],
  ['Micro-1', 'https://jobs.micro1.ai', ['AI interview (Zara) — keep answers concrete']],
  ['Testlo', ''],
  ['Begun', 'https://agent.askethos.com', ['Formerly Ethos']],
  ['SME-Careers', ''],
  ['SME Careers', ''],
  ['After Query', 'https://www.afterquery.com'],
  ['Turing', 'https://www.turing.com'],
  ['Curatrain', ''],
  ['Mevidial', ''],
  ['Vetto Platform', ''],
];

export const GLOBAL_AI_SITES: [string, string, string[]?][] = [
  ['Outlier', 'https://outlier.ai', ['Pick the coding / software engineering track during onboarding']],
  ['DataAnnotation', 'https://www.dataannotation.tech', ['Coding assessment unlocks higher-paying projects']],
  ['Alignerr', 'https://www.alignerr.com'],
  ['Handshake AI', 'https://joinhandshake.com/move-program'],
  ['Scale AI / Remotasks', 'https://scale.com/careers'],
  ['Welo Data', 'https://welocalize.com/welo-data'],
  ['Toloka', 'https://toloka.ai'],
];

const NIGERIAN_FE_SITES: [string, string][] = [
  ['Jobberman', 'https://www.jobberman.com'],
  ['MyJobMag', 'https://www.myjobmag.com'],
  ['Andela', 'https://andela.com'],
  ['TalentQL', 'https://talentql.com'],
];

const GLOBAL_FE_SITES: [string, string][] = [
  ['Wellfound', 'https://wellfound.com'],
  ['LinkedIn Jobs', 'https://www.linkedin.com/jobs'],
  ['Remote OK', 'https://remoteok.com'],
  ['We Work Remotely', 'https://weworkremotely.com'],
  ['Arc.dev', 'https://arc.dev'],
  ['Toptal', 'https://www.toptal.com'],
  ['Braintrust', 'https://www.usebraintrust.com'],
];

const kw = (terms: string[], weight: number) => terms.map((term) => ({ term, weight }));

const COMMON_EXCLUDE = [
  ...kw(['nurse', 'physician', 'medical doctor', 'dermatolog', 'pharmac', 'lawyer', 'attorney', 'paralegal', 'legal expert', 'brazil', 'portuguese', 'spanish', 'french', 'german', 'japanese', 'korean', 'chinese', 'mandarin', 'italian', 'arabic', 'hindi', 'dutch', 'turkish', 'inspector', 'driver', 'security clearance'], 6),
  ...kw(['usa only', 'us only', 'u.s. only', 'us-based', 'us residents'], 2),
];

export const AI_FILTER: FilterSettings = {
  include: [
    ...kw(['ai trainer', 'ai training', 'rlhf', 'llm', 'rater', 'red team', 'red-team', 'prompt', 'ai tutor', 'annotat', 'code review', 'coding expert', 'generalist', 'fact-check', 'reasoning', 'model training', 'evaluat'], 3),
    ...kw(['software engineer', 'software developer', 'full-stack', 'full stack', 'fullstack', 'frontend', 'front-end', 'front end', 'backend', 'back-end', 'typescript', 'javascript', 'react', 'next.js', 'node.js', 'nodejs', 'golang', 'go developer', 'solidity', 'web3'], 4),
    ...kw(['programmer', 'coding', 'coder', 'blockchain', 'swe'], 3),
    ...kw(['developer', 'engineer', 'fintech', 'payments', 'e-commerce', 'technical writ', 'writer', 'writing', 'igbo', 'pidgin', 'nigeria', 'africa', 'english'], 1),
  ],
  exclude: COMMON_EXCLUDE,
  minScore: 4,
};

export const FRONTEND_FILTER: FilterSettings = {
  include: [
    ...kw(['frontend', 'front-end', 'front end', 'react', 'next.js', 'nextjs', 'typescript', 'react native', 'tailwind', 'ui engineer', 'web developer'], 4),
    ...kw(['javascript', 'full-stack', 'full stack', 'fullstack', 'software engineer', 'pwa', 'web app'], 3),
    ...kw(['node.js', 'design system', 'fintech', 'payments', 'e-commerce', 'engineer', 'developer'], 1),
  ],
  exclude: [...COMMON_EXCLUDE, ...kw(['php', 'wordpress', 'angular'], 2)],
  minScore: 6,
};

export function seedBank(track: Track): Bank {
  return {
    profile: {
      fullName: 'Monanu Ifenna',
      headline:
        track === 'ai'
          ? 'Senior Software Engineer · Full-Stack (TypeScript, Go) · AI Code Reviewer & Trainer'
          : 'Senior Frontend Engineer · React, Next.js, TypeScript · Payments & e-commerce',
      email: 'ifennamonanu70@gmail.com',
      phone: '+234 905 265 0619',
      location: 'Lagos, Nigeria',
      linkedin: 'https://linkedin.com/in/ifennamonanu',
      github: 'https://github.com/Ifenna-Pascal',
      portfolio: 'https://ifenna.vercel.app',
      hourlyRate: '',
      availability:
        track === 'ai'
          ? 'Open to remote contract AI training & evaluation roles'
          : 'Open to remote full-time and contract frontend roles',
      assistantNotes:
        track === 'ai'
          ? 'Focus on: AI training / evaluation (coding expert, RLHF, rater, red-teaming), generalist AI roles, and software engineering (TypeScript, React, Node, Go).\nSkip: roles that require a language other than English / Igbo / Nigerian Pidgin, medical or legal licences, or US-only residency.\nAlways use the AI CV in this bank, and the email above for sign-ups.'
          : 'Focus on: remote frontend / full-stack roles using React, Next.js and TypeScript (fintech and e-commerce are a plus).\nSkip: PHP/WordPress-only roles, on-site roles outside Lagos, and US-only roles.\nUse the Frontend CV for these applications.',
    },
    drafts: [],
    customFields: [
      { id: uid(), label: 'Years of experience', value: '5+' },
      { id: uid(), label: 'Education', value: 'B.Eng. Computer Engineering — ESUT (2022)' },
      { id: uid(), label: 'Primary languages', value: 'TypeScript, JavaScript, Go, SQL' },
      { id: uid(), label: 'Spoken languages', value: 'English (professional), Igbo, Nigerian Pidgin' },
      { id: uid(), label: 'Certifications', value: 'IBM Front-End Developer (2025), Meta Front-End Developer (2024)' },
    ],
    answers:
      track === 'ai'
        ? [
            {
              id: uid(),
              question: 'Tell us about yourself',
              answer:
                'I am a senior software engineer with 5+ years building production systems (payment gateways, escrow and multi-store commerce) in TypeScript, React, Node.js and Go. I currently work as an AI code reviewer and trainer on Claude model-training projects: grading model-generated code, writing coding prompts with reference solutions and ranking model responses with written rationales.',
            },
            {
              id: uid(),
              question: 'Describe your AI training / evaluation experience',
              answer:
                'Review and grade model-generated TypeScript, JavaScript and Go for correctness, edge cases, security and test quality; author challenging coding prompts with reference solutions and tests; produce step-by-step reasoning demonstrations; rank model responses (RLHF preference data) with written justifications; fact-check and red-team prompts to surface safety and reasoning failures.',
            },
          ]
        : [
            {
              id: uid(),
              question: 'Tell us about yourself',
              answer:
                'Senior frontend engineer with 5+ years shipping production React and Next.js apps in TypeScript — a payment gateway at Tranzakt Finance (2.3× transaction volume), a multi-store commerce platform at Mallgrid (50+ merchants) and offline-capable PWAs that grew mobile users 1.5×. I care about tested, accessible, fast interfaces.',
            },
          ],
  };
}

export function seed(): DB {
  return {
    version: 2,
    users: [],
    sessions: {},
    banks: { ai: seedBank('ai'), frontend: seedBank('frontend') },
    cvs: [],
    sites: [
      ...NIGERIAN_AI_SITES.map(([n, u, h]) => makeSite('ai', 'nigerian', n, u, h)),
      ...GLOBAL_AI_SITES.map(([n, u, h]) => makeSite('ai', 'global', n, u, h)),
      ...NIGERIAN_FE_SITES.map(([n, u]) => makeSite('frontend', 'nigerian', n, u)),
      ...GLOBAL_FE_SITES.map(([n, u]) => makeSite('frontend', 'global', n, u)),
    ],
    jobs: {},
    jobDetails: {},
    jobState: {},
    applications: [],
    planners: { ai: { tasks: [], goals: [], createdAt: '' }, frontend: { tasks: [], goals: [], createdAt: '' } },
    ownerTasks: [],
    ownerReminderDay: '',
    filters: { ai: AI_FILTER, frontend: FRONTEND_FILTER },
    sources: defaultSources(),
    notify: { enabled: false, botToken: '', chatId: '', tracks: ['ai', 'frontend'] },
    notified: [],
    ai: { apiKey: '' },
    x: { bearerToken: '' },
    tweetCache: {},
    activity: [],
    lastScrape: null,
  };
}
