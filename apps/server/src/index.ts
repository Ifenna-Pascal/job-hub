import express, { type Request, type Response } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, dropFile, replaceDb, save, storeFile, UPLOAD_DIR } from './db.js';
import { authRoutes, log, requireAuth, requireOwner } from './auth.js';
import { scoreJob } from './match.js';
import { DETAILS_VERSION, isMatch, isScraping, markAllNotified, scrape } from './scout.js';
import { fetchMyRemoteJobsDetails } from './scrapers/myremotejobs.js';
import { fetchGenericDetails } from './scrapers/generic.js';
import { channelSlug } from './scrapers/telegram.js';
import { sendTelegram } from './notify.js';
import { cvText, draft, fileText, type DraftKind } from './ai.js';
import { cvForJob, fillLetter, letterForJob } from './roles.js';
import { makeSite, uid } from './seed.js';
import { cleanHandle, latestTweets } from './x.js';
import { carryOver, defaultChecklist } from './checklist.js';
import { lagosToday, starterPlan } from './planner.js';
import { clientGuard, clientRoutes } from './clients.js';
import { ownerTaskRoutes, startOwnerReminders } from './ownerTasks.js';
import { cleanImages, imageRoutes } from './images.js';
import { dropPrep, onStage, prepRoutes } from './prep.js';
import { ROLE_KINDS, STAGES, TRACKS, type Application, type CoverLetter, type CvFile, type Draft, type RoleKind, type Job, type JobStatus, type PlannerTask, type WeekGoal, type Site, type Stage, type Track } from './types.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

authRoutes(app);
app.use('/api', requireAuth);
app.use('/api', clientGuard);
clientRoutes(app);
imageRoutes(app);
prepRoutes(app);

const now = () => new Date().toISOString();
function track(req: Request, res: Response): Track | null {
  const t = (req.params.track ?? req.query.track ?? req.body?.track) as Track;
  if (!TRACKS.includes(t)) { res.status(400).json({ error: 'Unknown track' }); return null; }
  return t;
}
const LABEL: Record<Track, string> = { ai: 'AI', frontend: 'Software' };

/* ---------------- Info bank ---------------- */

app.get('/api/:track/bank', (req, res) => {
  const t = track(req, res); if (!t) return;
  res.json({ ...db.banks[t], cvs: db.cvs.filter((c) => c.track === t).map(({ text, ...c }) => ({ ...c, textLength: text?.length ?? 0 })) });
});

app.put('/api/:track/bank', (req, res) => {
  const t = track(req, res); if (!t) return;
  const { profile, customFields, answers } = req.body ?? {};
  const bank = db.banks[t];
  if (profile) bank.profile = { ...bank.profile, ...profile };
  if (Array.isArray(customFields)) bank.customFields = customFields;
  if (Array.isArray(answers)) bank.answers = answers;
  save();
  res.json({ ok: true });
});

/* ---------------- CV versions ---------------- */

