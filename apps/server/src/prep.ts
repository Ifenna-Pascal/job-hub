import type { Express, Request, Response } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { log } from './auth.js';
import { db, save } from './db.js';
import { roleKindOf } from './roles.js';
import { uid } from './seed.js';
import { TRACKS, type Application, type ChecklistItem, type Debrief, type InterviewPrep, type PrepQuestion, type PrepRole, type Track } from './types.js';

/**
 * Interview prep. When an application first moves to Assessment or Interview it gets a prep page:
 * company notes and the scraped job description, likely questions for the role, project stories from
 * the Info Bank, your own questions for them, and a "ready" checklist (the planner's definition of done).
 * After each round you log a debrief; later prep pages for the same kind of role or company show it.
 */

export const PREP_STAGES = ['assessment', 'interview'] as const;
type PrepStage = (typeof PREP_STAGES)[number];
const isPrepStage = (s: string): s is PrepStage => (PREP_STAGES as readonly string[]).includes(s);

export const ROLE_LABEL: Record<PrepRole, string> = { ai_training: 'AI training', frontend: 'Front-end', backend: 'Back-end', fullstack: 'Full-stack' };

const GENERAL = [
  'Tell me about yourself.',
  'Why this company, and why this role?',
  'Tell me about a time you disagreed with a teammate. How did you resolve it?',
  'What is a mistake you made at work, and what did you change afterwards?',
  'What are your pay or rate expectations?',
  'When can you start, and what hours can you work?',
];

const BY_ROLE: Record<PrepRole, string[]> = {
  ai_training: [
    'How do you decide whether a model’s code answer is correct?',
    'Walk me through writing a rubric for a coding prompt.',
    'What subtle bugs would you expect a model to make in TypeScript or Go?',
    'How do you stay consistent when grading many responses against the same guidelines?',
    'How do you write a clear rationale when ranking two model responses?',
    'What do you do when the guidelines don’t cover the case in front of you?',
  ],
  frontend: [
    'How does React decide when to re-render, and how do you avoid wasted renders?',
    'A page is slow. What do you measure first, and what do you change?',
    'How do you build accessibility into a component library?',
    'When do you render on the server, and when on the client?',
    'How do you manage state across a large app?',
    'Describe a design system or shared component you built.',
  ],
  backend: [
    'Design an API for a feature you know: how do you model, version and paginate it?',
    'How do you make a payment or webhook handler idempotent?',
    'How do you find and fix a slow database query?',
    'How do you handle retries and failures between services?',
    'How do you approach concurrency in Go?',
    'How do you test and monitor a service in production?',
  ],
  fullstack: [
    'Walk me through a feature you owned from the database to the UI.',
    'How do you decide what logic lives on the client and what on the server?',
    'How would you design sign-in and sessions for a web app?',
    'A page is slow. What do you measure first, and what do you change?',
    'How do you make a payment or webhook handler idempotent?',
    'How do you test a feature end to end?',
  ],
};

const READY: Record<PrepStage, string[]> = {
  assessment: [
    'Instructions, time limit and grading read',
    'Tools and environment set up',
    'One practice task done in the same format',
    'Time blocked to finish without rushing',
    'Work checked before submitting',
    'Submitted before the deadline',
    'Debrief logged after the assessment',
  ],
  interview: [
    'Job description re-read and key skills noted',
    'Company notes reviewed (product, team, recent news)',
    '3 project stories picked and practised out loud',
    'Answers to the likely questions practised',
    'At least 3 questions for them written',
    'CV version sent re-read',
    'Time, timezone and link confirmed',
    'Camera, mic and a quiet space checked',
    'Debrief logged after the interview',
  ],
};

const MY_QUESTIONS: Record<Track, string[]> = {
  ai: ['How is work assigned and reviewed?', 'How are hours tracked and paid?', 'What does onboarding look like, and how soon do projects start?'],
  frontend: ['What does success look like in the first 90 days?', 'What does a normal week on the team look like?', 'What are the next steps, and the timeline?'],
};

