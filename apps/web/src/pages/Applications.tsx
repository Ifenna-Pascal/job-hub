import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CalendarClock, ExternalLink, FileText, KanbanSquare, List, MessagesSquare, PenLine, Plus, Search, Trash2, UserCheck, UserRound } from 'lucide-react';
import { api, STAGES, type Application, type ClientAppRow, type CvFile, type PrepSummary, type Site, type Stage } from '../api';
import { Empty, Field, Modal, PageHeader, STAGE_META, Tabs, TrackEyebrow, fmtDate, trackPath, timeAgo, today, useToast, useTrack, PageSkeleton, useConfirm } from '../components/ui';
import { DraftModal, LogApplicationModal } from '../components/dialogs';
import { OwnerTasksPanel, useOwnerTasks } from '../components/OwnerTasks';

const BOARD: Stage[] = ['applied', 'assessment', 'interview', 'offer'];
/** Stages that get an interview prep page. */
const PREP: Stage[] = ['assessment', 'interview'];
const isDue = (a: Pick<Application, 'followUpAt' | 'stage'>) => !!a.followUpAt && a.followUpAt <= today() && BOARD.slice(0, 3).includes(a.stage);

export default function Applications() {
  const track = useTrack();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [apps, setApps] = useState<Application[] | null>(null);
  const [clientApps, setClientApps] = useState<ClientAppRow[]>([]);
  const [who, setWho] = useState<'all' | 'mine' | 'clients'>('all');
  const [cvs, setCvs] = useState<CvFile[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [view, setView] = useState<'board' | 'list'>('board');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [open, setOpen] = useState<Application | null>(null);
  const [dragOver, setDragOver] = useState<Stage | null>(null);
  const ownerTasks = useOwnerTasks();
  const [preps, setPreps] = useState<Record<string, PrepSummary>>({});
  const loadPreps = () => api.preps(track).then((l) => setPreps(Object.fromEntries(l.map((p) => [p.application.id, p])))).catch(() => {});
  /** Open "only the owner can do this" tasks per application. */
  const needs = (id: string) => (ownerTasks.tasks ?? []).filter((t) => t.applicationId === id && t.status === 'open').length;

  useEffect(() => {
    setApps(null);
    api.applications(track).then(setApps);
    api.trackClientApps(track).then(setClientApps).catch(() => setClientApps([]));
    api.bank(track).then((b) => setCvs(b.cvs));
    api.sites(track).then(setSites);
    void loadPreps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track]);

  const filtered = useMemo(
    () => (apps ?? []).filter((a) => `${a.title} ${a.company}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)),
    [apps, q],
  );
  const forClients = useMemo(
    () => (who === 'mine' ? [] : clientApps).filter((a) => `${a.title} ${a.company} ${a.clientName}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)),
    [clientApps, q, who],
  );
  const mineShown = who === 'clients' ? [] : filtered;
  const due = [...(apps ?? []).filter(isDue).map((a) => a.title), ...clientApps.filter(isDue).map((a) => `${a.title} (${a.clientName})`)];
  const openClientApp = (a: ClientAppRow) => navigate(`/clients/${a.clientId}/applications?app=${a.id}`);
  const moveClientApp = async (a: ClientAppRow, stage: Stage) => {
    try {
      const next = await api.updateClientApp(a.id, { stage });
      setClientApps((l) => l.map((x) => (x.id === a.id ? { ...next, clientName: a.clientName } : x)));
      toast(`Moved to ${STAGE_META[stage].label} (${a.clientName})`);
    } catch (e) { toast((e as Error).message, 'err'); }
  };

  const update = async (a: Application, patch: Partial<Application>) => {
    const next = await api.updateApplication(a.id, patch);
    setApps((list) => list?.map((x) => (x.id === a.id ? next : x)) ?? null);
    setOpen((o) => (o?.id === a.id ? next : o));
    if (patch.stage) {
      const prep = PREP.includes(patch.stage);
      toast(`Moved to ${STAGE_META[patch.stage].label}${prep ? ' · prep page ready' : ''}`);
      if (prep) void loadPreps();
    }
  };
  const remove = async (a: Application) => {
    if (!(await confirm({ title: 'Delete this application?', message: <>“{a.title}” at {a.company || 'this company'} and its notes will be removed.</>, danger: true }))) return;
    await api.deleteApplication(a.id);
    setApps((list) => list?.filter((x) => x.id !== a.id) ?? null);
    setOpen(null);
  };

  const isClosed = (a: { stage: Stage }) => a.stage === 'rejected' || a.stage === 'withdrawn';
  const closed = mineShown.filter(isClosed);
  const closedClients = forClients.filter(isClosed);

  if (!apps) return <PageSkeleton />;
  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Applications"
        subtitle="Every application, from applied to offer — with follow-up reminders."
        actions={
          <>
            <button className="btn-outline" onClick={() => setDrafting(true)}><PenLine size={15} /> Writing assistant</button>
            <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Add application</button>
          </>
        }
      />

      {due.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-100">
          <Bell size={16} className="text-amber-300" />
          <span><b>{due.length}</b> follow-up{due.length > 1 ? 's' : ''} due: {due.slice(0, 3).join(', ')}{due.length > 3 ? '…' : ''}</span>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={view} onChange={setView} items={[{ id: 'board', label: <><KanbanSquare size={14} /> Board</> }, { id: 'list', label: <><List size={14} /> List</> }]} />
          {clientApps.length > 0 && (
            <Tabs value={who} onChange={setWho} items={[
              { id: 'all', label: 'Everyone', count: apps.length + clientApps.length },
              { id: 'mine', label: 'Mine', count: apps.length },
              { id: 'clients', label: 'For clients', count: clientApps.length },
            ]} />
          )}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
          <input className="input pl-9" placeholder="Search applications" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {!apps.length && !clientApps.length ? (
        <Empty icon={<KanbanSquare size={22} />} title="No applications yet">Log one from Job Scout (✓ on a job) or add one manually.</Empty>
      ) : view === 'board' ? (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {BOARD.map((stage) => {
              const items = mineShown.filter((a) => a.stage === stage);
              const clientItems = forClients.filter((a) => a.stage === stage);
              return (
                <div
                  key={stage}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(stage); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(null);
                    const id = e.dataTransfer.getData('text/plain');
                    const a = apps?.find((x) => x.id === id);
                    if (a && a.stage !== stage) update(a, { stage });
                    const c = clientApps.find((x) => `client:${x.id}` === id);
                    if (c && c.stage !== stage) void moveClientApp(c, stage);
                  }}
                  className={`lane flex min-h-64 flex-col p-2 transition ${dragOver === stage ? '!border-violet-400/40' : ''}`}
                >
                  <div className="mb-2 flex items-center justify-between px-1.5 py-1">
                    <span className="flex items-center gap-2 text-sm font-medium text-zinc-200"><span className={`h-2 w-2 rounded-full ${STAGE_META[stage].dot}`} />{STAGE_META[stage].label}</span>
                    <span className="rounded-full bg-white/[0.05] px-2 py-px font-mono text-[11px] text-zinc-400">{items.length + clientItems.length}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5">
                    {[...items.map((a) => ({ at: a.appliedAt, el: <AppCard key={a.id} a={a} needs={needs(a.id)} prep={preps[a.id]} onOpen={() => setOpen(a)} /> })),
                      ...clientItems.map((a) => ({ at: a.appliedAt, el: <ClientAppCard key={a.id} a={a} onOpen={() => openClientApp(a)} /> }))]
                      .sort((x, y) => y.at.localeCompare(x.at)).map((x) => x.el)}
                  </div>
                </div>
              );
            })}
          </div>
          {closed.length + closedClients.length > 0 && (
            <div className="mt-6">
              <p className="label mb-2">Closed</p>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {closed.map((a) => <AppCard key={a.id} a={a} needs={needs(a.id)} prep={preps[a.id]} onOpen={() => setOpen(a)} />)}
                {closedClients.map((a) => <ClientAppCard key={a.id} a={a} onOpen={() => openClientApp(a)} />)}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-white/[0.06] text-left text-[11px] tracking-[0.08em] text-zinc-500 uppercase">
                  <th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">For</th><th className="px-4 py-3 font-medium">Stage</th><th className="px-4 py-3 font-medium">Applied</th><th className="px-4 py-3 font-medium">Follow up</th><th className="px-4 py-3 font-medium">CV</th><th className="px-4 py-3 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {[...mineShown.map((a) => ({ a, client: null as ClientAppRow | null })), ...forClients.map((a) => ({ a, client: a }))]
                  .sort((x, y) => y.a.appliedAt.localeCompare(x.a.appliedAt)).map(({ a, client }) => client ? (
                  <tr key={a.id} onClick={() => openClientApp(client)} className="cursor-pointer transition hover:bg-white/[0.025]">
                    <td className="px-4 py-3"><p className="font-medium text-zinc-100">{a.title}</p><p className="text-xs text-zinc-500">{a.company}</p></td>
                    <td className="px-4 py-3"><ForClient name={client.clientName} /></td>
                    <td className="px-4 py-3"><span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span></td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-400">{fmtDate(a.appliedAt)}</td>
                    <td className={`px-4 py-3 font-mono text-xs ${isDue(a) ? 'text-amber-300' : 'text-zinc-400'}`}>{a.followUpAt ? fmtDate(a.followUpAt) : '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">Client’s CV</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{client.createdBy}</td>
                  </tr>
                ) : (
                  <tr key={a.id} onClick={() => setOpen(a as Application)} className="cursor-pointer transition hover:bg-white/[0.025]">
                    <td className="px-4 py-3"><p className="font-medium text-zinc-100">{a.title}</p><p className="text-xs text-zinc-500">{a.company}</p></td>
                    <td className="px-4 py-3 text-xs text-zinc-500">Me</td>
                    <td className="px-4 py-3"><span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span></td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-400">{fmtDate(a.appliedAt)}</td>
                    <td className={`px-4 py-3 font-mono text-xs ${isDue(a) ? 'text-amber-300' : 'text-zinc-400'}`}>{a.followUpAt ? fmtDate(a.followUpAt) : '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{cvs.find((c) => c.id === (a as Application).cvId)?.label ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{a.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding && <LogApplicationModal track={track} onClose={() => setAdding(false)} onSaved={(a) => setApps((l) => [...(l ?? []), a])} />}
      {drafting && <DraftModal track={track} onClose={() => setDrafting(false)} />}
      {open && <AppDetail a={open} cvs={cvs} sites={sites} hasPrep={!!preps[open.id]} onClose={() => { setOpen(null); ownerTasks.reload(); }} onUpdate={(p) => update(open, p)} onDelete={() => remove(open)} />}
    </>
  );
}

function AppCard({ a, needs, prep, onOpen }: { a: Application; needs: number; prep?: PrepSummary; onOpen: () => void }) {
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
      onClick={onOpen}
      className="tile cursor-grab px-3.5 py-3 active:cursor-grabbing"
    >
      <p className="text-sm leading-snug font-medium text-zinc-100">{a.title}</p>
      <p className="mt-0.5 truncate text-xs text-zinc-500">{a.company || '—'}{a.pay ? ` · ${a.pay}` : ''}</p>
      {needs > 0 && <span className="mt-2 inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-300 ring-1 ring-amber-400/20"><UserCheck size={11} /> {needs} for owner</span>}
      {prep && PREP.includes(a.stage) && (
        <Link
          to={`/${trackPath(a.track)}/interviews/${a.id}`}
          onClick={(e) => e.stopPropagation()}
          className="mt-2 ml-1 inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-1.5 py-0.5 text-[11px] text-violet-300 ring-1 ring-violet-400/20 transition hover:bg-violet-500/20"
          title="Open the interview prep page"
        >
          <MessagesSquare size={11} /> Prep {prep.progress.done}/{prep.progress.total}
        </Link>
      )}
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
        <span>{timeAgo(a.appliedAt)}</span>
        {a.followUpAt && BOARD.slice(0, 3).includes(a.stage) && (
          <span className={`flex items-center gap-1 ${isDue(a) ? 'text-amber-300' : ''}`}><CalendarClock size={11} />{fmtDate(a.followUpAt)}</span>
        )}
        {(a.stage === 'rejected' || a.stage === 'withdrawn') && <span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span>}
      </div>
    </div>
  );
}

/** "For Ada" — marks an application made for a client. */
const ForClient = ({ name }: { name: string }) => (
  <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-400/20">
    <UserRound size={11} className="shrink-0" /> <span className="truncate">For {name}</span>
  </span>
);

/** An application made for a client: drag to move its stage; click to open it on the client's page. */
function ClientAppCard({ a, onOpen }: { a: ClientAppRow; onOpen: () => void }) {
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', `client:${a.id}`)}
      onClick={onOpen}
      className="tile cursor-grab border-l-2 !border-l-emerald-400/60 px-3.5 py-3 active:cursor-grabbing"
      title={`Applied for ${a.clientName}. Opens on their page`}
    >
      <ForClient name={a.clientName} />
      <p className="mt-1.5 text-sm leading-snug font-medium text-zinc-100">{a.title}</p>
      <p className="mt-0.5 truncate text-xs text-zinc-500">{a.company || '—'}{a.pay ? ` · ${a.pay}` : ''}</p>
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
        <span>{timeAgo(a.appliedAt)} · {a.createdBy}</span>
        {a.followUpAt && BOARD.slice(0, 3).includes(a.stage) && (
          <span className={`flex items-center gap-1 ${isDue(a) ? 'text-amber-300' : ''}`}><CalendarClock size={11} />{fmtDate(a.followUpAt)}</span>
        )}
        {(a.stage === 'rejected' || a.stage === 'withdrawn') && <span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span>}
      </div>
    </div>
  );
}

function AppDetail({ a, cvs, sites, hasPrep, onClose, onUpdate, onDelete }: { a: Application; cvs: CvFile[]; sites: Site[]; hasPrep: boolean; onClose: () => void; onUpdate: (p: Partial<Application>) => void; onDelete: () => void }) {
  const [notes, setNotes] = useState(a.notes);
  const navigate = useNavigate();
  const toast = useToast();
  const prepPath = `/${trackPath(a.track)}/interviews/${a.id}`;
  /** Assessment and Interview get a prep page on their own; earlier, you can start one by hand (a screening call, say). */
  const openPrep = async () => {
    try {
      if (!hasPrep && !PREP.includes(a.stage)) await api.startPrep(a.id);
      onClose();
      navigate(prepPath);
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const cv = cvs.find((c) => c.id === a.cvId);
  return (
    <Modal title={a.title} onClose={onClose} wide footer={<><button className="btn-danger mr-auto" onClick={onDelete}><Trash2 size={14} /> Delete</button><button className="btn-primary" onClick={() => { if (notes !== a.notes) onUpdate({ notes }); onClose(); }}>Done</button></>}>
      <div className="mb-5 flex flex-wrap items-center gap-3 text-sm text-zinc-400">
        <span>{a.company}</span>
        {a.pay && <span className="chip bg-emerald-500/10 font-mono text-emerald-300 ring-emerald-400/20">{a.pay}</span>}
        {a.url && <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"><ExternalLink size={13} /> Open posting</a>}
        {cv && <a href={`/api/cvs/${cv.id}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"><FileText size={13} /> {cv.label}</a>}
      </div>

      {(hasPrep || PREP.includes(a.stage) || a.stage === 'applied') && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-400/15 bg-violet-500/[0.04] p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium text-zinc-100"><MessagesSquare size={15} className="text-violet-300" /> Interview prep</p>
            <p className="mt-0.5 text-xs text-zinc-500">
              {hasPrep || PREP.includes(a.stage) ? 'Company notes, likely questions, your stories and a ready checklist, all in one place.' : 'Starts on its own at Assessment or Interview. Booked a screening call already? Start it now.'}
            </p>
          </div>
          <button className={hasPrep || PREP.includes(a.stage) ? 'btn-primary' : 'btn-outline'} onClick={openPrep}>{hasPrep || PREP.includes(a.stage) ? 'Open prep page' : 'Start prep early'}</button>
        </div>
      )}

      <p className="label">Stage</p>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {STAGES.map((s) => (
          <button key={s} onClick={() => onUpdate({ stage: s })} className={`chip transition ${a.stage === s ? STAGE_META[s].cls : 'bg-transparent text-zinc-500 ring-white/10 hover:text-zinc-200'}`}>
            {STAGE_META[s].label}
          </button>
        ))}
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Field label="Follow up on"><input className="input" type="date" value={a.followUpAt ?? ''} onChange={(e) => onUpdate({ followUpAt: e.target.value || null })} /></Field>
        <Field label="CV used">
          <select className="input" value={a.cvId ?? ''} onChange={(e) => onUpdate({ cvId: e.target.value || null })}>
            <option value="">—</option>{cvs.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Job site">
          <select className="input" value={a.siteId ?? ''} onChange={(e) => onUpdate({ siteId: e.target.value || null })}>
            <option value="">—</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      </div>

      <div className="mb-5 rounded-2xl border border-amber-400/15 bg-amber-500/[0.03] p-4">
        <OwnerTasksPanel track={a.track} applicationId={a.id} application={a} />
      </div>

      <Field label="Notes" className="mb-5"><textarea className="input min-h-24" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== a.notes && onUpdate({ notes })} /></Field>

      <p className="label">History</p>
      <ol className="relative ml-1.5 space-y-3 border-l border-white/[0.08] pl-4">
        {[...a.history].reverse().map((h, i) => (
          <li key={i} className="relative text-sm">
            <span className={`absolute top-1.5 -left-[21px] h-2 w-2 rounded-full ring-4 ring-panel ${STAGE_META[h.stage].dot}`} />
            <span className="text-zinc-200">{STAGE_META[h.stage].label}</span>
            <span className="text-zinc-500"> · {fmtDate(h.at)} · {h.by}</span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