const DOC_TYPES = /\.(pdf|docx?|txt|md)$/i;
const upload = (prefix: string) => multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${prefix}-${Date.now()}${path.extname(file.originalname).toLowerCase() || '.pdf'}`),
  }),
  fileFilter: (_req, file, cb) => cb(null, DOC_TYPES.test(file.originalname)),
  limits: { fileSize: 10 * 1024 * 1024 },
});
const roleKind = (v: unknown): RoleKind | undefined => (ROLE_KINDS.includes(v as RoleKind) ? (v as RoleKind) : undefined);
const withoutText = ({ text, ...c }: CvFile) => ({ ...c, textLength: text?.length ?? 0 });

/** Remove a stored file unless another record still uses it. */
function dropStored(name: string) {
  if (!name || db.cvs.some((c) => c.storedName === name)) return;
  fs.rm(path.join(UPLOAD_DIR, name), () => {});
  dropFile(name).catch(() => {});
}

/** Upload a CV. With a role kind (Software Jobs), it fills that slot, replacing the CV already in it. */
app.post('/api/:track/cvs', upload('cv').single('file'), async (req, res) => {
  const t = track(req, res); if (!t) return;
  if (!req.file) return res.status(400).json({ error: 'Choose a PDF, Word (.docx) or text file' });
  const kind = roleKind(req.body?.kind);
  const replaced = kind ? db.cvs.find((c) => c.track === t && c.kind === kind) : undefined;
  const first = !db.cvs.some((c) => c.track === t && c !== replaced);
  const cv: CvFile = {
    id: replaced?.id ?? uid(), track: t, label: String(req.body?.label || req.file.originalname.replace(/\.[^.]+$/, '')),
    fileName: req.file.originalname, storedName: req.file.filename, uploadedAt: now(), isDefault: replaced?.isDefault ?? first, ...(kind ? { kind } : {}),
  };
  try { await storeFile(cv.storedName); } catch (e) { return res.status(500).json({ error: `Could not store the file: ${(e as Error).message}` }); }
  if (replaced) { db.cvs = db.cvs.filter((c) => c !== replaced); dropStored(replaced.storedName); }
  db.cvs.push(cv);
  await cvText(cv); // read the text now so it can be checked straight away
  save();
  log(req, replaced ? 'Replaced CV' : 'Uploaded CV', cv.label, t);
  res.json(withoutText(cv));
});

app.get('/api/cvs/:id/text', async (req, res) => {
  const cv = db.cvs.find((c) => c.id === req.params.id);
  if (!cv) return res.status(404).end();
  res.json({ text: await cvText(cv) });
});

app.put('/api/cvs/:id', (req, res) => {
  const cv = db.cvs.find((c) => c.id === req.params.id);
  if (!cv) return res.status(404).end();
  if (typeof req.body?.label === 'string') cv.label = req.body.label;
  if (typeof req.body?.text === 'string') cv.text = req.body.text;
  const kind = roleKind(req.body?.kind);
  if (kind) {
    if (db.cvs.some((c) => c !== cv && c.track === cv.track && c.kind === kind)) return res.status(409).json({ error: 'That slot already has a CV' });
    cv.kind = kind;
  }
  if (req.body?.isDefault) for (const c of db.cvs) if (c.track === cv.track) c.isDefault = c.id === cv.id;
  save();
  res.json(withoutText(cv));
});

app.delete('/api/cvs/:id', (req, res) => {
  const cv = db.cvs.find((c) => c.id === req.params.id);
  if (!cv) return res.status(404).end();
  db.cvs = db.cvs.filter((c) => c.id !== cv.id);
  if (cv.isDefault) { const next = db.cvs.find((c) => c.track === cv.track); if (next) next.isDefault = true; }
  dropStored(cv.storedName);
  save();
  log(req, 'Deleted CV', cv.label, cv.track);
  res.json({ ok: true });
});

/* ---------------- Cover letters ---------------- */

/** Add a cover letter: upload a file (its text is read out) or paste the text. */
app.post('/api/:track/cover-letters', upload('letter').single('file'), async (req, res) => {
  const t = track(req, res); if (!t) return;
  let text = String(req.body?.text ?? '');
  if (req.file) {
    const file = path.join(UPLOAD_DIR, req.file.filename);
    text = await fileText(file);
    fs.rm(file, () => {}); // only the text is kept
    if (!text) return res.status(400).json({ error: 'Could not read any text from that file. Try a .docx, a text PDF or paste the letter.' });
  }
  const kind = roleKind(req.body?.kind) ?? 'general';
  const letter: CoverLetter = {
    id: uid(), name: String(req.body?.name || req.file?.originalname.replace(/\.[^.]+$/, '') || 'Cover letter'), kind,
    text, fileName: req.file?.originalname ?? '', createdAt: now(), updatedAt: now(),
  };
  db.banks[t].coverLetters.push(letter);
  save();
  log(req, 'Added cover letter', letter.name, t);
  res.json(letter);
});

const findLetter = (id: string) => {
  for (const t of TRACKS) { const l = db.banks[t].coverLetters.find((x) => x.id === id); if (l) return { t, l }; }
  return null;
};

app.put('/api/cover-letters/:id', (req, res) => {
  const found = findLetter(req.params.id);
  if (!found) return res.status(404).end();
  const { l } = found;
  if (typeof req.body?.name === 'string') l.name = req.body.name;
  if (typeof req.body?.text === 'string') l.text = req.body.text;
  if (req.body?.kind) l.kind = roleKind(req.body.kind) ?? 'general';
  l.updatedAt = now();
  save();
  res.json(l);
});

app.delete('/api/cover-letters/:id', (req, res) => {
  const found = findLetter(req.params.id);
  if (!found) return res.status(404).end();
  db.banks[found.t].coverLetters = db.banks[found.t].coverLetters.filter((x) => x !== found.l);
  save();
  log(req, 'Deleted cover letter', found.l.name, found.t);
  res.json({ ok: true });
});

/**
 * A job's own copy of a cover letter: the letter with {company}/{role} filled in, or (ai=true) adapted
 * to the job by Claude. Saved as a draft for that job, so it can be edited any time.
 */
app.post('/api/:track/cover-letters/:id/for-job', async (req, res) => {
  const t = track(req, res); if (!t) return;
  const job = req.body?.jobId ? db.jobs[req.body.jobId] : undefined;
  const letter = db.banks[t].coverLetters.find((x) => x.id === req.params.id) ?? letterForJob(t, job);
  if (!letter) return res.status(404).json({ error: 'Add a cover letter in Info Bank first' });
  const filled = fillLetter(letter.text, { company: job?.company ?? String(req.body?.company ?? ''), role: job?.title ?? String(req.body?.jobTitle ?? 'this role'), name: db.banks[t].profile.fullName });
  let result: { text: string; ai: boolean; error?: string } = { text: filled, ai: false };
  if (req.body?.ai && job) {
    await ensureDetails(job);
    result = await draft({ track: t, kind: 'cover_letter', job, letter: filled });
    if (result.ai) log(req, 'Tailored cover letter with AI', `${job.title} — ${job.company}`, t);
  }
  const saved: Draft = {
    id: uid(), kind: 'cover_letter', question: '', jobId: job?.id ?? null, templateId: letter.id,
    jobTitle: job?.title ?? String(req.body?.jobTitle ?? ''), company: job?.company ?? String(req.body?.company ?? ''),
    text: result.text, ai: result.ai, createdAt: now(), updatedAt: now(), createdBy: req.user!.name,
  };
  db.banks[t].drafts.unshift(saved);
  save();
  res.json({ ...result, draft: saved });
});

async function ensureDetails(job: Job) {
  if (db.jobDetails[job.id]?.sections.length) return;
  try { db.jobDetails[job.id] = { ...(job.detailUrl ? await fetchMyRemoteJobsDetails(job.detailUrl) : await fetchGenericDetails(job.applyUrl)), v: DETAILS_VERSION }; } catch { /* use the overview */ }
}

app.get('/api/cvs/:id/file', (req, res) => {
  const cv = db.cvs.find((c) => c.id === req.params.id);
  const file = cv && path.join(UPLOAD_DIR, cv.storedName);
  if (!cv || !file || !fs.existsSync(file)) return res.status(404).end();
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${cv.fileName.replace(/"/g, '')}"`);
  res.sendFile(file);
});

