import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Check, ChevronDown, ExternalLink, Plus, RotateCcw, Search, Trash2, UserCheck } from 'lucide-react';
import { api, type Application, type OwnerTask, type OwnerTaskKind, type Site, type TaskImage, type Track } from '../api';
import { useAuth } from '../auth';
import { TaskImages } from './TaskImages';
import { Field, SidePanel, timeAgo, useToast, trackPath, useConfirm } from './ui';

/**
 * Tasks only the owner can do — AI interviews, assessments, interviews, ID checks.
 * Assistants log them while applying; the owner sees them here (and on Telegram) and ticks them off.
 */

export const KIND_META: Record<OwnerTaskKind, { label: string; cls: string }> = {
  ai_interview: { label: 'AI interview', cls: 'bg-violet-500/10 text-violet-300 ring-violet-400/20' },
  assessment: { label: 'Assessment', cls: 'bg-sky-500/10 text-sky-300 ring-sky-400/20' },
  interview: { label: 'Interview', cls: 'bg-pink-500/10 text-pink-300 ring-pink-400/20' },
  verification: { label: 'ID / verification', cls: 'bg-amber-500/10 text-amber-300 ring-amber-400/20' },
  other: { label: 'Task', cls: 'bg-zinc-500/10 text-zinc-300 ring-zinc-400/20' },
};

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayKey = () => dayKey(new Date());
const plusDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };

