import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarCheck, Image as ImageIcon, Check, CornerDownRight, Flag, GripVertical, ListChecks, Pencil, Plus, RotateCcw, Target, Trash2, X } from 'lucide-react';
import { api, type ChecklistItem, type Planner as PlannerData, type PlannerTask, type Site, type TaskCategory, type WeekGoal } from '../api';
import { useAuth } from '../auth';
import { OwnerTasksPanel } from '../components/OwnerTasks';
import { TaskImages } from '../components/TaskImages';
import { Modal, PageHeader, SaveBadge, TrackEyebrow, uid, useAutosave, useToast, useTrack, PageSkeleton, useConfirm } from '../components/ui';

export const CATEGORY_META: Record<TaskCategory, { label: string; cls: string; dot: string }> = {
  routine: { label: 'Daily', cls: 'bg-white/[0.05] text-zinc-300 ring-white/10', dot: 'bg-zinc-400' },
  apply: { label: 'Apply', cls: 'bg-violet-500/10 text-violet-200 ring-violet-400/20', dot: 'bg-violet-400' },
  scout: { label: 'Scout', cls: 'bg-cyan-500/10 text-cyan-200 ring-cyan-400/20', dot: 'bg-cyan-400' },
  profile: { label: 'Profile', cls: 'bg-sky-500/10 text-sky-200 ring-sky-400/20', dot: 'bg-sky-400' },
  assessment: { label: 'Assessment', cls: 'bg-amber-500/10 text-amber-200 ring-amber-400/20', dot: 'bg-amber-400' },
  followup: { label: 'Follow-up', cls: 'bg-pink-500/10 text-pink-200 ring-pink-400/20', dot: 'bg-pink-400' },
  learn: { label: 'Practice', cls: 'bg-emerald-500/10 text-emerald-200 ring-emerald-400/20', dot: 'bg-emerald-400' },
  admin: { label: 'Admin', cls: 'bg-white/[0.05] text-zinc-300 ring-white/10', dot: 'bg-zinc-400' },
  review: { label: 'Review', cls: 'bg-indigo-500/10 text-indigo-200 ring-indigo-400/20', dot: 'bg-indigo-400' },
  rest: { label: 'Rest', cls: 'bg-emerald-500/10 text-emerald-200 ring-emerald-400/20', dot: 'bg-emerald-400' },
};

/* ---------- dates (all plain YYYY-MM-DD, no timezones) ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k: string, n: number) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
const mondayOf = (k: string) => addDays(k, -((fromKey(k).getDay() + 6) % 7));
const todayKey = () => toKey(new Date());
const endOfMonth = (k: string) => { const d = fromKey(k); return toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const fmt = (k: string, o: Intl.DateTimeFormatOptions) => fromKey(k).toLocaleDateString(undefined, o);

type Plan = { tasks: PlannerTask[]; goals: WeekGoal[] };
type Drop = { date: string; index: number } | null;

/** A day's tasks: open ones first in their own order, ticked ones sink to the bottom. */
const byDisplay = (a: PlannerTask, b: PlannerTask) => Number(a.done) - Number(b.done) || a.order - b.order;