/* ---------------- Job sites ---------------- */

app.get('/api/:track/sites', (req, res) => {
  const t = track(req, res); if (!t) return;
  res.json(db.sites.filter((s) => s.track === t));
});

app.get('/api/sites/:id', (req, res) => {
  const site = db.sites.find((s) => s.id === req.params.id);
  site ? res.json(site) : res.status(404).end();
});

app.post('/api/:track/sites', (req, res) => {
  const t = track(req, res); if (!t) return;
  const groups = ['board', 'community', 'network', 'company', 'nigerian'];
  const group = groups.includes(req.body?.group) ? req.body.group : undefined;
  const region = group ? (group === 'nigerian' ? 'nigerian' : 'global') : req.body?.region === 'global' ? 'global' : 'nigerian';
  const site = { ...makeSite(t, region, String(req.body?.name || 'New site'), String(req.body?.url || '')), ...(group ? { group } : {}) };
  db.sites.push(site);
  save();
  log(req, 'Added site', site.name, t);
  res.json(site);
});

app.put('/api/sites/:id', (req, res) => {
  const i = db.sites.findIndex((s) => s.id === req.params.id);
  if (i < 0) return res.status(404).end();
  const before = db.sites[i];
  const next: Site = { ...before, ...req.body, id: before.id, track: before.track, updatedAt: now() };
  next.twitter = cleanHandle(String(next.twitter ?? ''));
  db.sites[i] = next;
  save();
  if (before.status !== next.status) log(req, 'Site status', `${next.name}: ${before.status.replace('_', ' ')} → ${next.status.replace('_', ' ')}`, next.track);
  if (next.earnings.length > before.earnings.length) {
    const e = next.earnings[next.earnings.length - 1];
    log(req, 'Logged earnings', `${next.name}: ${e.currency} ${e.amount}`, next.track);
  }
  if ((next.updates?.length ?? 0) > (before.updates?.length ?? 0)) log(req, 'Pinned an update', `${next.name}: ${next.updates[0].text.slice(0, 80)}`, next.track);
  if (next.assessments.length > before.assessments.length) log(req, 'Logged assessment', `${next.name}: ${next.assessments.at(-1)!.name}`, next.track);
  res.json(next);
});

