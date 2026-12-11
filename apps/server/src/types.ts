export type Track = 'ai' | 'frontend';
export const TRACKS: Track[] = ['ai', 'frontend'];

export interface Profile {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
  hourlyRate: string;
  availability: string;
  assistantNotes: string;
}

export interface KV { id: string; label: string; value: string }
export interface Answer { id: string; question: string; answer: string }
export type DraftKind = 'cover_letter' | 'answer' | 'pitch';
export interface Draft {
  id: string;
  kind: DraftKind;
  question: string;
  jobId: string | null;
  /** The cover letter it was made from, if any. */
  templateId?: string | null;
  jobTitle: string;
  company: string;
  text: string;
  ai: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}
/** Which kind of role a CV or cover letter is for (software track). */
export type RoleKind = 'frontend' | 'backend' | 'fullstack';
export const ROLE_KINDS: RoleKind[] = ['frontend', 'backend', 'fullstack'];

/** A cover letter you keep as a starting point; each job gets its own editable copy (a Draft). */
export interface CoverLetter {
  id: string;
  name: string;
  kind: RoleKind | 'general';
  text: string;
  fileName: string;
  createdAt: string;
  updatedAt: string;
}
export interface Bank { profile: Profile; customFields: KV[]; answers: Answer[]; drafts: Draft[]; coverLetters: CoverLetter[] }

export interface CvFile {
  id: string;
  track: Track;
  label: string;
  fileName: string;
  storedName: string;
  uploadedAt: string;
  isDefault: boolean;
  /** Software track: which role this CV is for (one each: front end, back end, full stack). */
  kind?: RoleKind;
  /** Text read from the file; you can correct it, and AI drafts use it. */
  text?: string;
}

export interface LinkItem { id: string; label: string; url: string }
export interface Hint { id: string; text: string; done: boolean }
export interface Earning { id: string; date: string; amount: number; currency: 'USD' | 'NGN'; hours: number | null; note: string }
export interface Assessment { id: string; name: string; date: string; status: 'pending' | 'passed' | 'failed'; score: string; note: string }

export type SiteStatus = 'not_started' | 'applied' | 'in_review' | 'onboarding' | 'active' | 'rejected';
export type Region = 'nigerian' | 'global';

export interface Site {
  id: string;
  track: Track;
  region: Region;
  name: string;
  url: string;
  status: SiteStatus;
  accountEmail: string;
  notes: string;
  links: LinkItem[];
  hints: Hint[];
  earnings: Earning[];
  assessments: Assessment[];
  /** X / Twitter handle without @ — often the fastest source of news for a platform. */
  twitter: string;
  updates: SiteUpdate[];
  /** Software track: what kind of place this is (job board, community…), used to group the Job Sites page. */
  group?: SiteGroup;
  updatedAt: string;
}

export type SiteGroup = 'board' | 'community' | 'network' | 'company' | 'nigerian';

export interface SiteUpdate { id: string; date: string; text: string; url: string; by: string }
export interface Tweet { id: string; text: string; createdAt: string; url: string; likes?: number; reposts?: number }

export type JobSource = 'telegram' | 'myremotejobs' | 'remoteok' | 'weworkremotely' | 'company' | 'remotive' | 'jobicy' | 'himalayas' | 'expertwoka' | 'hackernews' | 'arbeitnow';

/** A link found in a Telegram post: what it's called, what it's for, and the address. */
export interface TelegramLink { label: string; about: string; url: string }
/** One channel's post about a job. A job posted in several channels keeps one of these per channel, best first. */
export interface TelegramPost {
  channel: string;
  /** Set when the post is a website's listing (e.g. "ExpertWoka") rather than a Telegram channel's. */
  site?: string;
  postUrl: string; postedAt: string; text: string; links: TelegramLink[]; notes: string[] }

export interface Job {
  id: string;
  source: JobSource;
  sources: JobSource[];
  channel?: string;
  /** Every Telegram channel that posted this job, the most informative post first. */
  telegram?: TelegramPost[];
  /** The AI platform / company that is hiring (company boards set it; otherwise derived from company). */
  platform?: string;
  tracks: Track[];
  title: string;
  company: string;
  pay: string;
  payMin: number | null;
  payMax: number | null;
  applyUrl: string;
  sourceUrl: string;
  detailUrl?: string;
  location?: string;
  category?: string;
  type?: string;
  tags: string[];
  overview: string;
  postedAt: string;
  firstSeenAt: string;
}

export interface JobDetails {
  sections: { heading: string; paragraphs: string[]; bullets: string[] }[];
  fetchedAt: string;
  v?: number;
}

export type JobStatus = 'saved' | 'applied' | 'hidden';

