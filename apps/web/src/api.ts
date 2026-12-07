export type Track = 'ai' | 'frontend';
export const TRACKS: Track[] = ['ai', 'frontend'];

export interface Profile {
  fullName: string; headline: string; email: string; phone: string; location: string;
  linkedin: string; github: string; portfolio: string; hourlyRate: string; availability: string;
  assistantNotes: string;
}
export type RoleKind = 'frontend' | 'backend' | 'fullstack';
export const ROLE_KINDS: RoleKind[] = ['frontend', 'backend', 'fullstack'];
export interface CvFile { id: string; track: Track; label: string; fileName: string; uploadedAt: string; isDefault: boolean; kind?: RoleKind; textLength?: number }
export interface CoverLetter { id: string; name: string; kind: RoleKind | 'general'; text: string; fileName: string; createdAt: string; updatedAt: string }
export interface KV { id: string; label: string; value: string }
export interface Answer { id: string; question: string; answer: string }
export type TaskCategory = 'routine' | 'apply' | 'scout' | 'profile' | 'assessment' | 'followup' | 'learn' | 'admin' | 'review' | 'rest';
export interface ChecklistItem { id: string; text: string; done: boolean }
export interface PlannerTask { id: string; date: string; title: string; notes: string; category: TaskCategory; siteId: string | null; link: string; done: boolean; order: number; checklist?: ChecklistItem[]; carriedFrom?: string }
export interface WeekGoal { id: string; week: string; text: string; done: boolean }
export interface Planner { tasks: PlannerTask[]; goals: WeekGoal[]; createdAt: string }

export type DraftKind = 'cover_letter' | 'answer' | 'pitch';
export interface SavedDraft {
  id: string; kind: DraftKind; question: string; jobId: string | null; jobTitle: string; company: string;
  text: string; ai: boolean; createdAt: string; updatedAt: string; createdBy: string; templateId?: string;
}
export interface Bank { profile: Profile; customFields: KV[]; answers: Answer[]; drafts: SavedDraft[]; cvs: CvFile[]; coverLetters: CoverLetter[] }

export interface LinkItem { id: string; label: string; url: string }
export interface Hint { id: string; text: string; done: boolean }
export interface Earning { id: string; date: string; amount: number; currency: 'USD' | 'NGN'; hours: number | null; note: string }
export interface Assessment { id: string; name: string; date: string; status: 'pending' | 'passed' | 'failed'; score: string; note: string }
export type SiteStatus = 'not_started' | 'applied' | 'in_review' | 'onboarding' | 'active' | 'rejected';
export type Region = 'nigerian' | 'global';
export type SiteGroup = 'board' | 'community' | 'network' | 'company' | 'nigerian';
export interface Site {
  id: string; track: Track; region: Region; group?: SiteGroup; name: string; url: string; status: SiteStatus; accountEmail: string;
  notes: string; links: LinkItem[]; hints: Hint[]; earnings: Earning[]; assessments: Assessment[];
  twitter: string; updates: SiteUpdate[]; updatedAt: string;
}
export interface SiteUpdate { id: string; date: string; text: string; url: string; by: string }
export interface Tweet { id: string; text: string; createdAt: string; url: string; likes?: number; reposts?: number }
export interface TweetsResponse { tweets: Tweet[]; at: string; error?: string; needsToken?: boolean; noHandle?: boolean }

export type JobStatus = 'saved' | 'applied' | 'hidden';
export interface Job {
  id: string; source: string; sources: string[]; channel?: string; telegram?: TelegramPost[]; platform: string; region: Region; title: string; company: string;
  pay: string; payMin: number | null; payMax: number | null; applyUrl: string; sourceUrl: string;
  detailUrl?: string; location?: string; category?: string; type?: string; tags: string[];
  overview: string; postedAt: string; firstSeenAt: string;
  match: { score: number; matched: string[]; blocked: string[] };
  status: JobStatus | null;
  applicationId: string | null;
}
export interface LastScrape { at: string; counts: Record<string, number>; errors: string[] }
export interface JobsResponse { jobs: Job[]; minScore: number; scraping: boolean; lastScrape: LastScrape | null }
export interface JobDetails { sections: { heading: string; paragraphs: string[]; bullets: string[] }[]; error?: string }
export interface Keyword { term: string; weight: number }
export interface FilterSettings { include: Keyword[]; exclude: Keyword[]; minScore: number }

export type Stage = 'applied' | 'assessment' | 'interview' | 'offer' | 'rejected' | 'withdrawn';
export const STAGES: Stage[] = ['applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn'];
export interface Application {
  id: string; track: Track; jobId: string | null; siteId: string | null; title: string; company: string;
  url: string; pay: string; stage: Stage; cvId: string | null; appliedAt: string; followUpAt: string | null;
  notes: string; history: { stage: Stage; at: string; by: string }[]; createdBy: string; updatedAt: string;
}