export default function Planner() {
  const track = useTrack();
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [week, setWeek] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    setPlan(null); setWeek(null);
    api.planner(track).then((p: PlannerData) => setPlan({ tasks: p.tasks, goals: p.goals }));
    api.sites(track).then(setSites);
  }, [track]);
  const status = useAutosave(plan, (p) => api.savePlanner(track, p));

  // Plan range: the existing tasks' dates, or today → end of month for an empty plan.
  const range = useMemo(() => {
    const dates = (plan?.tasks ?? []).map((t) => t.date).sort();
    const today = todayKey();
    return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : { from: today, to: endOfMonth(today) };
  }, [plan]);

  const weeks = useMemo(() => {
    const out: string[] = [];
    for (let w = mondayOf(range.from); w <= range.to; w = addDays(w, 7)) out.push(w);
    for (const g of plan?.goals ?? []) if (!out.includes(g.week)) out.push(g.week);
    return out.sort();
  }, [range, plan]);

  useEffect(() => {
    if (!plan || week) return;
    const thisWeek = mondayOf(todayKey());
    setWeek(weeks.includes(thisWeek) ? thisWeek : weeks[0]);
  }, [plan, weeks, week]);

  if (!plan || !week) return <PageSkeleton />;

  const days = [0, 1, 2, 3, 4, 5].map((i) => addDays(week, i)).filter((d) => d >= range.from && d <= range.to);
  const tasksOn = (d: string) => plan.tasks.filter((t) => t.date === d).sort(byDisplay);
  const inWeek = (w: string) => plan.tasks.filter((t) => mondayOf(t.date) === w);
  const openTask = plan.tasks.find((t) => t.id === openId);
  const total = plan.tasks.length;
  const done = plan.tasks.filter((t) => t.done).length;

  /* ---------- mutations ---------- */
  const setTasks = (fn: (t: PlannerTask[]) => PlannerTask[]) => setPlan((p) => p && { ...p, tasks: fn(p.tasks) });
  const setGoals = (fn: (g: WeekGoal[]) => WeekGoal[]) => setPlan((p) => p && { ...p, goals: fn(p.goals) });
  const patchTask = (id: string, patch: Partial<PlannerTask>) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const removeTask = (id: string) => setTasks((ts) => ts.filter((t) => t.id !== id));
  const addTask = (date: string, title: string) =>
    setTasks((ts) => [...ts, {
      id: uid(), date, title, notes: '', category: 'admin', siteId: null, link: '', done: false, order: ts.filter((t) => t.date === date).length,
      checklist: [{ id: uid(), text: 'Task finished as described', done: false }],
    }]);

  /** Move a task to a day at a position, renumbering both days. */
  const moveTask = (id: string, date: string, index: number) =>
    setTasks((ts) => {
      const moving = ts.find((t) => t.id === id);
      if (!moving) return ts;
      const target = ts.filter((t) => t.date === date && t.id !== id).sort(byDisplay);
      target.splice(Math.min(index, target.length), 0, { ...moving, date });
      const order = new Map(target.map((t, i) => [t.id, i]));
      const source = ts.filter((t) => t.date === moving.date && t.id !== id && moving.date !== date).sort(byDisplay);
      source.forEach((t, i) => order.set(t.id, i));
      return ts.map((t) => (t.id === id ? { ...t, date, order: order.get(id)! } : order.has(t.id) ? { ...t, order: order.get(t.id)! } : t));
    });

  const reset = async () => {
    if (!(await confirm({ title: 'Start a fresh plan?', message: 'This replaces the whole plan with a new starter plan from today to the end of the month. Your edits and ticks will be lost.', confirmLabel: 'Replace plan', danger: true }))) return;
    const p = await api.resetPlanner(track);
    setPlan({ tasks: p.tasks, goals: p.goals });
    setWeek(null);
    toast('Starter plan created');
  };

  const weekLabel = (w: string, i: number) => {
    const ds = [0, 1, 2, 3, 4, 5].map((n) => addDays(w, n)).filter((d) => d >= range.from && d <= range.to);
    const a = ds[0] ?? w, b = ds[ds.length - 1] ?? addDays(w, 5);
    return { title: `Week ${i + 1}`, dates: `${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: a.slice(5, 7) === b.slice(5, 7) ? undefined : 'short' })}` };
  };

  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Task Planner"
        subtitle={`${fmt(range.from, { day: 'numeric', month: 'short' })} – ${fmt(range.to, { day: 'numeric', month: 'short' })} · Monday to Saturday · drag tasks to reorder or move them to another day`}
        actions={
          <div className="flex items-center gap-2">
            <SaveBadge status={status} />
            <button className="btn-outline" onClick={() => setWeek(mondayOf(todayKey()))} disabled={!weeks.includes(mondayOf(todayKey()))}><CalendarCheck size={15} /> This week</button>
            {user.role === 'owner' && <button className="btn-ghost" onClick={reset} title="Start over with a fresh starter plan"><RotateCcw size={15} /> Reset</button>}
          </div>
        }
      />

      <OwnerTasksPanel track={track} className="mb-5" />

      {/* overall progress */}
      <div className="card mb-5 p-5">
        <div className="mb-2.5 flex items-baseline justify-between">
          <p className="text-sm text-zinc-300"><span className="font-mono text-lg font-medium text-white">{done}</span> of {total} tasks done this month</p>
          <span className="font-mono text-sm text-zinc-400">{total ? Math.round((done / total) * 100) : 0}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
      </div>

      {/* week switcher */}
      <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {weeks.map((w, i) => {
          const ts = inWeek(w);
          const d = ts.filter((t) => t.done).length;
          const { title, dates } = weekLabel(w, i);
          const active = w === week;
          const current = w === mondayOf(todayKey());
          return (
            <button
              key={w}
              onClick={() => setWeek(w)}
              className={`min-w-36 shrink-0 rounded-xl border px-3.5 py-2.5 text-left transition ${active ? 'border-violet-400/40 bg-violet-500/10' : 'border-white/[0.07] bg-white/[0.02] hover:border-white/[0.14]'}`}
            >
              <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">{title}{current && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="This week" />}</p>
              <p className="text-xs text-zinc-500">{dates}</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-violet-400" style={{ width: `${ts.length ? (d / ts.length) * 100 : 0}%` }} /></div>
            </button>
          );
        })}
      </div>

      <WeekGoals
        week={week}
        goals={plan.goals.filter((g) => g.week === week)}
        onAdd={(text) => setGoals((gs) => [...gs, { id: uid(), week, text, done: false }])}
        onPatch={(id, p) => setGoals((gs) => gs.map((g) => (g.id === id ? { ...g, ...p } : g)))}
        onRemove={(id) => setGoals((gs) => gs.filter((g) => g.id !== id))}
      />

      <DayGrid days={days} tasksOn={tasksOn} sites={sites} onPatch={patchTask} onRemove={user.role === 'owner' ? removeTask : undefined} onAdd={addTask} onMove={moveTask} onOpen={setOpenId} />

      {openTask && <TaskModal task={openTask} site={sites.find((s) => s.id === openTask.siteId)} onPatch={(p) => patchTask(openTask.id, p)} onClose={() => setOpenId(null)} />}
    </>
  );
}