export function dueInfo(dueAt: string) {
  const days = Math.round((new Date(`${dueAt}T00:00:00`).getTime() - new Date(`${todayKey()}T00:00:00`).getTime()) / 864e5);
  if (days < 0) return { text: `Overdue ${-days}d`, cls: 'bg-rose-500/15 text-rose-300 ring-rose-400/30' };
  if (days === 0) return { text: 'Due today', cls: 'bg-amber-500/15 text-amber-300 ring-amber-400/30' };
  if (days === 1) return { text: 'Due tomorrow', cls: 'bg-white/[0.05] text-zinc-300 ring-white/10' };
  return { text: `Due ${new Date(`${dueAt}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`, cls: 'bg-white/[0.05] text-zinc-400 ring-white/10' };
}

/** All owner tasks, reloaded on demand (and when the tab regains focus). */
export function useOwnerTasks() {
  const [tasks, setTasks] = useState<OwnerTask[] | null>(null);
  const reload = useCallback(() => api.ownerTasks().then(setTasks).catch(() => {}), []);
  useEffect(() => {
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);
  return { tasks, reload, setTasks };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Search-as-you-type picker for the platform a task comes from (Nigerian platforms listed first). */
function PlatformPicker({ sites, value, onChange }: { sites: Site[]; value: string | null; onChange: (id: string | null) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const selected = sites.find((s) => s.id === value);
  const matches = sites
    .filter((s) => !q || norm(s.name).includes(norm(q)) || norm(s.url).includes(norm(q)))
    .sort((a, b) => Number(b.region === 'nigerian') - Number(a.region === 'nigerian') || a.name.localeCompare(b.name));
  const pickSite = (id: string | null) => { onChange(id); setQ(''); setOpen(false); };

  return (
    <div className="relative">
      <div className="relative">
        <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
        <input
          className="input pl-8"
          value={open ? q : selected?.name ?? ''}
          placeholder={selected ? selected.name : 'Search platforms — e.g. Mercor'}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); pickSite(matches[0].id); } }}
        />
        {selected && !open && <span className={`chip absolute top-1/2 right-2 -translate-y-1/2 ${selected.region === 'nigerian' ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20' : 'bg-white/[0.04] text-zinc-400 ring-white/10'}`}>{selected.region === 'nigerian' ? '🇳🇬 Nigerian' : '🌍 Non-Nigerian'}</span>}
      </div>
      {open && (
        <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-white/10 bg-panel p-1 shadow-2xl">
          {value && <button type="button" onMouseDown={() => pickSite(null)} className="w-full rounded-lg px-3 py-2 text-left text-sm text-zinc-500 hover:bg-white/[0.05]">No platform</button>}
          {matches.map((s) => (
            <button key={s.id} type="button" onMouseDown={() => pickSite(s.id)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/[0.05] ${s.id === value ? 'bg-white/[0.06] text-white' : 'text-zinc-200'}`}>
              <span className="truncate">{s.name}</span>
              <span className="shrink-0 text-[11px] text-zinc-500">{s.region === 'nigerian' ? '🇳🇬 Nigerian' : '🌍 Non-Nigerian'}</span>
            </button>
          ))}
          {!matches.length && <p className="px-3 py-2 text-sm text-zinc-500">No platform called “{q}”. Add it in Job Sites first.</p>}
        </div>
      )}
    </div>
  );
}

/** Log (or edit) a task for the owner — opens as a side panel. */
export function OwnerTaskModal({ track, application, task, onClose, onSaved }: {
  track: Track; application?: Application; task?: OwnerTask; onClose: () => void; onSaved: (t: OwnerTask) => void;
}) {
  const toast = useToast();
  const [sites, setSites] = useState<Site[]>([]);
  const [kind, setKind] = useState<OwnerTaskKind>(task?.kind ?? 'ai_interview');
  const [siteId, setSiteId] = useState<string | null>(task?.siteId ?? application?.siteId ?? null);
  const [title, setTitle] = useState(task?.title ?? '');
  const [link, setLink] = useState(task?.link ?? application?.url ?? '');
  const [dueAt, setDueAt] = useState(task?.dueAt ?? plusDays(1));
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [images, setImages] = useState<TaskImage[]>(task?.images ?? []);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.sites(track).then((list) => {
      setSites(list);
      // Guess the platform from the application (company name or job link) when none is set.
      if (!siteId && application) {
        const host = (() => { try { return new URL(application.url).hostname.split('.').slice(-2, -1)[0] ?? ''; } catch { return ''; } })();
        const guess = list.find((s) => (application.company && norm(s.name) === norm(application.company)) || (host && norm(s.url).includes(norm(host))));
        if (guess) setSiteId(guess.id);
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track]);

  const site = sites.find((s) => s.id === siteId);
  const placeholder = `${KIND_META[kind].label}${site ? ` — ${site.name}` : ''}${application ? ` for ${application.title}` : ''}`;

  const submit = async () => {
    setBusy(true);
    try {
      const body = { kind, siteId, title: title.trim() || placeholder, link: link || site?.url || '', dueAt, notes, images, applicationId: application?.id ?? task?.applicationId ?? null };
      const saved = task ? await api.updateOwnerTask(task.id, body) : await api.addOwnerTask(track, body);
      toast(task ? 'Task updated' : 'Logged for the owner');
      onSaved(saved);
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <SidePanel
      title={task ? 'Edit owner task' : 'Log a task for the owner'}
      subtitle={application ? <>For <span className="text-zinc-300">{application.title}</span>{application.company && <> — {application.company}</>}</> : 'Something only the owner can do'}
      onClose={onClose}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={busy}><UserCheck size={15} /> {task ? 'Save' : 'Log task'}</button></>}
    >
      <div className="space-y-5">
        <Field label="Where is it from? (platform)">
          <PlatformPicker sites={sites} value={siteId} onChange={setSiteId} />
        </Field>
        <Field label="What does the owner need to do?">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(KIND_META) as OwnerTaskKind[]).map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)}
                className={`chip ${kind === k ? KIND_META[k].cls : 'text-zinc-400 ring-white/10 hover:text-zinc-200'}`}>{KIND_META[k].label}</button>
            ))}
          </div>
        </Field>
        <Field label="Title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} /></Field>
        <Field label="Link (interview / test page)"><input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder={site?.url || 'https://…'} /></Field>
        <Field label="Must be done by"><input className="input" type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></Field>
        <Field label="Notes for the owner"><textarea className="input min-h-28" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. 30-min AI interview on React; link expires Friday; use the AI Training CV" /></Field>
        <TaskImages editable images={images} onChange={setImages} />
        {!task && <p className="text-xs text-zinc-500">The owner gets a Telegram message (if alerts are set up) and a daily reminder from 8am until it's done.</p>}
      </div>
    </SidePanel>
  );
}

function OwnerTaskRow({ task, application, site, onChanged, onRemoved }: {
  task: OwnerTask; application?: Application; site?: Site; onChanged: (t: OwnerTask) => void; onRemoved: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const owner = user.role === 'owner';
  const [mode, setMode] = useState<'idle' | 'followup' | 'done' | 'edit'>('idle');
  const [text, setText] = useState('');
  const due = dueInfo(task.dueAt);
  const done = task.status === 'done';
  const link = task.link || application?.url || site?.url;
  const lastFollow = task.followUps.at(-1);

  const followUp = async () => {
    try {
      const r = await api.followUpOwnerTask(task.id, text);
      onChanged(r.task);
      toast(r.telegram ? 'Follow-up sent to the owner on Telegram' : 'Follow-up logged (Telegram alerts are not set up)');
      setMode('idle'); setText('');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const markDone = async (status: 'done' | 'open') => {
    try {
      onChanged(await api.updateOwnerTask(task.id, { status, ...(status === 'done' ? { outcome: text } : {}) }));
      if (status === 'done') toast('Done — nice one');
      setMode('idle'); setText('');
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this task?', message: `“${task.title}” will be removed for everyone.`, danger: true }))) return;
    await api.deleteOwnerTask(task.id);
    onRemoved();
  };

  return (
    <div className={`rounded-xl border px-3 py-2.5 ${done ? 'border-white/[0.05] bg-black/10' : due.text.startsWith('Overdue') ? 'border-rose-400/25 bg-rose-500/[0.04]' : 'border-white/[0.07] bg-black/20'}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`chip ${KIND_META[task.kind].cls}`}>{KIND_META[task.kind].label}</span>
            {site && <span className="chip bg-white/[0.04] text-zinc-200 ring-white/10">{site.region === 'nigerian' ? '🇳🇬' : '🌍'} {site.name}</span>}
            {done ? <span className="chip bg-emerald-500/10 text-emerald-300 ring-emerald-400/20"><Check size={11} /> Done {task.doneAt && timeAgo(task.doneAt)}</span> : <span className={`chip ${due.cls}`}>{due.text}</span>}
            {!done && task.followUps.length > 0 && <span className="chip bg-white/[0.04] text-zinc-400 ring-white/10"><BellRing size={11} /> Followed up {task.followUps.length}×</span>}
          </div>
          <p className={`mt-1.5 text-sm font-medium ${done ? 'text-zinc-500 line-through' : 'text-white'}`}>{task.title}</p>
          {application && <p className="text-xs text-zinc-400">for <Link to={`/${trackPath(task.track)}/applications`} className="hover:text-white">{application.title}{application.company && ` — ${application.company}`}</Link></p>}
          {task.notes && !done && <p className="mt-1 text-xs whitespace-pre-wrap text-zinc-400">{task.notes}</p>}
          {!!task.images?.length && <div className="mt-2"><TaskImages compact images={task.images} /></div>}
          {done && task.outcome && <p className="mt-1 text-xs text-zinc-400">Outcome: {task.outcome}</p>}
          <p className="mt-1 text-[11px] text-zinc-500">
            Logged by {task.createdBy} {timeAgo(task.createdAt)}
            {lastFollow && !done && <> · last follow-up by {lastFollow.by} {timeAgo(lastFollow.at)}{lastFollow.note && <>: “{lastFollow.note}”</>}</>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {link && <a className="btn-outline px-2.5 py-1.5 text-xs" href={link} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a>}
          {!done && owner && <button className="btn-primary px-2.5 py-1.5 text-xs" onClick={() => setMode(mode === 'done' ? 'idle' : 'done')}><Check size={13} /> Done</button>}
          {!done && !owner && <button className="btn-outline px-2.5 py-1.5 text-xs" onClick={() => setMode(mode === 'followup' ? 'idle' : 'followup')}><BellRing size={13} /> Follow up</button>}
          {done && owner && <button className="btn-ghost px-2 py-1.5 text-xs" onClick={() => markDone('open')} title="Re-open"><RotateCcw size={13} /></button>}
          {!done && <button className="btn-ghost px-2 py-1.5 text-xs" onClick={() => setMode('edit')}>Edit</button>}
          {owner && <button className="btn-ghost px-2 py-1.5 text-zinc-500 hover:text-rose-300" onClick={remove} aria-label="Delete task"><Trash2 size={13} /></button>}
        </div>
      </div>
      {(mode === 'followup' || mode === 'done') && (
        <div className="mt-2.5 flex gap-2">
          <input autoFocus className="input py-1.5" value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (mode === 'done' ? markDone('done') : followUp())}
            placeholder={mode === 'done' ? 'How did it go? (optional)' : 'Message for the owner (optional), e.g. “link expires tomorrow”'} />
          <button className="btn-primary py-1.5" onClick={() => (mode === 'done' ? markDone('done') : followUp())}>{mode === 'done' ? 'Mark done' : 'Send reminder'}</button>
        </div>
      )}
      {mode === 'edit' && <OwnerTaskModal track={task.track} task={task} onClose={() => setMode('idle')} onSaved={onChanged} />}
    </div>
  );
}

/**
 * The owner's to-do list of things only they can do. For the owner it reads "Needs you";
 * for an assistant it's "Waiting on the owner", with a Follow up button on each task.
 */
export function OwnerTasksPanel({ track, applicationId, application, className = '' }: {
  track: Track; applicationId?: string; application?: Application; className?: string;
}) {
  const { user } = useAuth();
  const owner = user.role === 'owner';
  const { tasks, setTasks } = useOwnerTasks();
  const [apps, setApps] = useState<Application[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => { if (!application) api.applications(track).then(setApps).catch(() => {}); }, [track, application]);
  useEffect(() => { api.sites(track).then(setSites).catch(() => {}); }, [track]);
  const siteOf = (t: OwnerTask) => sites.find((s) => s.id === t.siteId);

  const mine = (tasks ?? []).filter((t) => t.track === track && (!applicationId || t.applicationId === applicationId));
  const open = mine.filter((t) => t.status === 'open');
  const done = mine.filter((t) => t.status === 'done');
  const appOf = (t: OwnerTask) => application ?? apps.find((a) => a.id === t.applicationId);
  const replace = (t: OwnerTask) => setTasks((ts) => (ts ?? []).map((x) => (x.id === t.id ? t : x)));
  const drop = (id: string) => setTasks((ts) => (ts ?? []).filter((x) => x.id !== id));

  if (!tasks) return null;
  const compact = !!applicationId;
  const overdue = open.filter((t) => dueInfo(t.dueAt).text.startsWith('Overdue')).length;

  return (
    <div className={compact ? className : `card p-5 ${open.length ? 'border-amber-400/20' : ''} ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className={`flex items-center gap-2 font-semibold text-white ${compact ? 'text-sm' : ''}`}>
            <UserCheck size={compact ? 15 : 17} className="text-amber-300" />
            {compact ? 'Tasks for the owner' : owner ? 'Needs you' : 'Waiting on the owner'}
            {open.length > 0 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] text-amber-300">{open.length}</span>}
            {overdue > 0 && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300">{overdue} overdue</span>}
          </h2>
          {!compact && <p className="mt-0.5 text-xs text-zinc-500">{owner ? 'AI interviews, assessments and anything else only you can do — logged while applying.' : 'Log anything only the owner can do (AI interviews, assessments…). Follow up until it’s done.'}</p>}
        </div>
        <button className="btn-outline shrink-0 px-3 py-1.5 text-xs" onClick={() => setAdding(true)}><Plus size={14} /> Log task</button>
      </div>

      <div className="space-y-2">
        {open.map((t) => <OwnerTaskRow key={t.id} task={t} application={appOf(t)} site={siteOf(t)} onChanged={replace} onRemoved={() => drop(t.id)} />)}
        {!open.length && <p className="rounded-xl border border-dashed border-white/[0.08] px-3 py-3 text-center text-xs text-zinc-500">{compact ? 'Nothing waiting on the owner for this application.' : 'Nothing waiting — all clear.'}</p>}
        {done.length > 0 && (
          <button className="flex items-center gap-1 pt-1 text-xs text-zinc-500 hover:text-zinc-300" onClick={() => setShowDone(!showDone)}>
            <ChevronDown size={13} className={`transition ${showDone ? 'rotate-180' : ''}`} /> {showDone ? 'Hide' : 'Show'} {done.length} done
          </button>
        )}
        {showDone && done.map((t) => <OwnerTaskRow key={t.id} task={t} application={appOf(t)} site={siteOf(t)} onChanged={replace} onRemoved={() => drop(t.id)} />)}
      </div>

      {adding && <OwnerTaskModal track={track} application={application} onClose={() => setAdding(false)} onSaved={(t) => setTasks((ts) => [...(ts ?? []), t])} />}
    </div>
  );
}