export type OwnerTaskKind = 'ai_interview' | 'assessment' | 'interview' | 'verification' | 'other';
export interface OwnerTask {
  id: string; track: Track; applicationId: string | null; siteId: string | null; kind: OwnerTaskKind;
  title: string; link: string; notes: string; dueAt: string; status: 'open' | 'done'; outcome: string;
  createdBy: string; createdAt: string; doneAt: string | null; followUps: { at: string; by: string; note: string }[];
}

export interface TelegramLink { label: string; about: string; url: string }
/** One Telegram channel's post about a job; jobs posted in several channels list each one, best first. */
export interface TelegramPost { channel: string; site?: string; postUrl: string; postedAt: string; text: string; links: TelegramLink[]; notes: string[] }

export interface User { id: string; name: string; username: string; role: 'owner' | 'assistant'; createdAt: string }
export interface Activity { id: string; at: string; userName: string; action: string; detail: string; track?: Track }
export interface TelegramChannel { id: string; name: string; track: Track; enabled: boolean }
export interface Settings {
  sources: {
    telegramChannels: TelegramChannel[]; companyBoards: CompanyBoard[];
    myremotejobs: boolean; remoteok: boolean; weworkremotely: boolean; remotive: boolean; jobicy: boolean; himalayas: boolean; expertwoka: boolean; hackernews: boolean; arbeitnow: boolean;
  };
  notify: { enabled: boolean; botToken: string; chatId: string; tracks: Track[] };
  ai: { hasKey: boolean; keySource: 'settings' | 'env' | null };
  x: { hasToken: boolean };
}
export type Ats = 'ashby' | 'greenhouse' | 'lever';
export interface CompanyBoard { id: string; name: string; ats: Ats; slug: string; track: Track; enabled: boolean }
export interface TrackOverview {
  matches: number; newMatches: number; sites: number; activeSites: number;
  latest: { id: string; title: string; company: string; pay: string; postedAt: string; applyUrl: string }[];
  applications: Record<Stage, number>;
}
export interface Overview { tracks: Record<Track, TrackOverview>; followUps: Application[]; activity: Activity[]; lastScrape: LastScrape | null }
export interface Draft { text: string; ai: boolean; error?: string; draft: SavedDraft }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Set by the auth provider so any 401 sends the user back to sign-in. */
export const authEvents = { onUnauthorized: () => {} };

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
  });
  if (res.status === 401 && !url.startsWith('/api/auth')) authEvents.onUnauthorized();
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? `${res.status} ${res.statusText}`);
  }
  return res.json();
}

