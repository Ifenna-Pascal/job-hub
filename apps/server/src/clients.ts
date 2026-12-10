import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { db, dropFile, save, storeFile, UPLOAD_DIR } from './db.js';
import { createUser, log, validPassword, validUsername } from './auth.js';
import { seal, shortCode, unseal } from './vault.js';
import { fileText } from './ai.js';
import { cleanImages } from './images.js';
import { uid } from './seed.js';
import {
  CLIENT_PROFILE_KEYS, CLIENT_TASK_STATUSES, STAGES, TRACKS,
  type Client, type ClientApplication, type ClientField, type ClientTask, type ClientTaskStatus, type Priority, type Stage, type TaskLink, type Track, type User } from './types.js';

const now = () => new Date().toISOString();
const str = (v: unknown, max = 5000) => String(v ?? '').slice(0, max);
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const PRIORITIES: Priority[] = ['low', 'medium', 'high'];

/** Details every new client is asked for (the owner can add, rename or remove them). */
const STARTER_FIELDS: [string, string][] = [
  ['Years of experience', 'Total, and in the roles you are targeting'],
  ['Work authorisation', 'Where you can work without sponsorship'],
  ['Notice period', 'How soon you could start'],
  ['Salary expectation', 'A range, and the currency'],
  ['Preferred locations / time zones', 'Remote, hybrid, cities'],
  ['Key achievements', '3–5 results with numbers, if you can'],
];

const isStaff = (u: User) => u.role === 'owner' || u.role === 'assistant';
export const canSee = (u: User, c: Client) =>
  u.role === 'owner' || (u.role === 'assistant' && c.staffIds.includes(u.id)) || (u.role === 'client' && u.clientId === c.id);

/** Clients only reach their own client routes; everything else in the hub stays private. */
export function clientGuard(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'client') return next();
  if (/^\/(clients|client-tasks|client-apps|client-docs|images)(\/|$)/.test(req.path)) return next();
  res.status(403).json({ error: 'Not available' });
}

/** The client a request is about, if the signed-in user may see it (otherwise the response is sent). */
function access(req: Request, res: Response, id: string, staffOnly = false): Client | null {
  const c = db.clients.find((x) => x.id === id);
  if (!c || !canSee(req.user!, c)) { res.status(404).json({ error: 'Client not found' }); return null; }
  if (staffOnly && !isStaff(req.user!)) { res.status(403).json({ error: 'Only your team can do that' }); return null; }
  return c;
}

const ownerOnly = (req: Request, res: Response) => {
  if (req.user?.role === 'owner') return true;
  res.status(403).json({ error: 'Only the owner can do that' });
  return false;
};

const loginOf = (c: Client) => db.users.find((x) => x.role === 'client' && x.clientId === c.id);

/** Check a username/password pair for a client sign-in; returns an error message or null. */
function loginError(username: unknown, password: unknown, except?: string) {
  if (!validUsername(username)) return 'Username: 3–32 letters, numbers, . _ -';
  if (db.users.some((x) => x.id !== except && x.username === String(username).toLowerCase())) return 'That username is taken';
  if (password !== undefined && !validPassword(password)) return 'Password must be at least 8 characters';
  return null;
}