const STORY = /project|built|ship|proud|challeng|example|a time|achiev|led |impact|story|difficult|hardest/i;
const now = () => new Date().toISOString();
const item = (text: string): ChecklistItem => ({ id: uid(), text, done: false });
const q = (text: string, source: PrepQuestion['source']): PrepQuestion => ({ id: uid(), text, notes: '', source, done: false });
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function roleOf(a: Pick<Application, 'track' | 'title' | 'jobId'>): PrepRole {
  if (a.track === 'ai') return 'ai_training';
  const job = a.jobId ? db.jobs[a.jobId] : undefined;
  return roleKindOf({ title: job?.title ?? a.title, tags: job?.tags ?? [] });
}

/** Questions earlier interviews for the same kind of role actually asked (from their debriefs). */
function pastQuestions(role: PrepRole, except: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of db.preps) {
    if (p.id === except || p.role !== role) continue;
    for (const d of p.debriefs) for (const line of d.asked.split('\n')) {
      const t = line.replace(/^[-*•\d.)\s]+/, '').trim();
      if (t.length > 6 && !seen.has(norm(t))) { seen.add(norm(t)); out.push(t); }
    }
  }
  return out.slice(0, 6);
}

/** Make sure a stage's checklist items are on the page (moving Assessment → Interview adds the interview ones). */
function addStageItems(p: InterviewPrep, stage: PrepStage) {
  const have = new Set(p.checklist.map((c) => norm(c.text)));
  for (const text of READY[stage]) if (!have.has(norm(text))) p.checklist.push(item(text));
}

export function createPrep(a: Application, stage: PrepStage): InterviewPrep {
  const role = roleOf(a);
  const id = uid();
  const past = pastQuestions(role, id);
  const known = new Set(past.map(norm));
  const answers = db.banks[a.track].answers;
  const prep: InterviewPrep = {
    id,
    applicationId: a.id,
    track: a.track,
    role,
    companyNotes: '',
    questions: [
      ...past.map((t) => q(t, 'past')),
      ...[...BY_ROLE[role], ...GENERAL].filter((t) => !known.has(norm(t))).map((t) => q(t, 'bank')),
    ],
    storyIds: answers.filter((x) => STORY.test(x.question)).slice(0, 4).map((x) => x.id),
    myQuestions: MY_QUESTIONS[a.track].map(item),
    checklist: [],
    debriefs: [],
    createdAt: now(),
    updatedAt: now(),
  };
  addStageItems(prep, stage);
  db.preps.push(prep);
  return prep;
}

/** Called whenever an application's stage changes: makes its prep page, or tops up its checklist. */
export function onStage(a: Application): { prep: InterviewPrep; created: boolean } | null {
  if (!isPrepStage(a.stage)) return null;
  const existing = db.preps.find((p) => p.applicationId === a.id);
  if (existing) { addStageItems(existing, a.stage); existing.updatedAt = now(); return { prep: existing, created: false }; }
  return { prep: createPrep(a, a.stage), created: true };
}

export function dropPrep(applicationId: string) {
  db.preps = db.preps.filter((p) => p.applicationId !== applicationId);
}

/** Debriefs from other prep pages for the same kind of role or the same company, newest first. */
function lessonsFor(p: InterviewPrep, a: Application) {
  const company = norm(a.company);
  return db.preps
    .filter((o) => o.id !== p.id && o.debriefs.length)
    .flatMap((o) => {
      const oa = db.applications.find((x) => x.id === o.applicationId);
      if (!oa) return [];
      const sameCompany = !!company && norm(oa.company) === company;
      if (!sameCompany && o.role !== p.role) return [];
      return o.debriefs.map((d) => ({ applicationId: oa.id, title: oa.title, company: oa.company, sameCompany, debrief: d }));
    })
    .sort((x, y) => y.debrief.date.localeCompare(x.debrief.date))
    .slice(0, 8);
}

const progress = (p: InterviewPrep) => ({ done: p.checklist.filter((c) => c.done).length, total: p.checklist.length });

/* ---------- cleaning what the browser sends ---------- */

