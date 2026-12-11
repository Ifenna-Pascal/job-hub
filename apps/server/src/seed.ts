import { randomUUID } from 'node:crypto';
import type { Ats, Bank, DB, FilterSettings, Region, Site, SiteGroup, Sources, Track } from './types.js';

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

/**
 * Software companies with public boards that hire remotely (checked Dec 2026), plus Moniepoint and Andela.
 * Picked from the "Job hunting website feasibility" research: company boards were the best source.
 */
export const SOFTWARE_COMPANY_BOARDS: [string, Ats, string][] = [
  ['Supabase', 'ashby', 'supabase'],
  ['PostHog', 'ashby', 'posthog'],
  ['Linear', 'ashby', 'linear'],
  ['GitLab', 'greenhouse', 'gitlab'],
  ['Grafana Labs', 'greenhouse', 'grafanalabs'],
  ['Mozilla', 'greenhouse', 'mozilla'],
  ['n8n', 'ashby', 'n8n'],
  ['Replit', 'ashby', 'replit'],
  ['Sanity', 'ashby', 'sanity'],
  ['Netlify', 'greenhouse', 'netlify'],
  ['Vercel', 'greenhouse', 'vercel'],
  ['Railway', 'ashby', 'railway'],
  ['Resend', 'ashby', 'resend'],
  ['Zapier', 'ashby', 'zapier'],
  ['Airbyte', 'ashby', 'airbyte'],
  ['Oyster', 'ashby', 'oyster'],
  ['Coinbase', 'greenhouse', 'coinbase'],
  ['Alchemy', 'ashby', 'alchemy'],
  ['Phantom', 'ashby', 'phantom'],
  ['Uniswap Labs', 'ashby', 'uniswap'],
  ['Paxos', 'ashby', 'paxos'],
  ['Consensys', 'greenhouse', 'consensys'],
  ['Moniepoint', 'greenhouse', 'moniepoint'],
  ['Andela', 'ashby', 'andela'],
];

/** Telegram channels that post AI-training jobs (checked Dec 2026: active, one or more jobs per post with title, company and pay). */
export const TELEGRAM_CHANNELS = ['GigFinderNG', 'AITraining_Jobs', 'aitrainerjobs', 'aitrainerwork', 'aitrainingjobsdaily'];