const send = <T,>(method: string, url: string, body?: unknown) => req<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  status: () => req<{ needsSetup: boolean; setupCode?: boolean; user: User | null }>('/api/auth/status'),
  setup: (b: { name: string; username: string; password: string; setupCode?: string }) => send<{ user: User }>('POST', '/api/auth/setup', b),
  login: (b: { username: string; password: string }) => send<{ user: User }>('POST', '/api/auth/login', b),
  logout: () => send('POST', '/api/auth/logout'),
  changePassword: (current: string, next: string) => send('POST', '/api/auth/password', { current, next }),
  users: () => req<User[]>('/api/users'),
  addUser: (b: { name: string; username: string; password: string }) => send<User>('POST', '/api/users', b),
  removeUser: (id: string) => send('DELETE', `/api/users/${id}`),

  bank: (t: Track) => req<Bank>(`/api/${t}/bank`),
  saveBank: (t: Track, b: Partial<Bank>) => send('PUT', `/api/${t}/bank`, b),
  uploadCv: (t: Track, file: File, label: string, kind?: RoleKind) => {
    const fd = new FormData();
    fd.append('label', label);
    if (kind) fd.append('kind', kind);
    fd.append('file', file);
    return req<CvFile>(`/api/${t}/cvs`, { method: 'POST', body: fd });
  },
  cvText: (id: string) => req<{ text: string }>(`/api/cvs/${id}/text`),
  updateCv: (id: string, b: { label?: string; isDefault?: boolean; text?: string; kind?: RoleKind }) => send<CvFile>('PUT', `/api/cvs/${id}`, b),
  addCoverLetter: (t: Track, b: { name: string; kind: CoverLetter['kind']; file?: File; text?: string }) => {
    const fd = new FormData();
    fd.append('name', b.name);
    fd.append('kind', b.kind);
    if (b.text) fd.append('text', b.text);
    if (b.file) fd.append('file', b.file);
    return req<CoverLetter>(`/api/${t}/cover-letters`, { method: 'POST', body: fd });
  },
  updateCoverLetter: (id: string, b: Partial<Pick<CoverLetter, 'name' | 'kind' | 'text'>>) => send<CoverLetter>('PUT', `/api/cover-letters/${id}`, b),
  deleteCoverLetter: (id: string) => send('DELETE', `/api/cover-letters/${id}`),
  letterForJob: (t: Track, id: string, b: { jobId?: string; ai?: boolean; company?: string; jobTitle?: string }) =>
    send<Draft>('POST', `/api/${t}/cover-letters/${id}/for-job`, b),
  deleteCv: (id: string) => send('DELETE', `/api/cvs/${id}`),

  sites: (t: Track) => req<Site[]>(`/api/${t}/sites`),
  site: (id: string) => req<Site>(`/api/sites/${id}`),
  addSite: (t: Track, b: { name: string; url: string; region?: Region; group?: SiteGroup }) => send<Site>('POST', `/api/${t}/sites`, b),
  saveSite: (s: Site) => send<Site>('PUT', `/api/sites/${s.id}`, s),
  deleteSite: (id: string) => send('DELETE', `/api/sites/${id}`),

  jobs: (t: Track) => req<JobsResponse>(`/api/${t}/jobs`),
  refreshJobs: () => send('POST', '/api/jobs/refresh'),
  jobDetails: (id: string) => req<JobDetails>(`/api/jobs/${id}/details`),
  setJobState: (id: string, status: JobStatus | null) => send('PUT', `/api/jobs/${id}/state`, { status }),
  filter: (t: Track) => req<FilterSettings>(`/api/${t}/filter`),
  saveFilter: (t: Track, f: FilterSettings) => send<FilterSettings>('PUT', `/api/${t}/filter`, f),

  applications: (t: Track) => req<Application[]>(`/api/${t}/applications`),
  addApplication: (t: Track, b: Partial<Application> & { jobId?: string }) => send<Application>('POST', `/api/${t}/applications`, b),
  updateApplication: (id: string, b: Partial<Application>) => send<Application>('PUT', `/api/applications/${id}`, b),
  deleteApplication: (id: string) => send('DELETE', `/api/applications/${id}`),

  draft: (t: Track, b: { kind: DraftKind; jobId?: string; question?: string; cvId?: string }) => send<Draft>('POST', `/api/${t}/draft`, b),
  updateDraft: (id: string, b: { text?: string; question?: string }) => send<SavedDraft>('PUT', `/api/drafts/${id}`, b),
  deleteDraft: (id: string) => send('DELETE', `/api/drafts/${id}`),
  tweets: (siteId: string, force = false) => req<TweetsResponse>(`/api/sites/${siteId}/tweets${force ? '?force=1' : ''}`),
  restoreBackup: (file: File) => { const fd = new FormData(); fd.append('file', file); return req<{ ok: boolean; users: number }>('/api/admin/restore', { method: 'POST', body: fd }); },
  planner: (t: Track) => req<Planner>(`/api/${t}/planner`),
  savePlanner: (t: Track, p: { tasks: PlannerTask[]; goals: WeekGoal[] }) => send<Planner>('PUT', `/api/${t}/planner`, p),
  resetPlanner: (t: Track) => send<Planner>('POST', `/api/${t}/planner/reset`),
  saveXToken: (bearerToken: string) => send('PUT', '/api/settings/x', { bearerToken }),
  updateMe: (b: { name?: string; username?: string }) => send<{ user: User }>('PUT', '/api/auth/me', b),

  ownerTasks: () => req<OwnerTask[]>('/api/owner-tasks'),
  addOwnerTask: (t: Track, b: Partial<OwnerTask>) => send<OwnerTask>('POST', `/api/${t}/owner-tasks`, b),
  updateOwnerTask: (id: string, b: Partial<OwnerTask>) => send<OwnerTask>('PUT', `/api/owner-tasks/${id}`, b),
  followUpOwnerTask: (id: string, note: string) => send<{ task: OwnerTask; telegram: boolean }>('POST', `/api/owner-tasks/${id}/follow-up`, { note }),
  deleteOwnerTask: (id: string) => send('DELETE', `/api/owner-tasks/${id}`),

  overview: () => req<Overview>('/api/overview'),
  activity: () => req<Activity[]>('/api/activity'),
  settings: () => req<Settings>('/api/settings'),
  saveSources: (s: Partial<Settings['sources']>) => send('PUT', '/api/settings/sources', s),
  saveNotify: (n: Settings['notify']) => send('PUT', '/api/settings/notify', n),
  testNotify: () => send('POST', '/api/settings/notify/test'),
  saveAiKey: (apiKey: string) => send('PUT', '/api/settings/ai', { apiKey }),
};

const FRONT = /front[- ]?end|\breact\b|next\.js|\bui\b|web developer|design system|javascript engineer/i;
const BACK = /back[- ]?end|\bapi\b|golang|\bgo\b (engineer|developer)|node\.js|platform|infrastructure|\bsre\b|devops|data engineer|distributed/i;
/** Front end, back end or full stack, from a job title (then its tags). Same rule as the server. */
export function roleKindOf(job: { title: string; tags?: string[] }): RoleKind {
  const t = job.title;
  if (/full[- ]?stack/i.test(t)) return 'fullstack';
  const f = FRONT.test(t), b = BACK.test(t);
  if (f && !b) return 'frontend';
  if (b && !f) return 'backend';
  const tags = (job.tags ?? []).join(' ');
  if (FRONT.test(tags) && !BACK.test(tags)) return 'frontend';
  if (BACK.test(tags) && !FRONT.test(tags)) return 'backend';
  return 'fullstack';
}
export const ROLE_LABEL: Record<RoleKind | 'general', string> = { frontend: 'Front-end', backend: 'Back-end', fullstack: 'Full-stack', general: 'Any role' };
