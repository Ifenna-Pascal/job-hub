import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, CalendarClock, ExternalLink, FileText, KanbanSquare, List, Plus, Search, Trash2 } from 'lucide-react';
import { api, STAGES, TRACKS, type Client, type ClientApplication, type Stage, type Track } from '../../api';
import { Empty, Field, Modal, PageSkeleton, STAGE_META, TRACK_META, Tabs, fmtDate, timeAgo, today, useConfirm, useToast } from '../ui';

const BOARD: Stage[] = ['applied', 'assessment', 'interview', 'offer'];
const isDue = (a: ClientApplication) => !!a.followUpAt && a.followUpAt <= today() && BOARD.slice(0, 3).includes(a.stage);

/** Applications made for a client: the same board and stages as your own Applications. Clients can view them. */
export function ClientApps({ client, isClient, onChanged }: { client: Client; isClient: boolean; onChanged: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [apps, setApps] = useState<ClientApplication[] | null>(null);
  const [view, setView] = useState<'board' | 'list'>('board');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [params, setParams] = useSearchParams();
  const [openId, setOpenIdRaw] = useState<string | null>(params.get('app'));
  const setOpenId = (id: string | null) => { setOpenIdRaw(id); if (!id && params.has('app')) { params.delete('app'); setParams(params, { replace: true }); } };
  const [dragOver, setDragOver] = useState<Stage | null>(null);

  useEffect(() => { api.clientApps(client.id).then(setApps); }, [client.id]);
  const filtered = useMemo(
    () => (apps ?? []).filter((a) => `${a.title} ${a.company} ${a.source}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)),
    [apps, q],
  );
  const due = (apps ?? []).filter(isDue);
  const closed = filtered.filter((a) => a.stage === 'rejected' || a.stage === 'withdrawn');
  const docName = (id: string | null) => client.docs.find((d) => d.id === id)?.label;

  const update = async (a: ClientApplication, patch: Partial<ClientApplication>) => {
    try {
      const next = await api.updateClientApp(a.id, patch);
      setApps((l) => l?.map((x) => (x.id === a.id ? next : x)) ?? null);
      if (patch.stage) { toast(`Moved to ${STAGE_META[patch.stage].label}`); onChanged(); }
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const remove = async (a: ClientApplication) => {
    if (!(await confirm({ title: 'Delete this application?', message: <>“{a.title}” at {a.company || 'this company'} and its notes will be removed.</>, danger: true }))) return;
    await api.deleteClientApp(a.id);
    setApps((l) => l?.filter((x) => x.id !== a.id) ?? null);
    setOpenId(null);
    onChanged();
  };

  if (!apps) return <PageSkeleton rows={2} />;
  const open = apps.find((a) => a.id === openId);
  return (
    <>
      {!isClient && due.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-100">
          <Bell size={16} className="text-amber-300" />
          <span><b>{due.length}</b> follow-up{due.length > 1 ? 's' : ''} due: {due.slice(0, 3).map((a) => a.title).join(', ')}{due.length > 3 ? '…' : ''}</span>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={view} onChange={setView} items={[{ id: 'board', label: <><KanbanSquare size={14} /> Board</> }, { id: 'list', label: <><List size={14} /> List</>, count: apps.length }]} />
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
            <input className="input pl-9" placeholder="Search applications" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!isClient && <button className="btn-primary shrink-0" onClick={() => setAdding(true)}><Plus size={16} /> Log application</button>}
        </div>
      </div>

      {!apps.length ? (
        <Empty icon={<KanbanSquare size={22} />} title="No applications yet">{isClient ? 'Applications your team makes for you will show up here, with where each one stands.' : `Log each application you make for ${client.name}; they can follow along from their dashboard.`}</Empty>
      ) : view === 'board' ? (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {BOARD.map((stage) => {
              const items = filtered.filter((a) => a.stage === stage);
              return (
                <div
                  key={stage}
                  onDragOver={(e) => { if (isClient) return; e.preventDefault(); setDragOver(stage); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(null);
                    const a = apps.find((x) => x.id === e.dataTransfer.getData('text/plain'));
                    if (a && a.stage !== stage) void update(a, { stage });
                  }}
                  className={`lane flex min-h-64 flex-col p-2 transition ${dragOver === stage ? '!border-violet-400/40' : ''}`}
                >
                  <div className="mb-2 flex items-center justify-between px-1.5 py-1">
                    <span className="flex items-center gap-2 text-sm font-medium text-zinc-200"><span className={`h-2 w-2 rounded-full ${STAGE_META[stage].dot}`} />{STAGE_META[stage].label}</span>
                    <span className="rounded-full bg-white/[0.05] px-2 py-px font-mono text-[11px] text-zinc-400">{items.length}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5">{items.map((a) => <AppCard key={a.id} a={a} draggable={!isClient} onOpen={() => setOpenId(a.id)} />)}</div>
                </div>
              );
            })}
          </div>
          {closed.length > 0 && (
            <div className="mt-6">
              <p className="label mb-2">Closed</p>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{closed.map((a) => <AppCard key={a.id} a={a} draggable={!isClient} onOpen={() => setOpenId(a.id)} />)}</div>
            </div>
          )}
        </>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-white/[0.06] text-left text-[11px] tracking-[0.08em] text-zinc-500 uppercase">
                  <th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Stage</th><th className="px-4 py-3 font-medium">Applied</th><th className="px-4 py-3 font-medium">Follow up</th><th className="px-4 py-3 font-medium">Source</th><th className="px-4 py-3 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filtered.map((a) => (
                  <tr key={a.id} onClick={() => setOpenId(a.id)} className="cursor-pointer transition hover:bg-white/[0.025]">
                    <td className="px-4 py-3"><p className="font-medium text-zinc-100">{a.title}</p><p className="text-xs text-zinc-500">{a.company}</p></td>
                    <td className="px-4 py-3"><span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span></td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-400">{fmtDate(a.appliedAt)}</td>
                    <td className={`px-4 py-3 font-mono text-xs ${isDue(a) ? 'text-amber-300' : 'text-zinc-400'}`}>{a.followUpAt ? fmtDate(a.followUpAt) : '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{a.source || '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{a.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding && <AddModal client={client} onClose={() => setAdding(false)} onSaved={(a) => { setApps((l) => [...(l ?? []), a]); onChanged(); }} />}
      {open && <Detail a={open} client={client} isClient={isClient} docName={docName(open.docId)} onClose={() => setOpenId(null)} onUpdate={(p) => update(open, p)} onDelete={() => remove(open)} />}
    </>
  );
}

function AppCard({ a, draggable, onOpen }: { a: ClientApplication; draggable: boolean; onOpen: () => void }) {
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
      onClick={onOpen}
      className={`tile px-3.5 py-3 ${draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
    >
      <p className="text-sm leading-snug font-medium text-zinc-100">{a.title}</p>
      <p className="mt-0.5 truncate text-xs text-zinc-500">{a.company || '—'}{a.pay ? ` · ${a.pay}` : ''}</p>
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
        <span>{timeAgo(a.appliedAt)}{a.source ? ` · ${a.source}` : ''}</span>
        {a.followUpAt && BOARD.slice(0, 3).includes(a.stage) && <span className={`flex items-center gap-1 ${isDue(a) ? 'text-amber-300' : ''}`}><CalendarClock size={11} />{fmtDate(a.followUpAt)}</span>}
        {(a.stage === 'rejected' || a.stage === 'withdrawn') && <span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span>}
      </div>
    </div>
  );
}

function AddModal({ client, onClose, onSaved }: { client: Client; onClose: () => void; onSaved: (a: ClientApplication) => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    title: '', company: '', url: '', pay: '', source: '', docId: client.docs[0]?.id ?? '', appliedAt: today(),
    followUpAt: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), notes: '', track: '' as Track | '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    try { onSaved(await api.addClientApp(client.id, { ...f, docId: f.docId || null, followUpAt: f.followUpAt || null, track: f.track || null })); toast('Application logged'); onClose(); }
    catch (e) { toast((e as Error).message, 'err'); setBusy(false); }
  };
  return (
    <Modal title={`Log an application for ${client.name}`} onClose={onClose} wide footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.title.trim()} onClick={save}>{busy ? 'Saving…' : 'Save application'}</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role" className="sm:col-span-2"><input autoFocus className="input" value={f.title} onChange={set('title')} /></Field>
        <Field label="Company"><input className="input" value={f.company} onChange={set('company')} /></Field>
        <Field label="Pay"><input className="input" value={f.pay} onChange={set('pay')} placeholder="$80k, £45/hr…" /></Field>
        <Field label="Link" className="sm:col-span-2"><input className="input" value={f.url} onChange={set('url')} placeholder="https://" /></Field>
        <Field label="Where it was found"><input className="input" value={f.source} onChange={set('source')} placeholder="LinkedIn, referral, company site…" /></Field>
        <Field label="CV / document sent">
          <select className="input" value={f.docId} onChange={set('docId')}>
            <option value="">—</option>
            {client.docs.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </Field>
        <Field label="Applied on"><input className="input" type="date" value={f.appliedAt} onChange={set('appliedAt')} /></Field>
        <Field label="Follow up on"><input className="input" type="date" value={f.followUpAt} onChange={set('followUpAt')} /></Field>
        <Field label="Also show in" className="sm:col-span-2"><TrackSelect value={f.track} onChange={(track) => setF({ ...f, track })} /></Field>
        <Field label="Notes" className="sm:col-span-2"><textarea className="input min-h-20" value={f.notes} onChange={set('notes')} placeholder="Answers given, referral used, anything to remember…" /></Field>
      </div>
    </Modal>
  );
}

function Detail({ a, client, isClient, docName, onClose, onUpdate, onDelete }: {
  a: ClientApplication; client: Client; isClient: boolean; docName?: string; onClose: () => void; onUpdate: (p: Partial<ClientApplication>) => void; onDelete: () => void;
}) {
  const [notes, setNotes] = useState(a.notes);
  const close = () => { if (!isClient && notes !== a.notes) onUpdate({ notes }); onClose(); };
  return (
    <Modal
      title={a.title}
      onClose={close}
      wide
      footer={<>{!isClient && <button className="btn-danger mr-auto" onClick={onDelete}><Trash2 size={14} /> Delete</button>}<button className="btn-primary" onClick={close}>Done</button></>}
    >
      <div className="mb-5 flex flex-wrap items-center gap-3 text-sm text-zinc-400">
        <span>{a.company}</span>
        {a.pay && <span className="chip bg-emerald-500/10 font-mono text-emerald-300 ring-emerald-400/20">{a.pay}</span>}
        {a.url && <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"><ExternalLink size={13} /> Open posting</a>}
        {a.docId && docName && <a href={`/api/client-docs/${a.docId}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"><FileText size={13} /> {docName}</a>}
      </div>

      <p className="label">Stage</p>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {STAGES.map((s) => (
          <button key={s} disabled={isClient} onClick={() => onUpdate({ stage: s })} className={`chip transition disabled:cursor-default ${a.stage === s ? STAGE_META[s].cls : 'bg-transparent text-zinc-500 ring-white/10 enabled:hover:text-zinc-200'}`}>
            {STAGE_META[s].label}
          </button>
        ))}
      </div>

      {isClient ? (
        <div className="mb-5 grid gap-3 text-sm sm:grid-cols-3">
          <Info k="Applied" v={fmtDate(a.appliedAt)} />
          <Info k="Found on" v={a.source || '—'} />
          <Info k="Follow up" v={a.followUpAt ? fmtDate(a.followUpAt) : '—'} />
        </div>
      ) : (
        <div className="mb-5 grid gap-4 sm:grid-cols-3">
          <Field label="Follow up on"><input className="input" type="date" value={a.followUpAt ?? ''} onChange={(e) => onUpdate({ followUpAt: e.target.value || null })} /></Field>
          <Field label="CV / document sent">
            <select className="input" value={a.docId ?? ''} onChange={(e) => onUpdate({ docId: e.target.value || null })}>
              <option value="">—</option>{client.docs.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </Field>
          <Field label="Where it was found"><input className="input" defaultValue={a.source} onBlur={(e) => e.target.value !== a.source && onUpdate({ source: e.target.value })} /></Field>
          <Field label="Also show in" className="sm:col-span-3"><TrackSelect value={a.track ?? ''} onChange={(track) => onUpdate({ track: track || null })} /></Field>
        </div>
      )}

      <Field label="Notes" className="mb-5">
        {isClient ? <p className="rounded-xl bg-white/[0.03] px-3.5 py-3 text-sm whitespace-pre-wrap text-zinc-300 ring-1 ring-white/[0.06]">{a.notes || 'No notes.'}</p>
          : <textarea className="input min-h-24" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== a.notes && onUpdate({ notes })} />}
      </Field>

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

const Info = ({ k, v }: { k: string; v: string }) => <div className="rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-white/[0.05]"><p className="text-[11px] text-zinc-500">{k}</p><p className="text-zinc-200">{v}</p></div>;

/** Which of your Applications pages a client application also shows on. */
function TrackSelect({ value, onChange }: { value: Track | ''; onChange: (t: Track | '') => void }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value as Track | '')}>
      <option value="">Only here, on the client’s page</option>
      {TRACKS.map((t) => <option key={t} value={t}>{TRACK_META[t].label} → Applications</option>)}
    </select>
  );
}