/** What a user may see of a client (the invite code is the owner's). */
function view(c: Client, u: User) {
  const staff = c.staffIds.map((id) => db.users.find((x) => x.id === id)).filter((x): x is User => !!x).map((x) => ({ id: x.id, name: x.name }));
  const tasks = db.clientTasks.filter((t) => t.clientId === c.id);
  const apps = db.clientApps.filter((a) => a.clientId === c.id);
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...c,
    inviteCode: u.role === 'owner' ? c.inviteCode : null,
    hasLogin: !!loginOf(c),
    // The client's sign-in, for the owner and the client's staff (never sent to the client themselves).
    login: isStaff(u) && loginOf(c) ? { username: loginOf(c)!.username, password: unseal(loginOf(c)!.shownPassword) } : null,
    staff,
    summary: {
      open: tasks.filter((t) => t.status !== 'done' && t.status !== 'backlog').length,
      backlog: tasks.filter((t) => t.status === 'backlog').length,
      inReview: tasks.filter((t) => t.status === 'in_review').length,
      overdue: tasks.filter((t) => t.status !== 'done' && t.status !== 'backlog' && t.dueDate && t.dueDate < today).length,
      done: tasks.filter((t) => t.status === 'done').length,
      applications: apps.length,
      interviews: apps.filter((a) => a.stage === 'interview' || a.stage === 'assessment').length,
      offers: apps.filter((a) => a.stage === 'offer').length,
      needsInput: c.fields.filter((f) => f.ask && !f.value.trim()).length,
    },
  };
}