app.get('/api/sites/:id/tweets', async (req, res) => {
  const site = db.sites.find((s) => s.id === req.params.id);
  if (!site) return res.status(404).end();
  if (!site.twitter) return res.json({ tweets: [], at: now(), noHandle: true });
  res.json(await latestTweets(site.twitter, req.query.force === '1'));
});

app.delete('/api/sites/:id', requireOwner, (req, res) => {
  const site = db.sites.find((s) => s.id === req.params.id);
  db.sites = db.sites.filter((s) => s.id !== req.params.id);
  save();
  if (site) log(req, 'Deleted site', site.name, site.track);
  res.json({ ok: true });
});

/* ---------------- Job scout ---------------- */

app.get('/api/:track/jobs', (req, res) => {
  const t = track(req, res); if (!t) return;
  const applied = new Map(db.applications.filter((a) => a.jobId && a.track === t).map((a) => [a.jobId!, a.id]));
  const names = new Map<string, string>();
  const ng = nigerianKeys(t);
  const jobs = Object.values(db.jobs)
    .filter((j) => j.tracks?.includes(t))
    .map((j) => ({ ...j, platform: platformOf(j, names), region: isNigerian(j, ng) ? 'nigerian' : 'global', match: scoreJob(j, db.filters[t]), status: db.jobState[j.id]?.status ?? null, applicationId: applied.get(j.id) ?? null }));
  res.json({ jobs, minScore: db.filters[t].minScore, lastScrape: db.lastScrape, scraping: isScraping() });
});

const platformKey = (s: string) =>
  s.toLowerCase().replace(/\(.*?\)|\b(inc|llc|ltd|technologies|labs|ai|\.ai|\.com)\b|[^a-z0-9]/g, '');
/** Main name of a web address: "jobs.micro1.ai" → "micro1". */
const hostKey = (u: string) => { try { const p = new URL(u).hostname.split('.'); return p.length > 1 ? p[p.length - 2] : ''; } catch { return ''; } };

/** Names a Nigerian-group site goes by: its name, its "formerly X" name, and its website's name. */
function nigerianKeys(t: Track) {
  const keys = new Set<string>();
  for (const s of db.sites.filter((x) => x.track === t && x.region === 'nigerian')) {
    keys.add(platformKey(s.name));
    for (const h of s.hints) { const m = /formerly\s+([\w .-]+)/i.exec(h.text); if (m) keys.add(platformKey(m[1])); }
    const hk = hostKey(s.url);
    if (hk && !['google', 'linkedin', 'github'].includes(hk)) keys.add(hk);
  }
  keys.delete('');
  return keys;
}
/**
 * Can someone in Nigeria take this job? Yes when no location is given, or it says Nigeria / Africa /
 * EMEA / worldwide / anywhere / plain "Remote". A specific place ("USA only", "San Francisco", "UK") means no.
 */
export function openToNigeria(location?: string) {
  const loc = (location ?? '').trim();
  if (!loc) return true;
  if (/nigeria|africa|emea|world ?wide|anywhere|global|international|all countries/i.test(loc)) return true;
  return !loc.replace(/\b(remote|fully|100%|work from home|wfh|flexible)\b|[^a-z]/gi, '');
}

/**
 * A job is "Nigerian" when it's on one of the platforms in your Nigerian group (by name or apply link)
 * and open to people in Nigeria — a Turing role that's "USA only" goes under Non-Nigerian.
 */
const isNigerian = (j: Job, keys: Set<string>) =>
  (keys.has(platformKey(j.platform || j.company || '')) || keys.has(hostKey(j.applyUrl)) || keys.has(platformKey(j.company || '')))
  && openToNigeria(j.location);

/** Group spelling variants of one hiring platform ("micro1", "Micro1", "micro1 AI") under one name. */
function platformOf(j: Job, names: Map<string, string>) {
  const raw = (j.platform || j.company || '').trim();
  if (!raw) return 'Other';
  const key = raw.toLowerCase().replace(/\(.*?\)|\b(inc|llc|ltd|technologies|labs|ai|\.ai|\.com)\b|[^a-z0-9]/g, '') || raw.toLowerCase();
  if (!names.has(key)) names.set(key, raw);
  return names.get(key)!;
}

