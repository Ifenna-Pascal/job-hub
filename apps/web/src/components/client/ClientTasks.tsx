import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { ArrowRight, CalendarClock, ExternalLink, Image as ImageIcon, Inbox, Link2, Lock, MessageSquare, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { api, CLIENT_TASK_STATUSES, type Client, type ClientTask, type ClientTaskStatus, type Priority, type TaskImage, type TaskLink } from '../../api';
import { TaskImages } from '../TaskImages';
import { Empty, Field, Modal, PageSkeleton, fmtDate, timeAgo, today, uid, useConfirm, useToast } from '../ui';

export const TASK_STATUS: Record<ClientTaskStatus, { label: string; dot: string; hint: string }> = {
  backlog: { label: 'Backlog', dot: 'bg-zinc-500', hint: 'Planned, not started' },
  todo: { label: 'To do', dot: 'bg-sky-400', hint: 'Ready to pick up' },
  in_progress: { label: 'In progress', dot: 'bg-amber-400', hint: 'Being worked on' },
  in_review: { label: 'In review', dot: 'bg-violet-400', hint: 'Waiting for the team to check' },
  done: { label: 'Done', dot: 'bg-emerald-400', hint: 'Checked and finished' },
};
export const PRIORITY: Record<Priority, { label: string; cls: string; dot: string }> = {
  high: { label: 'High', cls: 'bg-rose-500/10 text-rose-300 ring-rose-400/20', dot: 'bg-rose-400' },
  medium: { label: 'Medium', cls: 'bg-amber-500/10 text-amber-300 ring-amber-400/20', dot: 'bg-amber-400' },
  low: { label: 'Low', cls: 'bg-white/[0.04] text-zinc-400 ring-white/10', dot: 'bg-zinc-500' },
};

/** Priority as a small dot and word. */
export const PriorityTag = ({ p }: { p: Priority }) => (
  <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400"><span className={`h-1.5 w-1.5 rounded-full ${PRIORITY[p].dot}`} />{PRIORITY[p].label}</span>
);

/** The board's columns. The backlog lives on its own page. */
const BOARD = CLIENT_TASK_STATUSES.filter((s) => s !== 'backlog');
const byOrder = (a: ClientTask, b: ClientTask) => a.order - b.order;
const dueCls = (d: string | null, done: boolean) => {
  if (!d || done) return 'text-zinc-500';
  const t = today();
  if (d < t) return 'text-rose-300';
  const soon = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  return d <= soon ? 'text-amber-300' : 'text-zinc-500';
};

/**
 * A Jira-style board (to do → in progress → in review → done), or with mode="backlog" the backlog as its own list.
 * Clients move their tasks up to "In review"; the team marks them done.
 */
export function ClientTasks({ client, isClient, onChanged, mode = 'board' }: { client: Client; isClient: boolean; onChanged: () => void; mode?: 'board' | 'backlog' }) {
  const toast = useToast();
  const [tasks, setTasks] = useState<ClientTask[] | null>(null);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<ClientTaskStatus | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ status: ClientTaskStatus; index: number } | null>(null);

  useEffect(() => { api.clientTasks(client.id).then(setTasks); }, [client.id]);
  const visible = useMemo(() => (tasks ?? []).filter((t) => `${t.title} ${t.description}`.toLowerCase().includes(q.toLowerCase())), [tasks, q]);
  const column = (s: ClientTaskStatus) => visible.filter((t) => t.status === s).sort(byOrder);

  const replace = (t: ClientTask) => setTasks((ts) => ts?.map((x) => (x.id === t.id ? t : x)) ?? null);
  const patch = async (t: ClientTask, p: Partial<ClientTask>) => {
    replace({ ...t, ...p });
    try { replace(await api.updateClientTask(t.id, p)); if (p.status) onChanged(); }
    catch (e) { replace(t); toast((e as Error).message, 'err'); }
  };

  /** Drop a card into a column at a position: its order goes between its new neighbours. */
  const finish = () => {
    const t = tasks?.find((x) => x.id === dragId);
    if (t && drop) {
      if (isClient && (drop.status === 'done' || t.status === 'done')) toast('Move it to In review: your team marks it done', 'err');
      else {
        const col = column(drop.status).filter((x) => x.id !== t.id);
        const before = col[drop.index - 1], after = col[drop.index];
        const order = before && after ? (before.order + after.order) / 2 : before ? before.order + 1 : after ? after.order - 1 : 0;
        if (t.status !== drop.status || t.order !== order) void patch(t, { status: drop.status, order });
      }
    }
    setDragId(null);
    setDrop(null);
  };
  const overCard = (e: DragEvent, status: ClientTaskStatus, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDrop({ status, index: e.clientY > r.top + r.height / 2 ? index + 1 : index });
  };

  if (!tasks) return <PageSkeleton rows={2} />;
  const open = tasks.find((t) => t.id === openId);
  const modals = (
    <>
      {adding && <NewTaskModal clientId={client.id} status={adding} onClose={() => setAdding(null)} onCreated={(t) => { setTasks((ts) => [...(ts ?? []), t]); onChanged(); }} />}
      {open && (
        <TaskModal
          t={open}
          isClient={isClient}
          onClose={() => setOpenId(null)}
          onPatch={(p) => patch(open, p)}
          onReplace={replace}
          onDeleted={() => { setTasks((ts) => ts?.filter((x) => x.id !== open.id) ?? null); setOpenId(null); onChanged(); }}
        />
      )}
    </>
  );

  if (mode === 'backlog') {
    const items = column('backlog');
    const toTop = (t: ClientTask) => { const first = column('todo')[0]; void patch(t, { status: 'todo', order: first ? first.order - 1 : 0 }); };
    return (
      <>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-500">{isClient ? 'Things planned for later. They move to your task board when it’s time.' : 'Ideas and later work. Move a task to the board when it’s time to start.'}</p>
          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
              <input className="input pl-9" placeholder="Search backlog" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {!isClient && <button className="btn-primary shrink-0" onClick={() => setAdding('backlog')}><Plus size={16} /> Add to backlog</button>}
          </div>
        </div>
        {!items.length ? (
          <Empty icon={<Inbox size={22} />} title={q ? 'Nothing matches' : 'Backlog is empty'}>{isClient ? 'Nothing planned for later right now.' : 'Park ideas and later work here, then move them to the board.'}</Empty>
        ) : (
          <div className="space-y-2">
            {items.map((t) => (
              <div key={t.id} onClick={() => setOpenId(t.id)} className="tile group flex cursor-pointer items-center gap-4 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{t.title}</p>
                  {t.description && <p className="mt-0.5 truncate text-xs text-zinc-500">{t.description}</p>}
                </div>
                <div className="hidden shrink-0 items-center gap-4 sm:flex">
                  <PriorityTag p={t.priority} />
                  {t.dueDate && <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><CalendarClock size={12} /> {fmtDate(t.dueDate)}</span>}
                  {t.comments.length > 0 && <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><MessageSquare size={12} /> {t.comments.length}</span>}
                </div>
                <button
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-violet-300 transition hover:bg-violet-500/10 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                  onClick={(e) => { e.stopPropagation(); toTop(t); toast('Moved to To do'); }}
                >
                  Move to To do <ArrowRight size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        {modals}
      </>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">
          {isClient ? 'Drag your tasks along as you work on them. When you finish one, move it to In review and we’ll check it.' : 'Drag cards between columns. Clients can move their tasks up to In review; your team marks them done.'}
        </p>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
            <input className="input pl-9" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!isClient && <button className="btn-primary shrink-0" onClick={() => setAdding('todo')}><Plus size={16} /> New task</button>}
        </div>
      </div>

      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
        {BOARD.map((status) => {
          const items = column(status);
          const locked = isClient && status === 'done';
          return (
            <div
              key={status}
              onDragOver={(e) => { e.preventDefault(); if (drop?.status !== status) setDrop({ status, index: items.length }); }}
              onDrop={(e) => { e.preventDefault(); finish(); }}
              className={`lane flex min-h-80 w-72 shrink-0 flex-col p-2 transition xl:w-auto xl:flex-1 ${drop?.status === status && dragId ? (locked ? '!border-rose-400/30' : '!border-violet-400/40') : ''}`}
            >
              <div className="mb-2 flex items-center justify-between px-1.5 py-1" title={TASK_STATUS[status].hint}>
                <span className="flex items-center gap-2 text-sm font-medium text-zinc-200"><span className={`h-2 w-2 rounded-full ${TASK_STATUS[status].dot}`} />{TASK_STATUS[status].label}{locked && <Lock size={11} className="text-zinc-600" />}</span>
                <span className="rounded-full bg-white/[0.05] px-2 py-px font-mono text-[11px] text-zinc-400">{items.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                {items.map((t, i) => (
                  <div key={t.id}>
                    {drop?.status === status && drop.index === i && dragId && dragId !== t.id && <DropLine />}
                    <TaskCard
                      t={t}
                      dragging={dragId === t.id}
                      draggable={!(isClient && t.status === 'done')}
                      onDragStart={() => setDragId(t.id)}
                      onDragEnd={() => { setDragId(null); setDrop(null); }}
                      onDragOver={(e) => overCard(e, status, i)}
                      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); finish(); }}
                      onOpen={() => setOpenId(t.id)}
                    />
                  </div>
                ))}
                {drop?.status === status && drop.index >= items.length && dragId && <DropLine />}
                {!items.length && !dragId && <p className="py-6 text-center text-xs text-zinc-600">Nothing here</p>}
              </div>
              {!isClient && status !== 'done' && (
                <button className="mt-2 flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs text-zinc-500 transition hover:text-zinc-200" onClick={() => setAdding(status)}><Plus size={13} /> Add</button>
              )}
            </div>
          );
        })}
      </div>

      {modals}
    </>
  );
}

const DropLine = () => <div className="my-0.5 h-0.5 rounded-full bg-violet-400 shadow-[0_0_8px_rgb(167_139_250/0.8)]" />;

function TaskCard({ t, dragging, draggable, onDragStart, onDragEnd, onDragOver, onDrop, onOpen }: {
  t: ClientTask; dragging: boolean; draggable: boolean;
  onDragStart: () => void; onDragEnd: () => void; onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void; onOpen: () => void;
}) {
  const done = t.status === 'done';
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); onDragStart(); }}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onOpen}
      className={`tile px-3.5 py-3 ${draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${dragging ? 'opacity-40' : ''}`}
    >
      <p className={`text-[13.5px] leading-snug font-medium ${done ? 'text-zinc-500 line-through decoration-zinc-600' : 'text-zinc-100'}`}>{t.title}</p>
      {t.description && !done && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500">{t.description}</p>}
      <div className="mt-3 flex items-center gap-3 text-[11px]">
        <PriorityTag p={t.priority} />
        {t.dueDate && <span className={`inline-flex items-center gap-1 ${dueCls(t.dueDate, done)}`}><CalendarClock size={11} /> {fmtDate(t.dueDate)}</span>}
        <span className="ml-auto flex items-center gap-2.5 text-zinc-500">
          {!!t.images?.length && <span className="inline-flex items-center gap-1" title={`${t.images.length} picture${t.images.length > 1 ? 's' : ''}`}><ImageIcon size={11} /> {t.images.length}</span>}
          {t.links.length > 0 && <span className="inline-flex items-center gap-1" title={`${t.links.length} link${t.links.length > 1 ? 's' : ''}`}><Link2 size={11} /> {t.links.length}</span>}
          {t.comments.length > 0 && <span className="inline-flex items-center gap-1"><MessageSquare size={11} /> {t.comments.length}</span>}
        </span>
      </div>
    </div>
  );
}