/* ---------- week goals ---------- */

function WeekGoals({ goals, onAdd, onPatch, onRemove }: { week: string; goals: WeekGoal[]; onAdd: (t: string) => void; onPatch: (id: string, p: Partial<WeekGoal>) => void; onRemove: (id: string) => void }) {
  const [text, setText] = useState('');
  return (
    <div className="card relative mb-5 overflow-hidden p-5">
      <div className="pointer-events-none absolute -top-20 -right-20 h-48 w-48 rounded-full bg-violet-600/15 blur-3xl" />
      <h2 className="relative mb-3 flex items-center gap-2 text-[15px] font-semibold text-zinc-100"><Target size={16} className="text-violet-300" /> By the end of this week</h2>
      <div className="relative space-y-1.5">
        {goals.map((g) => (
          <div key={g.id} className="group flex items-center gap-3 rounded-lg px-1 py-1">
            <CheckBox checked={g.done} onChange={(v) => onPatch(g.id, { done: v })} />
            <input
              className={`min-w-0 flex-1 bg-transparent text-sm outline-none ${g.done ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}
              value={g.text}
              onChange={(e) => onPatch(g.id, { text: e.target.value })}
              aria-label="Week goal"
            />
            <button className="text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={() => onRemove(g.id)} aria-label="Remove goal"><X size={14} /></button>
          </div>
        ))}
        <form className="flex items-center gap-3 px-1 pt-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim()); setText(''); } }}>
          <Flag size={15} className="shrink-0 text-zinc-600" />
          <input className="min-w-0 flex-1 bg-transparent text-sm text-zinc-300 outline-none placeholder:text-zinc-600" placeholder="Add a goal for this week…" value={text} onChange={(e) => setText(e.target.value)} />
        </form>
      </div>
    </div>
  );
}

/* ---------- days + drag and drop ---------- */

function DayGrid({ days, tasksOn, sites, onPatch, onRemove, onAdd, onMove, onOpen }: {
  days: string[];
  tasksOn: (d: string) => PlannerTask[];
  sites: Site[];
  onPatch: (id: string, p: Partial<PlannerTask>) => void;
  /** Only the owner can delete tasks; undefined hides the delete button. */
  onRemove?: (id: string) => void;
  onAdd: (date: string, title: string) => void;
  onMove: (id: string, date: string, index: number) => void;
  onOpen: (id: string) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const today = todayKey();

  const overTask = (e: DragEvent, date: string, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDrop({ date, index: e.clientY > r.top + r.height / 2 ? index + 1 : index });
  };
  const finish = () => { if (dragId && drop) onMove(dragId, drop.date, drop.index); setDragId(null); setDrop(null); };

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {days.map((date) => {
        const tasks = tasksOn(date);
        const isToday = date === today;
        const past = date < today;
        const d = tasks.filter((t) => t.done).length;
        return (
          <div
            key={date}
            onDragOver={(e) => { e.preventDefault(); if (drop?.date !== date) setDrop({ date, index: tasks.length }); }}
            onDrop={(e) => { e.preventDefault(); finish(); }}
            className={`card flex flex-col p-4 transition ${isToday ? 'border-violet-400/40 shadow-[0_0_0_1px_rgb(167_139_250/0.25),0_20px_60px_-30px_rgb(139_92_246/0.6)]' : ''} ${drop?.date === date && dragId ? 'bg-violet-500/[0.04]' : ''}`}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className={`text-sm font-semibold ${past && !isToday ? 'text-zinc-400' : 'text-zinc-100'}`}>{fmt(date, { weekday: 'long' })}</p>
                <p className="text-xs text-zinc-500">{fmt(date, { day: 'numeric', month: 'long' })}</p>
              </div>
              <div className="flex items-center gap-2">
                {isToday && <span className="chip bg-violet-500/15 text-violet-200 ring-violet-400/30">Today</span>}
                {tasks.length > 0 && <span className={`font-mono text-xs ${d === tasks.length ? 'text-emerald-300' : 'text-zinc-500'}`}>{d}/{tasks.length}</span>}
              </div>
            </div>

            <div className="flex-1 space-y-1.5">
              {tasks.map((t, i) => (
                <div key={t.id}>
                  {drop?.date === date && drop.index === i && dragId && dragId !== t.id && <DropLine />}
                  <TaskRow
                    task={t}
                    sites={sites}
                    dragging={dragId === t.id}
                    onDragStart={() => setDragId(t.id)}
                    onDragEnd={() => { setDragId(null); setDrop(null); }}
                    onDragOver={(e) => overTask(e, date, i)}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); finish(); }}
                    onPatch={(p) => onPatch(t.id, p)}
                    onMoveDate={(nd) => onMove(t.id, nd, 999)}
                    onRemove={onRemove && (() => onRemove(t.id))}
                    onOpen={() => onOpen(t.id)}
                  />
                </div>
              ))}
              {drop?.date === date && drop.index >= tasks.length && dragId && <DropLine />}
              {!tasks.length && !dragId && <p className="py-3 text-center text-xs text-zinc-600">No tasks — add one below</p>}
            </div>

            <AddTask onAdd={(title) => onAdd(date, title)} />
          </div>
        );
      })}
    </div>
  );
}

const DropLine = () => <div className="my-0.5 h-0.5 rounded-full bg-violet-400 shadow-[0_0_8px_rgb(167_139_250/0.8)]" />;

function CheckBox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border transition ${checked ? 'border-emerald-400 bg-emerald-500 text-[#fff]' : 'border-white/20 hover:border-white/40'}`}
    >
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

function TaskRow({ task, sites, dragging, onDragStart, onDragEnd, onDragOver, onDrop, onPatch, onMoveDate, onRemove, onOpen }: {
  task: PlannerTask; sites: Site[]; dragging: boolean;
  onDragStart: () => void; onDragEnd: () => void; onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void;
  onPatch: (p: Partial<PlannerTask>) => void; onMoveDate: (d: string) => void; onRemove?: () => void; onOpen: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task);
  const meta = CATEGORY_META[task.category] ?? CATEGORY_META.admin;
  const site = sites.find((s) => s.id === task.siteId);

  const save = () => {
    if (!draft.title.trim()) return;
    const { date, ...rest } = draft;
    onPatch({ ...rest, title: draft.title.trim() });
    if (date !== task.date) onMoveDate(date);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="space-y-2 rounded-xl border border-violet-400/30 bg-black/30 p-2.5">
        <textarea autoFocus className="input min-h-16 resize-y text-sm" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } if (e.key === 'Escape') setEditing(false); }} />
        <textarea className="input min-h-12 resize-y text-xs" placeholder="Notes (optional)" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <select className="input py-1.5 text-xs" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as TaskCategory })} aria-label="Type">
            {Object.entries(CATEGORY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <input className="input py-1.5 text-xs" type="date" value={draft.date} onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })} aria-label="Day" />
          <select className="input col-span-2 py-1.5 text-xs" value={draft.siteId ?? ''} onChange={(e) => setDraft({ ...draft, siteId: e.target.value || null })} aria-label="Job site">
            <option value="">No job site</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}{s.region === 'nigerian' ? ' 🇳🇬' : ''}</option>)}
          </select>
        </div>
        <div className="flex justify-end gap-1.5">
          <button className="btn-ghost py-1 text-xs" onClick={() => setEditing(false)}>Cancel</button>
          <button className="btn-primary py-1 text-xs" onClick={save}>Save</button>
        </div>
      </div>
    );
  }

  return (
    <div
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); onDragStart(); }}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`tile group flex items-start gap-2 px-2 py-2.5 ${task.done ? 'opacity-70' : ''} ${dragging ? '!opacity-40' : ''}`}
    >
      <GripVertical size={14} className="mt-0.5 shrink-0 cursor-grab text-zinc-600 active:cursor-grabbing" />
      <div className="mt-px">
        {/* Ticking a task with unticked definition-of-done items opens it instead. */}
        <CheckBox checked={task.done} onChange={(v) => (v && !checklistDone(task) ? onOpen() : onPatch({ done: v }))} />
      </div>
      <div className="min-w-0 flex-1 cursor-pointer" onClick={onOpen}>
        <p className={`text-[13px] leading-snug ${task.done ? 'text-zinc-500 line-through decoration-zinc-600' : 'text-zinc-100'}`}>{task.title}</p>
        {task.notes && !task.done && <p className="mt-0.5 text-xs leading-snug text-zinc-500">{task.notes}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400"><span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />{meta.label}</span>
          {!!task.checklist?.length && <ChecklistChip items={task.checklist} />}
          {!!task.images?.length && <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><ImageIcon size={11} /> {task.images.length}</span>}
          {task.carriedFrom && !task.done && <CarriedChip from={task.carriedFrom} date={task.date} />}
          {site && <span className="text-[11px] text-zinc-500">{site.name}</span>}
          {task.link && <Link to={task.link} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-0.5 text-[11px] text-zinc-500 hover:text-violet-300">Open <ArrowUpRight size={11} /></Link>}
        </div>
      </div>
      <div className="flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        <button className="rounded-md p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200" onClick={() => { setDraft(task); setEditing(true); }} aria-label="Edit task"><Pencil size={12} /></button>
        {onRemove && <button className="rounded-md p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-rose-300" onClick={onRemove} aria-label="Delete task"><Trash2 size={12} /></button>}
      </div>
    </div>
  );
}