app.post('/api/jobs/refresh', async (req, res) => {
  try { log(req, 'Refreshed jobs', ''); await scrape(); res.json({ ok: true, lastScrape: db.lastScrape }); }
  catch (e) { res.status(500).json({ error: (e as Error).message }); }
});

app.get('/api/jobs/:id/details', async (req, res) => {
  const job = db.jobs[req.params.id];
  if (!job) return res.status(404).end();
  const cached = db.jobDetails[job.id];
  if (cached && cached.sections.length && cached.v === DETAILS_VERSION) return res.json(cached);
  try {
    const details = job.detailUrl ? await fetchMyRemoteJobsDetails(job.detailUrl) : await fetchGenericDetails(job.applyUrl);
    db.jobDetails[job.id] = { ...details, v: DETAILS_VERSION };
    save();
    res.json(details);
  } catch (e) {
    res.json({ sections: [], fetchedAt: now(), error: (e as Error).message });
  }
});

app.put('/api/jobs/:id/state', (req, res) => {
  const status = req.body?.status as JobStatus | null;
  const job = db.jobs[req.params.id];
  if (!status) delete db.jobState[req.params.id];
  else db.jobState[req.params.id] = { status, at: now() };
  save();
  if (job && status === 'saved') log(req, 'Saved job', `${job.title} — ${job.company}`);
  res.json({ ok: true });
});

app.get('/api/:track/filter', (req, res) => {
  const t = track(req, res); if (!t) return;
  res.json(db.filters[t]);
});
app.put('/api/:track/filter', (req, res) => {
  const t = track(req, res); if (!t) return;
  db.filters[t] = { ...db.filters[t], ...req.body };
  save();
  log(req, 'Updated match rules', LABEL[t], t);
  res.json(db.filters[t]);
});

/* ---------------- Applications (tracker) ---------------- */

app.get('/api/:track/applications', (req, res) => {
  const t = track(req, res); if (!t) return;
  res.json(db.applications.filter((a) => a.track === t));
});

app.post('/api/:track/applications', (req, res) => {
  const t = track(req, res); if (!t) return;
  const b = req.body ?? {};
  const job = b.jobId ? db.jobs[b.jobId] : undefined;
  const at = b.appliedAt ? new Date(b.appliedAt).toISOString() : now();
  const appl: Application = {
    id: uid(),
    track: t,
    jobId: job?.id ?? null,
    siteId: b.siteId ?? null,
    title: String(b.title || job?.title || 'Untitled role'),
    company: String(b.company ?? job?.company ?? ''),
    url: String(b.url ?? job?.applyUrl ?? ''),
    pay: String(b.pay ?? job?.pay ?? ''),
    stage: 'applied',
    cvId: b.cvId ?? cvForJob(t, job ?? { title: String(b.title ?? ''), tags: [] })?.id ?? null,
    appliedAt: at,
    followUpAt: b.followUpAt ?? new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
    notes: String(b.notes ?? ''),
    history: [{ stage: 'applied', at, by: req.user!.name }],
    createdBy: req.user!.name,
    updatedAt: now(),
  };
  db.applications.push(appl);
  if (job) db.jobState[job.id] = { status: 'applied', at };
  save();
  log(req, 'Applied', `${appl.title}${appl.company ? ` — ${appl.company}` : ''}`, t);
  res.json(appl);
});

app.put('/api/applications/:id', (req, res) => {
  const appl = db.applications.find((a) => a.id === req.params.id);
  if (!appl) return res.status(404).end();
  const b = req.body ?? {};
  for (const k of ['title', 'company', 'url', 'pay', 'notes', 'cvId', 'siteId', 'followUpAt'] as const) if (k in b) (appl as unknown as Record<string, unknown>)[k] = b[k];
  if (b.stage && STAGES.includes(b.stage) && b.stage !== appl.stage) {
    log(req, 'Moved application', `${appl.title}: ${appl.stage} → ${b.stage}`, appl.track);
    appl.stage = b.stage as Stage;
    appl.history.push({ stage: appl.stage, at: now(), by: req.user!.name });
    // Assessment or Interview: the application gets (or tops up) its interview prep page.
    if (onStage(appl)?.created) log(req, 'Started interview prep', `${appl.title}${appl.company ? ` — ${appl.company}` : ''}`, appl.track);
  }
  appl.updatedAt = now();
  save();
  res.json(appl);
});

