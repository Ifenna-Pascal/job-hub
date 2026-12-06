import { db } from './db.js';
import type { CoverLetter, CvFile, Job, RoleKind, Track } from './types.js';

const FRONT = /front[- ]?end|\breact\b|next\.js|\bui\b|web developer|design system|javascript engineer/i;
const BACK = /back[- ]?end|\bapi\b|golang|\bgo\b (engineer|developer)|node\.js|platform|infrastructure|\bsre\b|devops|data engineer|distributed/i;

/** Front end, back end or full stack, from the job title (then its tags). */
export function roleKindOf(job: Pick<Job, 'title' | 'tags'>): RoleKind {
  const t = job.title;
  if (/full[- ]?stack/i.test(t)) return 'fullstack';
  const f = FRONT.test(t), b = BACK.test(t);
  if (f && !b) return 'frontend';
  if (b && !f) return 'backend';
  const tags = job.tags.join(' ');
  if (FRONT.test(tags) && !BACK.test(tags)) return 'frontend';
  if (BACK.test(tags) && !FRONT.test(tags)) return 'backend';
  return 'fullstack';
}

/** The CV to use for a job: on Software Jobs, the one for its role kind; otherwise the default. */
export function cvForJob(track: Track, job?: Pick<Job, 'title' | 'tags'>): CvFile | undefined {
  const cvs = db.cvs.filter((c) => c.track === track);
  if (job && track === 'frontend') {
    const kind = roleKindOf(job);
    const match = cvs.find((c) => c.kind === kind) ?? (kind !== 'fullstack' ? cvs.find((c) => c.kind === 'fullstack') : undefined);
    if (match) return match;
  }
  return cvs.find((c) => c.isDefault) ?? cvs[0];
}

/** The cover letter to start from for a job: same role kind, else a general one, else the first. */
export function letterForJob(track: Track, job?: Pick<Job, 'title' | 'tags'>): CoverLetter | undefined {
  const letters = db.banks[track].coverLetters;
  if (!job) return letters[0];
  const kind = roleKindOf(job);
  return letters.find((l) => l.kind === kind) ?? letters.find((l) => l.kind === 'general') ?? letters[0];
}

/** Fill {company}, {role}… and the usual [Company Name] / [Job Title] blanks in a cover letter. */
export function fillLetter(text: string, v: { company: string; role: string; name: string }) {
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const company = v.company || 'your team';
  return text
    .replace(/\{\s*company\s*\}|\[\s*(company|company name|organi[sz]ation)\s*\]/gi, company)
    .replace(/\{\s*(role|position|job ?title)\s*\}|\[\s*(role|position|job title|job)\s*\]/gi, v.role)
    .replace(/\{\s*name\s*\}|\[\s*(your name|name)\s*\]/gi, v.name)
    .replace(/\{\s*date\s*\}|\[\s*date\s*\]/gi, date)
    .replace(/\[\s*hiring manager('s name)?\s*\]/gi, 'Hiring Manager');
}