const str = (v: unknown, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const cleanItems = (v: unknown): ChecklistItem[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x.text === 'string').slice(0, 60).map((x) => ({ id: str(x.id, 40) || uid(), text: str(x.text, 300), done: !!x.done })) : [];
const SOURCES: PrepQuestion['source'][] = ['bank', 'ai', 'you', 'past'];
const cleanQuestions = (v: unknown): PrepQuestion[] =>
  Array.isArray(v)
    ? v.filter((x) => x && typeof x.text === 'string').slice(0, 80).map((x) => ({
        id: str(x.id, 40) || uid(), text: str(x.text, 500), notes: str(x.notes), done: !!x.done, source: SOURCES.includes(x.source) ? x.source : 'you',
      }))
    : [];
const OUTCOMES: Debrief['outcome'][] = ['waiting', 'next_round', 'offer', 'rejected'];
function cleanDebrief(x: Record<string, unknown>, by: string, prev?: Debrief): Debrief {
  const date = str(x.date, 10);
  return {
    id: prev?.id ?? uid(),
    stage: x.stage === 'assessment' ? 'assessment' : 'interview',
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : now().slice(0, 10),
    rating: Math.min(5, Math.max(1, Math.round(Number(x.rating) || 3))),
    outcome: OUTCOMES.includes(x.outcome as Debrief['outcome']) ? (x.outcome as Debrief['outcome']) : 'waiting',
    asked: str(x.asked),
    wentWell: str(x.wentWell),
    toImprove: str(x.toImprove),
    by: prev?.by ?? by,
    at: prev?.at ?? now(),
  };
}

/* ---------- AI: more likely questions from the job description ---------- */

async function suggest(p: InterviewPrep, a: Application): Promise<string[]> {
  const job = a.jobId ? db.jobs[a.jobId] : undefined;
  const details = a.jobId ? db.jobDetails[a.jobId] : undefined;
  const jd = (details?.sections ?? []).map((s) => [s.heading, ...s.paragraphs, ...s.bullets].join('\n')).join('\n\n') || job?.overview || '';
  const have = p.questions.map((x) => `- ${x.text}`).join('\n');
  const client = new Anthropic(db.ai.apiKey ? { apiKey: db.ai.apiKey } : {});
  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: 'You help a candidate prepare for a job interview. Reply with interview questions only, one per line, no numbering and no preamble.',
    messages: [{
      role: 'user',
      content: `<role>${a.title} at ${a.company || 'the company'} (${ROLE_LABEL[p.role]})</role>\n<job_description>\n${jd.slice(0, 12000) || 'Not available.'}\n</job_description>\n<already_listed>\n${have}\n</already_listed>\n\nList 6 more questions this interviewer is likely to ask, specific to this job description and not already listed.`,
    }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The model declined this request');
  return response.content.flatMap((b) => (b.type === 'text' ? b.text.split('\n') : []))
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((l) => l.length > 8)
    .slice(0, 6);
}

function aiError(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) return 'Your Anthropic API key was rejected — check it in Settings.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited by the Claude API — try again in a minute.';
  const msg = (e as Error)?.message ?? String(e);
  if (/api ?key|auth|credential/i.test(msg)) return 'Add an Anthropic API key in Settings to suggest questions from the job description.';
  return msg;
}

/* ---------- routes ---------- */

export function prepRoutes(app: Express) {
  const appOf = (p: InterviewPrep) => db.applications.find((a) => a.id === p.applicationId);
  const bundle = (p: InterviewPrep, a: Application) => {
    const job = a.jobId ? db.jobs[a.jobId] : undefined;
    const site = a.siteId ? db.sites.find((s) => s.id === a.siteId) : undefined;
    return {
      prep: p,
      roleLabel: ROLE_LABEL[p.role],
      application: a,
      job: job ? { id: job.id, title: job.title, company: job.company, overview: job.overview, applyUrl: job.applyUrl, location: job.location ?? '', pay: job.pay, tags: job.tags } : null,
      site: site ? { id: site.id, name: site.name, url: site.url, notes: site.notes } : null,
      answers: db.banks[a.track].answers,
      lessons: lessonsFor(p, a),
    };
  };
  const findPrep = (req: Request, res: Response) => {
    const p = db.preps.find((x) => x.id === req.params.id);
    const a = p && appOf(p);
    if (!p || !a) { res.status(404).json({ error: 'Prep page not found' }); return null; }
    return { p, a };
  };

  /** Every prep page on a track (made now for applications already at Assessment or Interview). */
  app.get('/api/:track/preps', (req, res) => {
    const t = req.params.track as Track;
    if (!TRACKS.includes(t)) return res.status(400).json({ error: 'Unknown track' });
    let made = false;
    for (const a of db.applications) if (a.track === t && isPrepStage(a.stage) && !db.preps.some((p) => p.applicationId === a.id)) { createPrep(a, a.stage); made = true; }
    if (made) save();
    const list = db.preps
      .filter((p) => p.track === t)
      .flatMap((p) => {
        const a = appOf(p);
        if (!a) return [];
        const next = p.debriefs.length ? [...p.debriefs].sort((x, y) => y.date.localeCompare(x.date))[0] : null;
        return [{ id: p.id, role: p.role, roleLabel: ROLE_LABEL[p.role], progress: progress(p), debriefs: p.debriefs.length, lastDebrief: next, updatedAt: p.updatedAt, application: a }];
      })
      .sort((x, y) => y.application.updatedAt.localeCompare(x.application.updatedAt));
    res.json(list);
  });

  /** An application's prep page. Made on the spot if the application is at Assessment or Interview. */
  app.get('/api/applications/:id/prep', (req, res) => {
    const a = db.applications.find((x) => x.id === req.params.id);
    if (!a) return res.status(404).json({ error: 'Application not found' });
    let p = db.preps.find((x) => x.applicationId === a.id);
    if (!p && isPrepStage(a.stage)) { p = createPrep(a, a.stage); save(); }
    if (!p) return res.status(404).json({ error: 'No prep page yet: it starts when the application moves to Assessment or Interview.' });
    res.json(bundle(p, a));
  });

  /** Start a prep page early, at any stage (e.g. a screening call booked while still "Applied"). */
  app.post('/api/applications/:id/prep', (req, res) => {
    const a = db.applications.find((x) => x.id === req.params.id);
    if (!a) return res.status(404).json({ error: 'Application not found' });
    const p = db.preps.find((x) => x.applicationId === a.id) ?? createPrep(a, a.stage === 'assessment' ? 'assessment' : 'interview');
    save();
    log(req, 'Started interview prep', `${a.title}${a.company ? ` — ${a.company}` : ''}`, a.track);
    res.json(bundle(p, a));
  });

  app.put('/api/preps/:id', (req, res) => {
    const found = findPrep(req, res); if (!found) return;
    const { p, a } = found;
    const b = req.body ?? {};
    if (typeof b.companyNotes === 'string') p.companyNotes = str(b.companyNotes, 20000);
    if (Array.isArray(b.questions)) p.questions = cleanQuestions(b.questions);
    if (Array.isArray(b.storyIds)) p.storyIds = b.storyIds.filter((x: unknown) => typeof x === 'string').slice(0, 30);
    if (Array.isArray(b.myQuestions)) p.myQuestions = cleanItems(b.myQuestions);
    if (Array.isArray(b.checklist)) p.checklist = cleanItems(b.checklist);
    if (Array.isArray(b.debriefs)) {
      const prev = new Map(p.debriefs.map((d) => [d.id, d]));
      p.debriefs = b.debriefs.filter((x: unknown) => x && typeof x === 'object').map((x: Record<string, unknown>) => cleanDebrief(x, req.user!.name, prev.get(String(x.id))));
    }
    p.updatedAt = now();
    save();
    res.json(bundle(p, a));
  });

  /** Log how a round went. */
  app.post('/api/preps/:id/debriefs', (req, res) => {
    const found = findPrep(req, res); if (!found) return;
    const { p, a } = found;
    const d = cleanDebrief(req.body ?? {}, req.user!.name);
    p.debriefs.push(d);
    // Logging the debrief is the last item of the ready checklist.
    for (const c of p.checklist) if (/^debrief logged/i.test(c.text) && (d.stage === 'interview' ? /interview/i : /assessment/i).test(c.text)) c.done = true;
    p.updatedAt = now();
    save();
    log(req, 'Logged interview debrief', `${a.title}${a.company ? ` — ${a.company}` : ''}`, a.track);
    res.json(bundle(p, a));
  });

  /** More likely questions, written by Claude from the job description. */
  app.post('/api/preps/:id/suggest', async (req, res) => {
    const found = findPrep(req, res); if (!found) return;
    const { p, a } = found;
    try {
      const have = new Set(p.questions.map((x) => norm(x.text)));
      const fresh = (await suggest(p, a)).filter((t) => !have.has(norm(t)));
      p.questions.unshift(...fresh.map((t) => q(t, 'ai')));
      p.updatedAt = now();
      save();
      log(req, 'Suggested interview questions with AI', a.title, a.track);
      res.json({ ...bundle(p, a), added: fresh.length });
    } catch (e) {
      res.status(400).json({ error: aiError(e) });
    }
  });
}