app.delete('/api/applications/:id', (req, res) => {
  const appl = db.applications.find((a) => a.id === req.params.id);
  if (!appl) return res.status(404).end();
  db.applications = db.applications.filter((a) => a.id !== appl.id);
  dropPrep(appl.id);
  for (const t of db.ownerTasks) if (t.applicationId === appl.id) t.applicationId = null;
  if (appl.jobId && db.jobState[appl.jobId]?.status === 'applied') delete db.jobState[appl.jobId];
  save();
  log(req, 'Deleted application', appl.title, appl.track);
  res.json({ ok: true });
});

/* ---------------- AI drafts ---------------- */

app.post('/api/:track/draft', async (req, res) => {
  const t = track(req, res); if (!t) return;
  const kind = (['cover_letter', 'answer', 'pitch'].includes(req.body?.kind) ? req.body.kind : 'cover_letter') as DraftKind;
  const job = req.body?.jobId ? db.jobs[req.body.jobId] : undefined;
  if (job) await ensureDetails(job);
  const result = await draft({ track: t, kind, job, question: req.body?.question, cvId: req.body?.cvId });
  if (result.ai) log(req, 'Drafted with AI', `${kind.replace('_', ' ')}${job ? ` — ${job.title}` : ''}`, t);
  const saved: Draft = {
    id: uid(),
    kind,
    question: kind === 'answer' ? String(req.body?.question ?? '').trim() : '',
    jobId: job?.id ?? null,
    jobTitle: job?.title ?? String(req.body?.jobTitle ?? ''),
    company: job?.company ?? String(req.body?.company ?? ''),
    text: result.text,
    ai: result.ai,
    createdAt: now(),
    updatedAt: now(),
    createdBy: req.user!.name,
  };
  db.banks[t].drafts.unshift(saved);
  save();
  res.json({ ...result, draft: saved });
});

app.put('/api/drafts/:id', (req, res) => {
  for (const t of TRACKS) {
    const d = db.banks[t].drafts.find((x) => x.id === req.params.id);
    if (!d) continue;
    if (typeof req.body?.text === 'string') d.text = req.body.text;
    if (typeof req.body?.question === 'string') d.question = req.body.question;
    d.updatedAt = now();
    save();
    return res.json(d);
  }
  res.status(404).end();
});

app.delete('/api/drafts/:id', (req, res) => {
  for (const t of TRACKS) db.banks[t].drafts = db.banks[t].drafts.filter((x) => x.id !== req.params.id);
  save();
  res.json({ ok: true });
});

/* ---------------- Task planner ---------------- */

app.get('/api/:track/planner', (req, res) => {
  const t = track(req, res); if (!t) return;
  if (carryOver(db.planners[t], lagosToday())) save();
  res.json(db.planners[t]);
});

app.put('/api/:track/planner', (req, res) => {
  const t = track(req, res); if (!t) return;
  const { tasks, goals } = req.body ?? {};
  const p = db.planners[t];
  const doneBefore = new Set(p.tasks.filter((x) => x.done).map((x) => x.id));
  if (Array.isArray(tasks) && req.user!.role !== 'owner') {
    const kept = new Set(tasks.map((x: Partial<PlannerTask>) => String(x.id)));
    if (p.tasks.some((x) => !kept.has(x.id))) return res.status(403).json({ error: 'Only the owner can delete tasks' });
  }
  if (Array.isArray(tasks)) {
    p.tasks = tasks.map((x: Partial<PlannerTask>, i: number) => {
      const task: PlannerTask = {
        id: String(x.id || uid()), date: String(x.date ?? '').slice(0, 10), title: String(x.title ?? '').slice(0, 500),
        notes: String(x.notes ?? ''), category: (x.category ?? 'admin') as PlannerTask['category'], siteId: x.siteId ?? null,
        link: String(x.link ?? ''), done: !!x.done, order: Number.isFinite(x.order) ? Number(x.order) : i,
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(x.carriedFrom ?? '')) ? { carriedFrom: String(x.carriedFrom) } : {}),
        ...(Array.isArray(x.images) && x.images.length ? { images: cleanImages(x.images) } : {}),
      };
      task.checklist = Array.isArray(x.checklist)
        ? x.checklist.slice(0, 40).map((c) => ({ id: String(c?.id || uid()), text: String(c?.text ?? '').slice(0, 300), done: !!c?.done }))
        : defaultChecklist(task);
      // A task is only done once every item of its definition of done is ticked.
      if (task.checklist.some((c) => !c.done)) task.done = false;
      return task;
    }).filter((x: PlannerTask) => /^\d{4}-\d{2}-\d{2}$/.test(x.date));
    carryOver(p, lagosToday());
  }
  if (Array.isArray(goals)) {
    p.goals = goals.map((g: Partial<WeekGoal>) => ({ id: String(g.id || uid()), week: String(g.week ?? '').slice(0, 10), text: String(g.text ?? ''), done: !!g.done }));
  }
  save();
  const newlyDone = p.tasks.filter((x) => x.done && !doneBefore.has(x.id));
  if (newlyDone.length === 1) log(req, 'Completed task', newlyDone[0].title, t);
  res.json(p);
});