export const defaultSources = (): Sources => ({
  telegramChannels: TELEGRAM_CHANNELS.map((name) => ({ id: uid(), name, track: 'ai' as const, enabled: true })),
  seededChannels: [...TELEGRAM_CHANNELS],
  companyBoards: [
    ...AI_COMPANY_BOARDS.map(([name, ats, slug]) => ({ id: uid(), name, ats, slug, track: 'ai' as const, enabled: true })),
    ...SOFTWARE_COMPANY_BOARDS.map(([name, ats, slug]) => ({ id: uid(), name, ats, slug, track: 'frontend' as const, enabled: true })),
  ],
  myremotejobs: true,
  remoteok: true,
  weworkremotely: true,
  remotive: true,
  jobicy: true,
  himalayas: true,
  expertwoka: true,
  hackernews: true,
  arbeitnow: true,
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

/**
 * Software track places, grouped by kind. Communities, LinkedIn post search, X live search, open-source
 * bounties and funded startups come from the job-hunting thread reviewed in "Job hunting website feasibility";
 * they can't be scraped reliably, so they live here as links with how-to hints.
 */
export const SOFTWARE_SITES: [SiteGroup, string, string, string[]?][] = [
  ['board', 'Wellfound', 'https://wellfound.com/jobs', ['Startup roles; filter Remote + your stack', 'Check "Recently funded" startups: new funding usually means hiring soon']],
  ['board', 'LinkedIn Jobs', 'https://www.linkedin.com/jobs', ['Turn on "Open to work" (recruiters only)', 'Save a search for React / Next.js / Node / Go, Remote, past 24 hours']],
  ['board', 'Hacker News: Who is hiring?', 'https://news.ycombinator.com/submitted?id=whoishiring', ['A new thread on the 1st of each month: scouted automatically', 'Posts are often written by founders or engineers: reply or email them directly']],
  ['board', 'Remote OK', 'https://remoteok.com'],
  ['board', 'We Work Remotely', 'https://weworkremotely.com'],
  ['board', 'Himalayas', 'https://himalayas.app/jobs'],
  ['board', 'Remotive', 'https://remotive.com'],
  ['board', 'web3.career', 'https://web3.career', ['Web3 / Solidity / TypeScript roles']],
  ['board', 'Welcome to the Jungle (Otta)', 'https://app.welcometothejungle.com'],
  ['network', 'Arc.dev', 'https://arc.dev', ['Vetting: profile review, then a technical interview']],
  ['network', 'Toptal', 'https://www.toptal.com/developers', ['Several screening rounds; contract work once accepted']],
  ['network', 'Braintrust', 'https://www.usebraintrust.com'],
  ['network', 'Turing', 'https://www.turing.com/jobs', ['Developer vetting tests (TypeScript, Go)']],
  ['network', 'Lemon.io', 'https://lemon.io/for-developers', ['Contract roles with startups; 4+ years experience']],
  ['network', 'Contra', 'https://contra.com', ['Commission-free freelance profile and portfolio']],
  ['network', 'Algora', 'https://algora.io', ['Paid open-source bounties: contribute before you pitch a maintainer']],
  ['community', 'Reactiflux (Discord)', 'https://www.reactiflux.com', ['React community: watch the jobs / hiring channels', 'Help people first; ask for referrals later']],
  ['community', 'Gophers Slack', 'https://invite.slack.golangbridge.org', ['Go community: #jobs channel']],
  ['community', 'Indie Hackers', 'https://www.indiehackers.com', ['Founders posting what they need help with']],
  ['community', 'r/forhire (Reddit)', 'https://www.reddit.com/r/forhire', ['Look for [Hiring] posts; reply fast']],
  ['community', 'r/remotejs (Reddit)', 'https://www.reddit.com/r/remotejs'],
  ['community', 'LinkedIn post search: hiring', 'https://www.linkedin.com/search/results/content/?keywords=%22hiring%22%20AND%20(react%20OR%20%22next.js%22%20OR%20node%20OR%20golang)%20AND%20remote&sortBy=%22date_posted%22', ['Posts, not job ads: roles that never reach job boards', 'Comment, then message the poster with a 2-line intro']],
  ['community', 'X live search: hiring', 'https://x.com/search?q=%22hiring%22%20(react%20OR%20nextjs%20OR%20golang%20OR%20%22full%20stack%22)%20remote&f=live', ['Fresh "we\'re hiring" / "need help" posts; reply within a day']],
  ['nigerian', 'Jobberman', 'https://www.jobberman.com'],
  ['nigerian', 'MyJobMag', 'https://www.myjobmag.com'],
  ['nigerian', 'Andela', 'https://andela.com'],
  ['nigerian', 'TalentQL', 'https://talentql.com'],
  ['nigerian', 'Moniepoint careers', 'https://moniepoint.com/careers', ['Scouted automatically from their careers board']],
];

export const makeSoftwareSite = ([group, name, url, hints]: (typeof SOFTWARE_SITES)[number]): Site =>
  ({ ...makeSite('frontend', group === 'nigerian' ? 'nigerian' : 'global', name, url, hints), group });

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

/** Match rules before the track became Software Jobs (kept to recognise an unedited copy). */
export const OLD_FRONTEND_FILTER: FilterSettings = {
  include: [
    ...kw(['frontend', 'front-end', 'front end', 'react', 'next.js', 'nextjs', 'typescript', 'react native', 'tailwind', 'ui engineer', 'web developer'], 4),
    ...kw(['javascript', 'full-stack', 'full stack', 'fullstack', 'software engineer', 'pwa', 'web app'], 3),
    ...kw(['node.js', 'design system', 'fintech', 'payments', 'e-commerce', 'engineer', 'developer'], 1),
  ],
  exclude: [...COMMON_EXCLUDE, ...kw(['php', 'wordpress', 'angular'], 2)],
  minScore: 6,
};

/** Software Jobs: front-end, back-end and full-stack roles on your stack. */
export const SOFTWARE_FILTER: FilterSettings = {
  include: [
    ...kw(['frontend', 'front-end', 'front end', 'backend', 'back-end', 'back end', 'full-stack', 'full stack', 'fullstack', 'react', 'next.js', 'nextjs', 'typescript', 'node.js', 'nodejs', 'golang', 'go engineer', 'go developer'], 4),
    ...kw(['javascript', 'software engineer', 'software developer', 'web developer', 'ui engineer', 'product engineer', 'api', 'react native', 'solidity', 'web3', 'tailwind', 'postgres'], 3),
    ...kw(['engineer', 'developer', 'fintech', 'payments', 'e-commerce', 'design system', 'pwa', 'graphql', 'rest api', 'docker', 'aws', 'remote'], 1),
  ],
  exclude: [
    ...COMMON_EXCLUDE,
    ...kw(['sales', 'account executive', 'recruiter', 'marketing', 'designer', 'data scientist', 'machine learning researcher', 'internship', 'manager, ', 'counsel', 'paralegal', 'purchasing', 'procurement', 'legal operations', 'compliance program', 'head of m&a', 'sap '], 3),
    ...kw(['php', 'wordpress', 'angular', '.net', 'c#', 'java ', 'ruby', 'ios', 'android', 'embedded', 'hardware'], 2),
  ],
  minScore: 6,
};

export const OLD_FRONTEND_PROFILE = {
  headline: 'Senior Frontend Engineer · React, Next.js, TypeScript · Payments & e-commerce',
  availability: 'Open to remote full-time and contract frontend roles',
  assistantNotes: 'Focus on: remote frontend / full-stack roles using React, Next.js and TypeScript (fintech and e-commerce are a plus).\nSkip: PHP/WordPress-only roles, on-site roles outside Lagos, and US-only roles.\nUse the Frontend CV for these applications.',
};
export const SOFTWARE_HEADLINE = 'Senior Software Engineer · Front end, back end & full stack · React, Next.js, Node.js, Go, TypeScript';
export const SOFTWARE_AVAILABILITY = 'Open to remote full-time and contract software roles (front end, back end, full stack)';
export const SOFTWARE_NOTES =
  'Focus on: remote front-end, back-end and full-stack roles on React, Next.js, Node.js, Go and TypeScript (fintech, payments, e-commerce and web3 are a plus).\nSkip: PHP/WordPress-only, .NET/Java-only and on-site roles outside Lagos, and US-only roles.\nCV: use the Front-end CV for front-end roles, the Back-end CV for back-end roles and the Full-stack CV for everything else (Info Bank → CVs).\nCover letter: start from the matching letter in Info Bank → Cover letters, then edit it for the job.';

export function seedBank(track: Track): Bank {
  return {
    profile: {
      fullName: 'Monanu Ifenna',
      headline:
        track === 'ai'
          ? 'Senior Software Engineer · Full-Stack (TypeScript, Go) · AI Code Reviewer & Trainer'
          : SOFTWARE_HEADLINE,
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
          : SOFTWARE_AVAILABILITY,
      assistantNotes:
        track === 'ai'
          ? 'Focus on: AI training / evaluation (coding expert, RLHF, rater, red-teaming), generalist AI roles, and software engineering (TypeScript, React, Node, Go).\nSkip: roles that require a language other than English / Igbo / Nigerian Pidgin, medical or legal licences, or US-only residency.\nAlways use the AI CV in this bank, and the email above for sign-ups.'
          : SOFTWARE_NOTES,
    },
    drafts: [],
    coverLetters: [],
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
                'Senior software engineer with 5+ years shipping production systems in TypeScript, React, Next.js, Node.js and Go — a payment gateway at Tranzakt Finance (2.3× transaction volume), a multi-store commerce platform at Mallgrid (50+ merchants) and offline-capable PWAs that grew mobile users 1.5×. I work across the front end and back end and care about tested, accessible, fast software.',
            },
          ],
  };
}

export function seed(): DB {
  return {
    version: 2,
    migrations: [],
    users: [],
    sessions: {},
    banks: { ai: seedBank('ai'), frontend: seedBank('frontend') },
    cvs: [],
    sites: [
      ...NIGERIAN_AI_SITES.map(([n, u, h]) => makeSite('ai', 'nigerian', n, u, h)),
      ...GLOBAL_AI_SITES.map(([n, u, h]) => makeSite('ai', 'global', n, u, h)),
      ...SOFTWARE_SITES.map(makeSoftwareSite),
    ],
    jobs: {},
    jobDetails: {},
    jobState: {},
    applications: [],
    preps: [],
    planners: { ai: { tasks: [], goals: [], createdAt: '' }, frontend: { tasks: [], goals: [], createdAt: '' } },
    ownerTasks: [],
    clients: [],
    clientTasks: [],
    clientApps: [], images: {},
    ownerReminderDay: '',
    filters: { ai: AI_FILTER, frontend: SOFTWARE_FILTER },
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