export interface Keyword { term: string; weight: number }
export interface FilterSettings { include: Keyword[]; exclude: Keyword[]; minScore: number }

export type Stage = 'applied' | 'assessment' | 'interview' | 'offer' | 'rejected' | 'withdrawn';
export const STAGES: Stage[] = ['applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn'];

export interface Application {
  id: string;
  track: Track;
  jobId: string | null;
  siteId: string | null;
  title: string;
  company: string;
  url: string;
  pay: string;
  stage: Stage;
  cvId: string | null;
  appliedAt: string;
  followUpAt: string | null;
  notes: string;
  history: { stage: Stage; at: string; by: string }[];
  createdBy: string;
  updatedAt: string;
}

/* ---------------- Interview prep ---------------- */

/** The kind of role a prep page is for; picks its likely questions. */
export type PrepRole = 'ai_training' | RoleKind;
export interface PrepQuestion { id: string; text: string; /** Your talking points for it. */ notes: string; source: 'bank' | 'ai' | 'you' | 'past'; done: boolean }
/** How an assessment or interview went, logged afterwards so later prep pages can learn from it. */
export interface Debrief {
  id: string;
  stage: 'assessment' | 'interview';
  date: string;            // YYYY-MM-DD
  rating: number;          // 1–5, how it felt
  outcome: 'waiting' | 'next_round' | 'offer' | 'rejected';
  asked: string;           // questions they actually asked, one per line
  wentWell: string;
  toImprove: string;
  by: string;
  at: string;
}
/** A prep page: made when an application first moves to Assessment or Interview. */
export interface InterviewPrep {
  id: string;
  applicationId: string;
  track: Track;
  role: PrepRole;
  companyNotes: string;
  questions: PrepQuestion[];
  /** Info Bank answers chosen as project stories for this interview. */
  storyIds: string[];
  /** Your own questions for them; ticked once asked. */
  myQuestions: ChecklistItem[];
  /** Definition of done for being ready, like the planner's. */
  checklist: ChecklistItem[];
  debriefs: Debrief[];
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  name: string;
  username: string;
  /** assistant = staff. A client user sees only their own client dashboard. */
  role: 'owner' | 'assistant' | 'client';
  clientId?: string;
  /** Client sign-ins only: the password, encrypted, so the owner and the client's staff can look it up. */
  shownPassword?: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface Activity {
  id: string;
  at: string;
  userId: string;
  userName: string;
  action: string;
  detail: string;
  track?: Track;
}

export interface TelegramChannel { id: string; name: string; track: Track; enabled: boolean }

export type Ats = 'ashby' | 'greenhouse' | 'lever';
export interface CompanyBoard { id: string; name: string; ats: Ats; slug: string; track: Track; enabled: boolean }

export interface Sources {
  telegramChannels: TelegramChannel[];
  /** Built-in channels already offered once (so one you remove isn't added back). */
  seededChannels?: string[];
  companyBoards: CompanyBoard[];
  myremotejobs: boolean;
  remoteok: boolean;
  weworkremotely: boolean;
  remotive: boolean;
  jobicy: boolean;
  himalayas: boolean;
  expertwoka: boolean;
  hackernews: boolean;
  arbeitnow: boolean;
}

export interface NotifySettings {
  enabled: boolean;
  botToken: string;
  chatId: string;
  tracks: Track[];
}

export type TaskCategory = 'routine' | 'apply' | 'scout' | 'profile' | 'assessment' | 'followup' | 'learn' | 'admin' | 'review' | 'rest';
export interface PlannerTask {
  id: string;
  date: string;        // YYYY-MM-DD
  title: string;
  notes: string;
  category: TaskCategory;
  siteId: string | null;
  link: string;        // in-app route, e.g. /ai/scout
  done: boolean;
  order: number;
  /** Definition of done: every item must be ticked before the task counts as done. */
  checklist?: ChecklistItem[];
  /** The day this task was first planned for, if it was carried over to a later day. */
  carriedFrom?: string;
  images?: TaskImage[];
}
/** A screenshot or picture attached to a task (the file itself is kept in DB.images). */
export interface TaskImage { id: string; name: string }
export interface StoredImage { storedName: string; name: string; by: string; at: string }
export interface ChecklistItem { id: string; text: string; done: boolean }
export interface WeekGoal { id: string; week: string; text: string; done: boolean } // week = Monday YYYY-MM-DD
export interface Planner { tasks: PlannerTask[]; goals: WeekGoal[]; createdAt: string; version?: number }

/** Something only the owner can do (AI interview, assessment…), usually logged by an assistant while applying. */
export type OwnerTaskKind = 'ai_interview' | 'assessment' | 'interview' | 'verification' | 'other';
export interface OwnerTaskFollowUp { at: string; by: string; note: string }
export interface OwnerTask {
  id: string;
  track: Track;
  applicationId: string | null;
  siteId: string | null;
  kind: OwnerTaskKind;
  title: string;
  link: string;
  notes: string;
  dueAt: string;          // YYYY-MM-DD
  status: 'open' | 'done';
  outcome: string;        // what happened, written when it's done
  createdBy: string;
  createdAt: string;
  doneAt: string | null;
  followUps: OwnerTaskFollowUp[];
  images?: TaskImage[];
}

export interface DB {
  version: 2;
  /** One-time data changes already applied (see db.ts backfill). */
  migrations: string[];
  /** Key that encrypts client passwords at rest (CLIENT_PASSWORD_KEY on the host overrides it). */
  vaultKey?: string;
  users: User[];
  sessions: Record<string, { userId: string; createdAt: string }>;
  banks: Record<Track, Bank>;
  cvs: CvFile[];
  sites: Site[];
  jobs: Record<string, Job>;
  jobDetails: Record<string, JobDetails>;
  jobState: Record<string, { status: JobStatus; at: string }>;
  applications: Application[];
  /** Interview prep pages, one per application that reached Assessment or Interview. */
  preps: InterviewPrep[];
  planners: Record<Track, Planner>;
  ownerTasks: OwnerTask[];
  /** Pictures attached to tasks, by id. */
  images: Record<string, StoredImage>;
  clients: Client[];
  clientTasks: ClientTask[];
  clientApps: ClientApplication[];
  /** Lagos date the last daily "tasks waiting for you" reminder went out. */
  ownerReminderDay: string;
  filters: Record<Track, FilterSettings>;
  sources: Sources;
  notify: NotifySettings;
  notified: string[];
  ai: { apiKey: string };
  x: { bearerToken: string };
  tweetCache: Record<string, { at: string; tweets: Tweet[]; error?: string }>;
  activity: Activity[];
  lastScrape: { at: string; counts: Record<string, number>; errors: string[] } | null;
}

/* ---------------- Clients ---------------- */

export type ClientStatus = 'active' | 'paused' | 'done';
export const CLIENT_PROFILE_KEYS = ['fullName', 'email', 'phone', 'location', 'headline', 'linkedin', 'github', 'portfolio', 'targetRoles', 'expectedPay', 'availability'] as const;
export type ClientProfileKey = (typeof CLIENT_PROFILE_KEYS)[number];

/** A detail on the client's bio. `ask` = the client is asked to fill it in. */
export interface ClientField { id: string; label: string; value: string; hint: string; ask: boolean; updatedAt: string; updatedBy: string }
export interface ClientDoc { id: string; label: string; fileName: string; storedName: string; uploadedAt: string; uploadedBy: string }

export interface Client {
  id: string;
  name: string;
  status: ClientStatus;
  /** Staff (assistant users) who can see and work on this client. */
  staffIds: string[];
  profile: Record<ClientProfileKey, string>;
  /** Long-form bio / background, written or imported from a file. */
  bio: string;
  fields: ClientField[];
  docs: ClientDoc[];
  /** One-time code for the client's sign-up link; cleared once used. */
  inviteCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ClientTaskStatus = 'backlog' | 'todo' | 'in_progress' | 'in_review' | 'done';
export const CLIENT_TASK_STATUSES: ClientTaskStatus[] = ['backlog', 'todo', 'in_progress', 'in_review', 'done'];
export type Priority = 'low' | 'medium' | 'high';

export interface ClientTask {
  id: string;
  clientId: string;
  title: string;
  description: string;
  status: ClientTaskStatus;
  priority: Priority;
  dueDate: string | null; // YYYY-MM-DD
  order: number;
  /** Clickable links the client needs for the task (an interview booking, a form, a course…). */
  links: TaskLink[];
  images?: TaskImage[];
  comments: { id: string; at: string; by: string; text: string }[];
  history: { status: ClientTaskStatus; at: string; by: string }[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskLink { id: string; label: string; url: string }

/** An application made for (or by) a client: same stages as your own applications. */
export interface ClientApplication {
  id: string;
  clientId: string;
  title: string;
  company: string;
  url: string;
  pay: string;
  source: string;
  stage: Stage;
  docId: string | null; // the CV / document sent, from the client's documents
  jobId?: string | null; // the scouted job it came from
  /** Which Applications page it also shows on (AI Jobs or Software Jobs); null = only on the client's page. */
  track?: Track | null;
  appliedAt: string;
  followUpAt: string | null;
  notes: string;
  history: { stage: Stage; at: string; by: string }[];
  createdBy: string;
  updatedAt: string;
}