const UPLOADABLE = /\.(pdf|docx?|txt|md|png|jpe?g|webp)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `client-${Date.now()}-${randomBytes(3).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  fileFilter: (_req, file, cb) => cb(null, UPLOADABLE.test(file.originalname)),
  limits: { fileSize: 15 * 1024 * 1024 },
});
const removeFile = (name: string) => { fs.rm(path.join(UPLOAD_DIR, name), () => {}); dropFile(name).catch(() => {}); };

export function clientRoutes(app: Express) {
  /* ---------- clients ---------- */

  app.get('/api/clients', (req, res) => {
    res.json(db.clients.filter((c) => canSee(req.user!, c)).map((c) => view(c, req.user!)));
  });

  app.post('/api/clients', (req, res) => {
    if (!ownerOnly(req, res)) return;
    const b = req.body ?? {};
    const name = str(b.name, 120).trim();
    if (!name) return res.status(400).json({ error: 'Give the client a name' });
    const wantsLogin = !!(b.username || b.password);
    if (wantsLogin) { const err = loginError(b.username, String(b.password ?? '')); if (err) return res.status(400).json({ error: err }); }
    const profile = Object.fromEntries(CLIENT_PROFILE_KEYS.map((k) => [k, str(b.profile?.[k], 500)])) as Client['profile'];
    profile.fullName ||= name;
    const c: Client = {
      id: uid(), name, status: 'active',
      staffIds: (Array.isArray(b.staffIds) ? b.staffIds : []).filter((id: string) => db.users.some((u) => u.id === id && u.role === 'assistant')),
      profile, bio: str(b.bio, 50000),
      fields: STARTER_FIELDS.map(([label, hint]) => ({ id: uid(), label, hint, value: '', ask: true, updatedAt: now(), updatedBy: req.user!.name })),
      docs: [], inviteCode: null, createdAt: now(), updatedAt: now(),
    };
    db.clients.push(c);
    if (wantsLogin) {
      const login = createUser(profile.fullName, String(b.username), String(b.password), 'client');
      login.clientId = c.id;
      login.shownPassword = seal(String(b.password));
    }
    save();
    log(req, 'Onboarded client', c.name);
    res.json(view(c, req.user!));
  });

  app.get('/api/clients/:id', (req, res) => {
    const c = access(req, res, req.params.id); if (!c) return;
    res.json(view(c, req.user!));
  });

  /**
   * Update a client. Your team can change everything (the owner alone changes who is assigned).
   * The client can fill in their profile, bio and the values of the details asked of them.
   */
  app.put('/api/clients/:id', (req, res) => {
    const c = access(req, res, req.params.id); if (!c) return;
    const b = req.body ?? {};
    const u = req.user!;
    if (b.profile && typeof b.profile === 'object') for (const k of CLIENT_PROFILE_KEYS) if (k in b.profile) c.profile[k] = str(b.profile[k], 500);
    if (typeof b.bio === 'string') c.bio = str(b.bio, 50000);
    if (Array.isArray(b.fields)) {
      if (isStaff(u)) {
        c.fields = b.fields.slice(0, 100).map((f: Partial<ClientField>) => {
          const old = c.fields.find((x) => x.id === f.id);
          const value = str(f.value, 5000);
          const changed = !old || old.value !== value || old.label !== f.label;
          return { id: str(f.id || uid(), 40), label: str(f.label, 200), hint: str(f.hint, 300), value, ask: !!f.ask, updatedAt: changed ? now() : old!.updatedAt, updatedBy: changed ? u.name : old!.updatedBy };
        });
      } else {
        for (const f of b.fields as Partial<ClientField>[]) {
          const mine = c.fields.find((x) => x.id === f.id);
          if (mine && typeof f.value === 'string' && f.value !== mine.value) { mine.value = str(f.value, 5000); mine.updatedAt = now(); mine.updatedBy = u.name; }
        }
      }
    }
    if (isStaff(u)) {
      if (typeof b.name === 'string' && b.name.trim()) c.name = str(b.name, 120).trim();
      if (['active', 'paused', 'done'].includes(b.status) && b.status !== c.status) {
        c.status = b.status;
        log(req, 'Changed client status', `${c.name} → ${({ active: 'Active', paused: 'Paused', done: 'Placed / done' } as const)[c.status]}`);
      }
    }
    if (u.role === 'owner' && Array.isArray(b.staffIds)) {
      c.staffIds = b.staffIds.filter((id: string) => db.users.some((x) => x.id === id && x.role === 'assistant'));
      log(req, 'Assigned staff', `${c.name}: ${c.staffIds.map((id) => db.users.find((x) => x.id === id)?.name).join(', ') || 'nobody'}`);
    }
    c.updatedAt = now();
    save();
    res.json(view(c, u));
  });

  app.delete('/api/clients/:id', (req, res) => {
    if (!ownerOnly(req, res)) return;
    const c = access(req, res, req.params.id); if (!c) return;
    for (const d of c.docs) removeFile(d.storedName);
    db.clients = db.clients.filter((x) => x.id !== c.id);
    db.clientTasks = db.clientTasks.filter((t) => t.clientId !== c.id);
    db.clientApps = db.clientApps.filter((a) => a.clientId !== c.id);
    const logins = new Set(db.users.filter((u) => u.clientId === c.id).map((u) => u.id));
    db.users = db.users.filter((u) => !logins.has(u.id));
    for (const [t, s] of Object.entries(db.sessions)) if (logins.has(s.userId)) delete db.sessions[t];
    save();
    log(req, 'Removed client', c.name);
    res.json({ ok: true });
  });

  /** Give a client without a sign-in their username and password (the owner and the client's staff). After that only the client changes it. */
  app.put('/api/clients/:id/login', (req, res) => {
    const c = access(req, res, req.params.id, true); if (!c) return;
    const b = req.body ?? {};
    const login = loginOf(c);
    if (login) return res.status(400).json({ error: `${c.name} already has a sign-in. Only they can change their password.` });
    const err = loginError(b.username, b.password);
    if (err) return res.status(400).json({ error: err });
    const u = createUser(c.profile.fullName || c.name, String(b.username), String(b.password), 'client');
    u.clientId = c.id;
    u.shownPassword = seal(String(b.password));
    c.inviteCode = null;
    log(req, 'Created client sign-in', c.name);
    save();
    res.json(view(c, req.user!));
  });

  /** A fresh sign-up link for the client (any older link stops working). */
  app.post('/api/clients/:id/invite', (req, res) => {
    if (!ownerOnly(req, res)) return;
    const c = access(req, res, req.params.id); if (!c) return;
    c.inviteCode = shortCode();
    save();
    log(req, 'Created client invite', c.name);
    res.json({ code: c.inviteCode });
  });

  /* ---------- documents ---------- */

  app.post('/api/clients/:id/docs', upload.single('file'), async (req, res) => {
    const c = access(req, res, req.params.id); if (!c) return;
    if (!req.file) return res.status(400).json({ error: 'Choose a PDF, Word, text or image file' });
    try { await storeFile(req.file.filename); } catch (e) { return res.status(500).json({ error: `Could not store the file: ${(e as Error).message}` }); }
    const doc = { id: uid(), label: str(req.body?.label || req.file.originalname.replace(/\.[^.]+$/, ''), 200), fileName: req.file.originalname, storedName: req.file.filename, uploadedAt: now(), uploadedBy: req.user!.name };
    c.docs.push(doc);
    c.updatedAt = now();
    save();
    log(req, 'Uploaded client document', `${c.name}: ${doc.label}`);
    res.json(doc);
  });

  /** Read the text out of a file (e.g. a bio or CV) without keeping it, to add to the bio. */
  app.post('/api/clients/:id/read-file', upload.single('file'), async (req, res) => {
    const c = access(req, res, req.params.id); if (!c) return;
    if (!req.file) return res.status(400).json({ error: 'Choose a PDF, Word or text file' });
    const file = path.join(UPLOAD_DIR, req.file.filename);
    const text = await fileText(file);
    fs.rm(file, () => {});
    if (!text) return res.status(400).json({ error: 'Could not read any text from that file. Try a .docx, a text PDF, or paste it in.' });
    res.json({ text });
  });

  const docOf = (req: Request, res: Response) => {
    const c = db.clients.find((x) => x.docs.some((d) => d.id === req.params.id));
    if (!c || !canSee(req.user!, c)) { res.status(404).end(); return null; }
    return { c, d: c.docs.find((d) => d.id === req.params.id)! };
  };

  app.get('/api/client-docs/:id/file', (req, res) => {
    const found = docOf(req, res); if (!found) return;
    const file = path.join(UPLOAD_DIR, found.d.storedName);
    if (!fs.existsSync(file)) return res.status(404).end();
    res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${found.d.fileName.replace(/"/g, '')}"`);
    res.sendFile(file);
  });

  app.put('/api/client-docs/:id', (req, res) => {
    const found = docOf(req, res); if (!found) return;
    if (typeof req.body?.label === 'string') found.d.label = str(req.body.label, 200);
    save();
    res.json(found.d);
  });

  app.delete('/api/client-docs/:id', (req, res) => {
    const found = docOf(req, res); if (!found) return;
    const { c, d } = found;
    if (!isStaff(req.user!) && d.uploadedBy !== req.user!.name) return res.status(403).json({ error: 'Only your team can remove this file' });
    c.docs = c.docs.filter((x) => x.id !== d.id);
    for (const a of db.clientApps) if (a.docId === d.id) a.docId = null;
    removeFile(d.storedName);
    save();
    log(req, 'Removed client document', `${c.name}: ${d.label}`);
    res.json({ ok: true });
  });

  /* ---------- task tracker ---------- */

  app.get('/api/clients/:id/tasks', (req, res) => {
    const c = access(req, res, req.params.id); if (!c) return;
    res.json(db.clientTasks.filter((t) => t.clientId === c.id));
  });

  /** Only http(s) links, each with a label (the address itself if none is given). */
  const cleanLinks = (v: unknown): TaskLink[] => (Array.isArray(v) ? v : []).slice(0, 20).flatMap((l: Partial<TaskLink>) => {
    let url = str(l?.url, 2000).trim();
    if (!url) return [];
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try { new URL(url); } catch { return []; }
    return [{ id: str(l.id || uid(), 40), label: str(l.label, 120).trim() || url.replace(/^https?:\/\//, '').slice(0, 60), url }];
  });

  app.post('/api/clients/:id/tasks', (req, res) => {
    const c = access(req, res, req.params.id, true); if (!c) return;
    const b = req.body ?? {};
    const title = str(b.title, 300).trim();
    if (!title) return res.status(400).json({ error: 'Give the task a title' });
    const status: ClientTaskStatus = CLIENT_TASK_STATUSES.includes(b.status) ? b.status : 'backlog';
    const t: ClientTask = {
      id: uid(), clientId: c.id, title, description: str(b.description, 20000), status, links: cleanLinks(b.links), images: cleanImages(b.images),
      priority: PRIORITIES.includes(b.priority) ? b.priority : 'medium', dueDate: isDate(b.dueDate) ? b.dueDate : null,
      order: Math.max(-1, ...db.clientTasks.filter((x) => x.clientId === c.id && x.status === status).map((x) => x.order)) + 1,
      comments: [], history: [{ status, at: now(), by: req.user!.name }], createdBy: req.user!.name, createdAt: now(), updatedAt: now(),
    };
    db.clientTasks.push(t);
    save();
    log(req, 'Added client task', `${c.name}: ${t.title}`);
    res.json(t);
  });

  const taskOf = (req: Request, res: Response) => {
    const t = db.clientTasks.find((x) => x.id === req.params.id);
    const c = t && db.clients.find((x) => x.id === t.clientId);
    if (!t || !c || !canSee(req.user!, c)) { res.status(404).json({ error: 'Task not found' }); return null; }
    return { t, c };
  };

  /** Your team edits everything; the client moves their own tasks along, up to "In review" (your team marks them done). */
  app.put('/api/client-tasks/:id', (req, res) => {
    const found = taskOf(req, res); if (!found) return;
    const { t, c } = found;
    const b = req.body ?? {};
    const staff = isStaff(req.user!);
    if (staff) {
      if (typeof b.title === 'string' && b.title.trim()) t.title = str(b.title, 300).trim();
      if (typeof b.description === 'string') t.description = str(b.description, 20000);
      if (PRIORITIES.includes(b.priority)) t.priority = b.priority;
      if ('dueDate' in b) t.dueDate = isDate(b.dueDate) ? b.dueDate : null;
      if (Array.isArray(b.links)) t.links = cleanLinks(b.links);
      if (Array.isArray(b.images)) t.images = cleanImages(b.images);
    }
    if (CLIENT_TASK_STATUSES.includes(b.status) && b.status !== t.status) {
      if (!staff && (b.status === 'done' || t.status === 'done')) return res.status(403).json({ error: 'Move it to In review: your team marks it done' });
      t.history.push({ status: b.status, at: now(), by: req.user!.name });
      log(req, 'Moved client task', `${c.name}: ${t.title} → ${b.status.replace('_', ' ')}`);
      t.status = b.status;
      t.order = Number.isFinite(b.order) ? Number(b.order) : Math.max(-1, ...db.clientTasks.filter((x) => x.clientId === c.id && x.status === t.status && x.id !== t.id).map((x) => x.order)) + 1;
    } else if (Number.isFinite(b.order)) t.order = Number(b.order);
    t.updatedAt = now();
    save();
    res.json(t);
  });

  app.delete('/api/client-tasks/:id', (req, res) => {
    const found = taskOf(req, res); if (!found) return;
    if (!isStaff(req.user!)) return res.status(403).json({ error: 'Only your team can delete tasks' });
    db.clientTasks = db.clientTasks.filter((x) => x.id !== found.t.id);
    save();
    log(req, 'Deleted client task', `${found.c.name}: ${found.t.title}`);
    res.json({ ok: true });
  });

  app.post('/api/client-tasks/:id/comments', (req, res) => {
    const found = taskOf(req, res); if (!found) return;
    const text = str(req.body?.text, 5000).trim();
    if (!text) return res.status(400).json({ error: 'Write something first' });
    found.t.comments.push({ id: uid(), at: now(), by: req.user!.name, text });
    found.t.updatedAt = now();
    save();
    res.json(found.t);
  });

  /* ---------- applications ---------- */

  /** Client applications on one track's Applications page, for your team (each with the client's name). */
  app.get('/api/client-apps', (req, res) => {
    if (!isStaff(req.user!)) return res.status(403).json({ error: 'Only your team can see this' });
    const track = TRACKS.includes(req.query.track as Track) ? (req.query.track as Track) : null;
    const mine = db.clients.filter((c) => canSee(req.user!, c));
    res.json(db.clientApps.filter((a) => (!track || a.track === track) && mine.some((c) => c.id === a.clientId))
      .map((a) => ({ ...a, clientName: mine.find((c) => c.id === a.clientId)!.name })));
  });

  app.get('/api/clients/:id/apps', (req, res) => {
    const c = access(req, res, req.params.id); if (!c) return;
    res.json(db.clientApps.filter((a) => a.clientId === c.id));
  });

  app.post('/api/clients/:id/apps', (req, res) => {
    const c = access(req, res, req.params.id, true); if (!c) return;
    const b = req.body ?? {};
    const at = isDate(b.appliedAt) ? new Date(`${b.appliedAt}T12:00:00Z`).toISOString() : now();
    const a: ClientApplication = {
      id: uid(), clientId: c.id, title: str(b.title, 300).trim() || 'Untitled role', company: str(b.company, 200), url: str(b.url, 1000),
      pay: str(b.pay, 100), source: str(b.source, 100), stage: 'applied',
      docId: c.docs.some((d) => d.id === b.docId) ? b.docId : null, jobId: typeof b.jobId === 'string' && db.jobs[b.jobId] ? b.jobId : null,
      track: TRACKS.includes(b.track) ? b.track : (typeof b.jobId === 'string' && db.jobs[b.jobId]?.tracks[0]) || null,
      appliedAt: at, followUpAt: isDate(b.followUpAt) ? b.followUpAt : null, notes: str(b.notes, 20000),
      history: [{ stage: 'applied', at, by: req.user!.name }], createdBy: req.user!.name, updatedAt: now(),
    };
    db.clientApps.push(a);
    save();
    log(req, 'Applied for client', `${c.name}: ${a.title}${a.company ? ` — ${a.company}` : ''}`);
    res.json(a);
  });

  const appOf = (req: Request, res: Response) => {
    const a = db.clientApps.find((x) => x.id === req.params.id);
    const c = a && db.clients.find((x) => x.id === a.clientId);
    if (!a || !c || !canSee(req.user!, c)) { res.status(404).json({ error: 'Application not found' }); return null; }
    if (!isStaff(req.user!)) { res.status(403).json({ error: 'Only your team can change applications' }); return null; }
    return { a, c };
  };

  app.put('/api/client-apps/:id', (req, res) => {
    const found = appOf(req, res); if (!found) return;
    const { a, c } = found;
    const b = req.body ?? {};
    for (const k of ['title', 'company', 'url', 'pay', 'source', 'notes'] as const) if (typeof b[k] === 'string') a[k] = str(b[k], k === 'notes' ? 20000 : 1000);
    if ('followUpAt' in b) a.followUpAt = isDate(b.followUpAt) ? b.followUpAt : null;
    if ('docId' in b) a.docId = c.docs.some((d) => d.id === b.docId) ? b.docId : null;
    if ('track' in b) a.track = TRACKS.includes(b.track) ? b.track : null;
    if (STAGES.includes(b.stage) && b.stage !== a.stage) {
      log(req, 'Moved client application', `${c.name}: ${a.title} → ${b.stage}`);
      a.stage = b.stage as Stage;
      a.history.push({ stage: a.stage, at: now(), by: req.user!.name });
    }
    a.updatedAt = now();
    save();
    res.json(a);
  });

  app.delete('/api/client-apps/:id', (req, res) => {
    const found = appOf(req, res); if (!found) return;
    db.clientApps = db.clientApps.filter((x) => x.id !== found.a.id);
    save();
    log(req, 'Deleted client application', `${found.c.name}: ${found.a.title}`);
    res.json({ ok: true });
  });
}
