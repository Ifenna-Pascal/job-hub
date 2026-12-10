import type { Express, Request } from 'express';
import { log, requireOwner } from './auth.js';
import { db, save } from './db.js';
import { sendTelegram } from './notify.js';
import { lagosToday } from './planner.js';
import { uid } from './seed.js';
import { cleanImages } from './images.js';
import { TRACKS, type OwnerTask, type OwnerTaskKind, type Track } from './types.js';

/**
 * "Needs you" tasks: things only the owner can do (AI interviews, assessments, live interviews, ID checks).
 * Assistants log them while applying; the owner sees them in the app and gets Telegram reminders:
 *  - right away when one is logged,
 *  - whenever an assistant presses "Follow up",
 *  - and once a day (from 8am Lagos time) while any are due or overdue.
 */

const KINDS: OwnerTaskKind[] = ['ai_interview', 'assessment', 'interview', 'verification', 'other'];
export const KIND_LABEL: Record<OwnerTaskKind, string> = {
  ai_interview: 'AI interview', assessment: 'Assessment', interview: 'Interview', verification: 'ID / verification', other: 'Task',
};
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const now = () => new Date().toISOString();
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

export function dueLabel(dueAt: string, today = lagosToday()) {
  const d = daysBetween(today, dueAt);
  return d < 0 ? `overdue by ${-d} day${d === -1 ? '' : 's'}` : d === 0 ? 'due today' : d === 1 ? 'due tomorrow' : `due ${dueAt}`;
}

function describe(t: OwnerTask) {
  const appl = t.applicationId ? db.applications.find((a) => a.id === t.applicationId) : undefined;
  const site = t.siteId ? db.sites.find((s) => s.id === t.siteId) : undefined;
  const where = [site?.name, appl && `${appl.title}${appl.company ? ` — ${appl.company}` : ''}`].filter(Boolean).join(' · ');
  const link = t.link || appl?.url || site?.url || '';
  return `<b>${esc(KIND_LABEL[t.kind])}</b>: ${link ? `<a href="${esc(link)}">${esc(t.title)}</a>` : esc(t.title)}${where ? ` (${esc(where)})` : ''} · ${dueLabel(t.dueAt)}`;
}

/** Telegram to the owner, if a bot is set up in Settings. Never throws. */
async function tell(text: string) {
  if (!db.notify.botToken || !db.notify.chatId) return false;
  try { await sendTelegram(text); return true; } catch (e) { console.error('Telegram reminder failed:', (e as Error).message); return false; }
}

function clean(t: OwnerTask, b: Record<string, unknown>) {
  if (typeof b.title === 'string' && b.title.trim()) t.title = b.title.trim().slice(0, 300);
  if (KINDS.includes(b.kind as OwnerTaskKind)) t.kind = b.kind as OwnerTaskKind;
  if (typeof b.link === 'string') t.link = b.link.trim();
  if (typeof b.notes === 'string') t.notes = b.notes;
  if (isDate(b.dueAt)) t.dueAt = b.dueAt;
  if ('applicationId' in b) t.applicationId = db.applications.some((a) => a.id === b.applicationId) ? String(b.applicationId) : null;
  if ('siteId' in b) t.siteId = db.sites.some((s) => s.id === b.siteId) ? String(b.siteId) : null;
  if (Array.isArray(b.images)) t.images = cleanImages(b.images);
}

const find = (id: string) => db.ownerTasks.find((t) => t.id === id);
const sorted = (list: OwnerTask[]) =>
  [...list].sort((a, b) => (a.status === b.status ? 0 : a.status === 'open' ? -1 : 1) || (a.status === 'open' ? a.dueAt.localeCompare(b.dueAt) : (b.doneAt ?? '').localeCompare(a.doneAt ?? '')));

export function ownerTaskRoutes(app: Express) {
  app.get('/api/owner-tasks', (_req, res) => res.json(sorted(db.ownerTasks)));

  app.post('/api/:track/owner-tasks', async (req, res) => {
    const t = req.params.track as Track;
    if (!TRACKS.includes(t)) return res.status(400).json({ error: 'Unknown track' });
    const b = req.body ?? {};
    const appl = db.applications.find((a) => a.id === b.applicationId);
    const task: OwnerTask = {
      id: uid(), track: t, applicationId: null, siteId: appl?.siteId ?? null, kind: 'other',
      title: '', link: '', notes: '', dueAt: lagosToday(), status: 'open', outcome: '',
      createdBy: req.user!.name, createdAt: now(), doneAt: null, followUps: [],
    };
    clean(task, b);
    if (!task.title) task.title = appl ? `${KIND_LABEL[task.kind]} for ${appl.title}` : KIND_LABEL[task.kind];
    db.ownerTasks.push(task);
    save();
    log(req, 'Logged a task for the owner', `${KIND_LABEL[task.kind]}: ${task.title}`, t);
    if (req.user!.role !== 'owner') void tell(`📌 <b>${esc(req.user!.name)}</b> logged a task only you can do\n\n${describe(task)}${task.notes ? `\n\n${esc(task.notes)}` : ''}`);
    res.json(task);
  });

  app.put('/api/owner-tasks/:id', (req, res) => {
    const task = find(req.params.id);
    if (!task) return res.status(404).end();
    const b = req.body ?? {};
    // Ticking it off (or re-opening it) is the owner's call.
    if ((b.status === 'done' || b.status === 'open') && b.status !== task.status) {
      if (req.user!.role !== 'owner') return res.status(403).json({ error: 'Only the owner can mark this done' });
      task.status = b.status;
      task.doneAt = b.status === 'done' ? now() : null;
      log(req, b.status === 'done' ? 'Completed owner task' : 'Re-opened owner task', task.title, task.track);
    }
    if (typeof b.outcome === 'string') task.outcome = b.outcome;
    clean(task, b);
    save();
    res.json(task);
  });

  app.post('/api/owner-tasks/:id/follow-up', async (req, res) => {
    const task = find(req.params.id);
    if (!task) return res.status(404).end();
    if (task.status === 'done') return res.status(400).json({ error: 'This task is already done' });
    const note = String(req.body?.note ?? '').trim().slice(0, 500);
    task.followUps.push({ at: now(), by: req.user!.name, note });
    save();
    log(req, 'Followed up', task.title, task.track);
    const sent = await tell(`⏰ <b>${esc(req.user!.name)}</b> is following up (${task.followUps.length}×)\n\n${describe(task)}${note ? `\n\n“${esc(note)}”` : ''}`);
    res.json({ task, telegram: sent });
  });

  app.delete('/api/owner-tasks/:id', requireOwner, (req: Request, res) => {
    const task = find(req.params.id);
    if (!task) return res.status(404).end();
    db.ownerTasks = db.ownerTasks.filter((t) => t.id !== task.id);
    save();
    log(req, 'Deleted owner task', task.title, task.track);
    res.json({ ok: true });
  });
}

/** Once a day from 8am Lagos time: one Telegram message listing every open task that is due or overdue. */
export function startOwnerReminders() {
  const tick = async () => {
    const today = lagosToday();
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', hour12: false }).format(new Date()));
    if (hour < 8 || db.ownerReminderDay === today) return;
    const due = sorted(db.ownerTasks.filter((t) => t.status === 'open' && t.dueAt <= today));
    if (!due.length) return;
    if (await tell(`🗓 <b>${due.length} task${due.length > 1 ? 's' : ''} waiting for you</b>\n\n${due.map((t) => `• ${describe(t)}`).join('\n')}`)) {
      db.ownerReminderDay = today;
      save();
    }
  };
  void tick();
  setInterval(() => void tick(), 20 * 60e3);
}