app.post('/api/:track/planner/reset', requireOwner, (req, res) => {
  const t = track(req, res); if (!t) return;
  db.planners[t] = starterPlan(t, db.sites);
  save();
  log(req, 'Reset task plan', '', t);
  res.json(db.planners[t]);
});

ownerTaskRoutes(app);

/* ---------------- Overview / activity ---------------- */

app.get('/api/overview', (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const perTrack = Object.fromEntries(
    TRACKS.map((t) => {
      const jobs = Object.values(db.jobs).filter((j) => isMatch(j, t) && db.jobState[j.id]?.status !== 'hidden');
      const apps = db.applications.filter((a) => a.track === t);
      const sites = db.sites.filter((s) => s.track === t);
      return [t, {
        matches: jobs.length,
        newMatches: jobs.filter((j) => Date.now() - new Date(j.postedAt).getTime() < 864e5).length,
        latest: jobs.sort((a, b) => +new Date(b.postedAt) - +new Date(a.postedAt)).slice(0, 4).map((j) => ({ id: j.id, title: j.title, company: j.company, pay: j.pay, postedAt: j.postedAt, applyUrl: j.applyUrl })),
        applications: Object.fromEntries(STAGES.map((s) => [s, apps.filter((a) => a.stage === s).length])),
        sites: sites.length,
        activeSites: sites.filter((s) => s.status === 'active' || s.status === 'onboarding').length,
      }];
    }),
  );
  const followUps = db.applications
    .filter((a) => a.followUpAt && a.followUpAt <= today && !['rejected', 'withdrawn', 'offer'].includes(a.stage))
    .sort((a, b) => a.followUpAt!.localeCompare(b.followUpAt!));
  res.json({ tracks: perTrack, followUps, activity: db.activity.slice(0, 8), lastScrape: db.lastScrape });
});

app.get('/api/activity', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  res.json(db.activity.slice(0, limit));
});

/* ---------------- Settings ---------------- */

app.get('/api/settings', (req, res) => {
  const owner = req.user!.role === 'owner';
  res.json({
    sources: db.sources,
    notify: { ...db.notify, botToken: db.notify.botToken ? (owner ? db.notify.botToken : '••••••') : '' },
    ai: { hasKey: !!db.ai.apiKey || !!process.env.ANTHROPIC_API_KEY, keySource: db.ai.apiKey ? 'settings' : process.env.ANTHROPIC_API_KEY ? 'env' : null },
    x: { hasToken: !!db.x.bearerToken },
  });
});