function NewTaskModal({ clientId, status, onClose, onCreated }: { clientId: string; status: ClientTaskStatus; onClose: () => void; onCreated: (t: ClientTask) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ title: '', description: '', priority: 'medium' as Priority, dueDate: '', status, links: [] as TaskLink[], images: [] as TaskImage[] });
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try { onCreated(await api.addClientTask(clientId, { ...f, dueDate: f.dueDate || null })); toast('Task added'); onClose(); }
    catch (e) { toast((e as Error).message, 'err'); setBusy(false); }
  };
  return (
    <Modal title="New task" onClose={onClose} wide footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.title.trim()} onClick={create}>{busy ? 'Adding…' : 'Add task'}</button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Title" className="sm:col-span-3"><input autoFocus className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Record a 2-minute intro video" onKeyDown={(e) => e.key === 'Enter' && f.title.trim() && create()} /></Field>
        <Field label="Column">
          <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as ClientTaskStatus })}>
            {CLIENT_TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS[s].label}</option>)}
          </select>
        </Field>
        <Field label="Priority">
          <select className="input" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>
            {(['high', 'medium', 'low'] as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
          </select>
        </Field>
        <Field label="Deadline"><input className="input" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
        <Field label="Details" className="sm:col-span-3"><textarea className="input min-h-28 resize-y" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What to do and what “done” looks like" /></Field>
        <div className="sm:col-span-3"><LinksEditor links={f.links} onChange={(links) => setF({ ...f, links })} /></div>
        <div className="sm:col-span-3"><TaskImages editable images={f.images} onChange={(images) => setF((x) => ({ ...x, images }))} /></div>
      </div>
    </Modal>
  );
}