function AddTask({ onAdd }: { onAdd: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  if (!open) {
    return <button className="mt-3 flex items-center gap-1.5 rounded-lg px-1 py-1 text-xs text-zinc-500 transition hover:text-zinc-200" onClick={() => setOpen(true)}><Plus size={13} /> Add task</button>;
  }
  return (
    <form className="mt-3 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim()); setText(''); } }}>
      <input autoFocus className="input py-1.5 text-sm" placeholder="What needs doing?" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} onBlur={() => !text && setOpen(false)} />
      <button className="btn-primary px-2.5 py-1.5" aria-label="Add"><Plus size={14} /></button>
    </form>
  );
}

/* ---------- definition of done ---------- */

const checklistDone = (t: PlannerTask) => (t.checklist ?? []).every((c) => c.done);
const daysBetween = (a: string, b: string) => Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 864e5);

function ChecklistChip({ items }: { items: ChecklistItem[] }) {
  const n = items.filter((c) => c.done).length;
  const all = n === items.length;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] ${all ? 'text-emerald-300' : n ? 'text-zinc-300' : 'text-zinc-500'}`} title="Definition of done">
      <ListChecks size={11} /> {n}/{items.length}
    </span>
  );
}

function CarriedChip({ from, date }: { from: string; date: string }) {
  const n = daysBetween(from, date);
  return (
    <span className="chip bg-amber-500/10 px-1.5 py-0 text-[10.5px] text-amber-200 ring-amber-400/25" title={`First planned for ${fmt(from, { weekday: 'long', day: 'numeric', month: 'long' })}`}>
      <CornerDownRight size={10} /> Carried over{n > 1 ? ` · ${n} days` : ''}
    </span>
  );
}

/** A task opened up: details, and its definition of done to tick off. Done only when every item is ticked. */
function TaskModal({ task, site, onPatch, onClose }: { task: PlannerTask; site?: Site; onPatch: (p: Partial<PlannerTask>) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const items = task.checklist ?? [];
  const n = items.filter((c) => c.done).length;
  const all = n === items.length;
  const meta = CATEGORY_META[task.category] ?? CATEGORY_META.admin;
  // Ticking the last item finishes the task; unticking any item reopens it.
  const setItems = (next: ChecklistItem[]) => onPatch({ checklist: next, done: next.length > 0 && next.every((c) => c.done) });
  const toggle = (id: string, done: boolean) => setItems(items.map((c) => (c.id === id ? { ...c, done } : c)));

  return (
    <Modal
      title={task.title}
      onClose={onClose}
      wide
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <p className="text-xs text-zinc-500">{task.done ? 'Done. Untick an item to reopen it.' : all ? 'Everything is ticked.' : `Tick all ${items.length} items to finish this task.`}</p>
          {task.done ? (
            <button className="btn-outline" onClick={() => onPatch({ done: false })}><RotateCcw size={14} /> Reopen</button>
          ) : (
            <button className="btn-primary" disabled={!all} onClick={() => { onPatch({ done: true }); onClose(); }}><Check size={15} /> Mark as done</button>
          )}
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
        <span className={`chip ${meta.cls}`}>{meta.label}</span>
        <span>{fmt(task.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        {task.carriedFrom && <CarriedChip from={task.carriedFrom} date={task.date} />}
        {site && <span>· {site.name}</span>}
        {task.link && <Link to={task.link} onClick={onClose} className="inline-flex items-center gap-0.5 text-violet-300 hover:text-violet-200">Open <ArrowUpRight size={12} /></Link>}
      </div>
      {task.notes && <p className="mb-5 rounded-xl bg-white/[0.03] px-3.5 py-3 text-sm leading-relaxed text-zinc-300 ring-1 ring-white/[0.06]">{task.notes}</p>}

      <div className="mb-2 flex items-center justify-between">
        <p className="label mb-0 flex items-center gap-1.5"><ListChecks size={13} /> Definition of done</p>
        <span className={`font-mono text-xs ${all && items.length ? 'text-emerald-300' : 'text-zinc-500'}`}>{n}/{items.length}</span>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-300" style={{ width: `${items.length ? (n / items.length) * 100 : 0}%` }} />
      </div>
      <div className="space-y-1">
        {items.map((c) => (
          <div key={c.id} className={`group flex items-center gap-3 rounded-lg px-2 py-1.5 transition ${c.done ? 'bg-emerald-500/[0.04]' : 'hover:bg-white/[0.03]'}`}>
            <CheckBox checked={c.done} onChange={(v) => toggle(c.id, v)} />
            <input
              className={`min-w-0 flex-1 bg-transparent text-sm outline-none ${c.done ? 'text-zinc-500 line-through decoration-zinc-600' : 'text-zinc-100'}`}
              value={c.text}
              onChange={(e) => setItems(items.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))}
              aria-label="Definition of done item"
            />
            <button className="text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={() => setItems(items.filter((x) => x.id !== c.id))} aria-label="Remove item"><X size={14} /></button>
          </div>
        ))}
        {!items.length && <p className="px-2 py-2 text-sm text-zinc-500">No items yet. Add what has to be true for this task to count as done.</p>}
        <form className="flex items-center gap-3 px-2 pt-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { setItems([...items, { id: uid(), text: text.trim(), done: false }]); setText(''); } }}>
          <Plus size={15} className="shrink-0 text-zinc-600" />
          <input className="min-w-0 flex-1 bg-transparent text-sm text-zinc-300 outline-none placeholder:text-zinc-600" placeholder="Add an item…" value={text} onChange={(e) => setText(e.target.value)} />
        </form>
      </div>

      <div className="mt-6"><TaskImages editable images={task.images ?? []} onChange={(images) => onPatch({ images })} /></div>
    </Modal>
  );
}