app.put('/api/settings/sources', requireOwner, (req, res) => {
  const s = req.body ?? {};
  if (Array.isArray(s.telegramChannels)) {
    db.sources.telegramChannels = s.telegramChannels
      .map((c: { id?: string; name: string; track: Track; enabled: boolean }) => ({ id: c.id || uid(), name: channelSlug(String(c.name)), track: TRACKS.includes(c.track) ? c.track : 'ai', enabled: !!c.enabled }))
      .filter((c: { name: string }) => c.name);
  }
  if (Array.isArray(s.companyBoards)) {
    db.sources.companyBoards = s.companyBoards
      .map((b: any) => ({
        id: b.id || uid(),
        name: String(b.name ?? '').trim(),
        ats: ['ashby', 'greenhouse', 'lever'].includes(b.ats) ? b.ats : 'greenhouse',
        slug: String(b.slug ?? '').trim().replace(/^https?:\/\/[^/]+\//, '').split(/[/?#]/)[0],
        track: TRACKS.includes(b.track) ? b.track : 'ai',
        enabled: !!b.enabled,
      }))
      .filter((b: { name: string; slug: string }) => b.name && b.slug);
  }
  for (const k of ['myremotejobs', 'remoteok', 'weworkremotely', 'remotive', 'jobicy', 'himalayas', 'expertwoka', 'hackernews', 'arbeitnow'] as const) if (typeof s[k] === 'boolean') db.sources[k] = s[k];
  save();
  log(req, 'Updated job sources', '');
  res.json(db.sources);
});

app.put('/api/settings/notify', requireOwner, (req, res) => {
  const b = req.body ?? {};
  const wasEnabled = db.notify.enabled;
  db.notify = {
    enabled: !!b.enabled,
    botToken: typeof b.botToken === 'string' ? b.botToken.trim() : db.notify.botToken,
    chatId: typeof b.chatId === 'string' ? b.chatId.trim() : db.notify.chatId,
    tracks: Array.isArray(b.tracks) ? b.tracks.filter((t: Track) => TRACKS.includes(t)) : db.notify.tracks,
  };
  if (db.notify.enabled && !wasEnabled) markAllNotified();
  save();
  log(req, 'Updated Telegram alerts', db.notify.enabled ? 'on' : 'off');
  res.json({ ok: true });
});

app.post('/api/settings/notify/test', requireOwner, async (_req, res) => {
  try { await sendTelegram('✅ Job Hub alerts are connected. New job matches will arrive here.'); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: (e as Error).message }); }
});

app.put('/api/settings/ai', requireOwner, (req, res) => {
  db.ai.apiKey = String(req.body?.apiKey ?? '').trim();
  save();
  log(req, 'Updated AI key', db.ai.apiKey ? 'set' : 'removed');
  res.json({ ok: true });
});

app.put('/api/settings/x', requireOwner, (req, res) => {
  db.x.bearerToken = String(req.body?.bearerToken ?? '').trim();
  db.tweetCache = {};
  save();
  log(req, 'Updated X token', db.x.bearerToken ? 'set' : 'removed');
  res.json({ ok: true });
});

/* ---------------- Backup & restore (owner only) ---------------- */

app.get('/api/admin/backup', requireOwner, (req, res) => {
  const files: Record<string, string> = {};
  for (const cv of db.cvs) {
    const p = path.join(UPLOAD_DIR, cv.storedName);
    if (!files[cv.storedName] && fs.existsSync(p)) files[cv.storedName] = fs.readFileSync(p).toString('base64');
  }
  log(req, 'Downloaded backup', '');
  res.setHeader('Content-Disposition', `attachment; filename="job-hub-backup-${now().slice(0, 10)}.json"`);
  res.json({ format: 'job-hub-backup', version: 1, createdAt: now(), db: { ...db, sessions: {} }, files });
});

const restoreUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 150 * 1024 * 1024 } });
app.post('/api/admin/restore', requireOwner, restoreUpload.single('file'), async (req, res) => {
  let backup: any;
  try { backup = JSON.parse(req.file?.buffer.toString('utf8') ?? ''); } catch { return res.status(400).json({ error: 'That file is not a Job Hub backup' }); }
  const next = backup?.db;
  if (backup?.format !== 'job-hub-backup' || next?.version !== 2 || !Array.isArray(next.users) || !next.users.some((u: any) => u.role === 'owner')) {
    return res.status(400).json({ error: 'That file is not a Job Hub backup' });
  }
  for (const [name, b64] of Object.entries<string>(backup.files ?? {})) {
    if (!/^[\w.-]+$/.test(name)) continue; // plain file names only
    fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(b64, 'base64'));
    await storeFile(name);
  }
  replaceDb({ ...next, sessions: {} });
  res.setHeader('Set-Cookie', 'jh_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true, users: next.users.length });
});

/* ---------------- Static web build (production) ---------------- */

const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

// API_PORT locally (the dev tooling may set PORT for the web app); hosts like Render set PORT.
const PORT = Number(process.env.API_PORT) || (process.env.NODE_ENV === 'production' ? Number(process.env.PORT) : 0) || 4000;
app.listen(PORT, () => {
  console.log(`API ready on http://localhost:${PORT}`);
  const stale = !db.lastScrape || Date.now() - new Date(db.lastScrape.at).getTime() > 30 * 60e3;
  if (stale) scrape().catch((e) => console.error('scrape failed', e));
  setInterval(() => scrape().catch((e) => console.error('scrape failed', e)), 2 * 60 * 60e3);
  startOwnerReminders();
});