function TaskModal({ t, isClient, onClose, onPatch, onReplace, onDeleted }: {
  t: ClientTask; isClient: boolean; onClose: () => void; onPatch: (p: Partial<ClientTask>) => void; onReplace: (t: ClientTask) => void; onDeleted: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [title, setTitle] = useState(t.title);
  const [desc, setDesc] = useState(t.description);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [links, setLinks] = useState(t.links);
  const saveLinks = (next = links) => {
    const clean = next.filter((l) => l.url.trim());
    if (JSON.stringify(clean) !== JSON.stringify(t.links)) onPatch({ links: clean });
  };
  const saveText = () => {
    if (isClient) return;
    const p: Partial<ClientTask> = {};
    if (title.trim() && title !== t.title) p.title = title.trim();
    if (desc !== t.description) p.description = desc;
    if (Object.keys(p).length) onPatch(p);
  };
  const close = () => { saveText(); if (!isClient) saveLinks(); onClose(); };
  const send = async () => {
    if (!comment.trim()) return;
    setSending(true);
    try { onReplace(await api.commentClientTask(t.id, comment.trim())); setComment(''); }
    catch (e) { toast((e as Error).message, 'err'); }
    finally { setSending(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this task?', message: `“${t.title}” and its comments are removed.`, danger: true }))) return;
    await api.deleteClientTask(t.id);
    onDeleted();
  };

  return (
    <Modal
      title={isClient ? t.title : 'Task'}
      onClose={close}
      wide
      footer={<>{!isClient && <button className="btn-danger mr-auto" onClick={remove}><Trash2 size={14} /> Delete</button>}<button className="btn-primary" onClick={close}>Done</button></>}
    >
      {!isClient && <input className="mb-4 w-full bg-transparent text-lg font-semibold text-white outline-none" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveText} aria-label="Title" />}

      <p className="label">Status</p>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {CLIENT_TASK_STATUSES.map((s) => {
          const locked = isClient && (s === 'done' || t.status === 'done');
          return (
            <button
              key={s}
              disabled={locked && s !== t.status}
              onClick={() => s !== t.status && onPatch({ status: s })}
              title={locked && s === 'done' ? 'Your team marks tasks done after review' : TASK_STATUS[s].hint}
              className={`chip gap-1.5 transition disabled:opacity-40 ${t.status === s ? 'bg-white/[0.08] text-white ring-white/20' : 'bg-transparent text-zinc-500 ring-white/10 hover:text-zinc-200'}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${TASK_STATUS[s].dot}`} /> {TASK_STATUS[s].label}
            </button>
          );
        })}
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <Field label="Priority">
          {isClient ? <span className={`chip ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span> : (
            <select className="input" value={t.priority} onChange={(e) => onPatch({ priority: e.target.value as Priority })}>
              {(['high', 'medium', 'low'] as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
            </select>
          )}
        </Field>
        <Field label="Deadline">
          {isClient ? <p className={`py-1 text-sm ${dueCls(t.dueDate, t.status === 'done')}`}>{t.dueDate ? fmtDate(t.dueDate) : 'No deadline'}</p> : (
            <input className="input" type="date" value={t.dueDate ?? ''} onChange={(e) => onPatch({ dueDate: e.target.value || null })} />
          )}
        </Field>
      </div>

      {isClient && t.links.length > 0 && (
        <div className="mb-5">
          <p className="label">Links</p>
          <div className="grid gap-2 sm:grid-cols-2">{t.links.map((l) => <LinkButton key={l.id} link={l} />)}</div>
        </div>
      )}

      <Field label="Details" className="mb-5">
        {isClient ? (
          <p className="rounded-xl bg-white/[0.03] px-3.5 py-3 text-sm leading-relaxed whitespace-pre-wrap text-zinc-300 ring-1 ring-white/[0.06]">{t.description ? <Linkified text={t.description} /> : 'No details.'}</p>
        ) : (
          <textarea className="input min-h-28 resize-y leading-relaxed" value={desc} onChange={(e) => setDesc(e.target.value)} onBlur={saveText} placeholder="What to do and what “done” looks like" />
        )}
      </Field>

      {!isClient && <div className="mb-5"><LinksEditor links={links} onChange={setLinks} onCommit={saveLinks} /></div>}

      {(!isClient || !!t.images?.length) && <div className="mb-5"><TaskImages editable={!isClient} images={t.images ?? []} onChange={(images) => onPatch({ images })} /></div>}

      <p className="label flex items-center gap-1.5"><MessageSquare size={13} /> Comments</p>
      <div className="mb-3 space-y-2">
        {t.comments.map((c) => (
          <div key={c.id} className="rounded-xl bg-white/[0.03] px-3.5 py-2.5 ring-1 ring-white/[0.05]">
            <p className="text-xs text-zinc-500"><span className="font-medium text-zinc-300">{c.by}</span> · {timeAgo(c.at)}</p>
            <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-zinc-200">{c.text}</p>
          </div>
        ))}
        {!t.comments.length && <p className="text-sm text-zinc-500">No comments yet. Ask a question or leave an update.</p>}
      </div>
      <div className="mb-5 flex gap-2">
        <textarea className="input min-h-11 flex-1 resize-y text-sm" rows={1} placeholder="Write a comment…" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send(); }} />
        <button className="btn-outline self-end" disabled={sending || !comment.trim()} onClick={send} aria-label="Send comment"><Send size={14} /></button>
      </div>

      <p className="label">History</p>
      <ol className="relative ml-1.5 space-y-2 border-l border-white/[0.08] pl-4">
        {[...t.history].reverse().map((h, i) => (
          <li key={i} className="relative text-sm">
            <span className={`absolute top-1.5 -left-[21px] h-2 w-2 rounded-full ring-4 ring-panel ${TASK_STATUS[h.status].dot}`} />
            <span className="text-zinc-200">{TASK_STATUS[h.status].label}</span>
            <span className="text-zinc-500"> · {fmtDate(h.at)} · {h.by}</span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

/** A link the client can click: opens in a new tab. */
export function LinkButton({ link }: { link: TaskLink }) {
  return (
    <a href={link.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="tile group flex items-center gap-3 px-3.5 py-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-violet-500/10 text-violet-300"><ExternalLink size={15} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-zinc-100 group-hover:text-violet-200">{link.label}</span>
        <span className="block truncate text-[11px] text-zinc-500">{hostOf(link.url)}</span>
      </span>
    </a>
  );
}

/** Plain text with any web addresses in it made clickable. */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g);
  return <>{parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer" className="break-all text-violet-300 underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200">{p}</a> : p))}</>;
}

/** Optional links on a task: a label and an address per row. */
function LinksEditor({ links, onChange, onCommit }: { links: TaskLink[]; onChange: (l: TaskLink[]) => void; onCommit?: (l: TaskLink[]) => void }) {
  const set = (i: number, p: Partial<TaskLink>) => onChange(links.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <div>
      <p className="label flex items-center gap-1.5"><Link2 size={13} /> Links <span className="tracking-normal normal-case text-zinc-600">(optional)</span></p>
      <div className="space-y-2">
        {links.map((l, i) => (
          <div key={l.id} className="flex gap-2">
            <input className="input w-36 shrink-0 sm:w-44" placeholder="Label, e.g. Book interview" value={l.label} onChange={(e) => set(i, { label: e.target.value })} onBlur={() => onCommit?.(links)} />
            <input className="input min-w-0 flex-1 font-mono text-xs" placeholder="https://" value={l.url} onChange={(e) => set(i, { url: e.target.value })} onBlur={() => onCommit?.(links)} />
            <button type="button" className="btn-ghost shrink-0 px-2 hover:text-rose-300" aria-label="Remove link" onClick={() => { const next = links.filter((_, j) => j !== i); onChange(next); onCommit?.(next); }}><X size={14} /></button>
          </div>
        ))}
      </div>
      <button type="button" className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-xs text-violet-300 hover:text-violet-200" onClick={() => onChange([...links, { id: uid(), label: '', url: '' }])}><Plus size={13} /> Add link</button>
    </div>
  );
}
