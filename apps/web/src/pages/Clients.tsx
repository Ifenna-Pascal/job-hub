import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, KanbanSquare, KeyRound, Plus, RefreshCw, Search, UserCog, UserPlus, Users } from 'lucide-react';
import { api, type Client, type ClientStatus, type User } from '../api';
import { useAuth } from '../auth';
import { Empty, Field, Modal, PageHeader, PageSkeleton, Tabs, timeAgo, useToast } from '../components/ui';

export const CLIENT_STATUS: Record<ClientStatus, { label: string; cls: string; dot: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20', dot: 'bg-emerald-400' },
  paused: { label: 'Paused', cls: 'bg-amber-500/10 text-amber-300 ring-amber-400/20', dot: 'bg-amber-400' },
  done: { label: 'Placed / done', cls: 'bg-white/[0.05] text-zinc-400 ring-white/10', dot: 'bg-zinc-500' },
};

const GRADIENTS = ['from-violet-500 to-fuchsia-500', 'from-cyan-500 to-sky-600', 'from-emerald-500 to-teal-600', 'from-amber-500 to-orange-600', 'from-rose-500 to-pink-600', 'from-indigo-500 to-violet-600'];
const hashOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export function ClientAvatar({ client, size = 40 }: { client: Pick<Client, 'id' | 'name'>; size?: number }) {
  return (
    <div
      className={`grid shrink-0 place-items-center rounded-xl bg-gradient-to-br font-semibold text-[#fff] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.2)] ${GRADIENTS[hashOf(client.id) % GRADIENTS.length]}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(client.name)}
    </div>
  );
}

export function StaffStack({ staff }: { staff: { id: string; name: string }[] }) {
  if (!staff.length) return <span className="text-xs text-zinc-500">No staff assigned</span>;
  return (
    <div className="flex items-center">
      {staff.slice(0, 4).map((s, i) => (
        <span key={s.id} title={s.name} className={`grid h-6 w-6 place-items-center rounded-full bg-zinc-800 text-[10px] font-semibold text-zinc-200 ring-2 ring-panel ${i ? '-ml-1.5' : ''}`}>
          {initials(s.name)}
        </span>
      ))}
      {staff.length > 4 && <span className="ml-1 text-[11px] text-zinc-500">+{staff.length - 4}</span>}
    </div>
  );
}

/** "Staff: Ada, Tunde" with a Reassign button for the owner. */
export function StaffLine({ client, owner, onReassign, compact }: { client: Client; owner: boolean; onReassign: () => void; compact?: boolean }) {
  const names = client.staff.map((s) => s.name);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <StaffStack staff={client.staff} />
      {!compact && names.length > 0 && <span className="min-w-0 truncate text-xs text-zinc-400">{names.join(', ')}</span>}
      {owner && (
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-xs text-violet-300 transition hover:bg-violet-500/10 hover:text-violet-200"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onReassign(); }}
        >
          <UserCog size={13} /> {names.length ? 'Reassign' : 'Assign staff'}
        </button>
      )}
    </div>
  );
}

/** Pick which staff work on a client; shows who is on it now and what changes. */
export function AssignStaffModal({ client, onClose, onSaved }: { client: Client; onClose: () => void; onSaved: (c: Client) => void }) {
  const staff = useStaffList(true);
  const toast = useToast();
  const [ids, setIds] = useState(client.staffIds);
  const [busy, setBusy] = useState(false);
  const name = (id: string) => staff.find((s) => s.id === id)?.name ?? client.staff.find((s) => s.id === id)?.name ?? 'Someone';
  const removed = client.staffIds.filter((id) => !ids.includes(id));
  const added = ids.filter((id) => !client.staffIds.includes(id));
  const save = async () => {
    setBusy(true);
    try { onSaved(await api.saveClient(client.id, { staffIds: ids })); toast(`Staff on ${client.name} updated`); onClose(); }
    catch (e) { toast((e as Error).message, 'err'); setBusy(false); }
  };
  return (
    <Modal
      title={`Staff on ${client.name}`}
      onClose={onClose}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || (!removed.length && !added.length)} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}
    >
      <p className="label">Assigned now</p>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {client.staff.length ? client.staff.map((s) => <span key={s.id} className="chip bg-white/[0.04] text-zinc-200 ring-white/10">{s.name}</span>) : <span className="text-sm text-zinc-500">Nobody yet</span>}
      </div>
      <p className="label">Choose staff</p>
      <p className="mb-3 text-sm text-zinc-400">Tick who should work on {client.name}. Untick someone to take them off; they lose access straight away. A staff member can be on several clients.</p>
      <StaffPicker staff={staff} value={ids} onChange={setIds} />
      {(removed.length > 0 || added.length > 0) && (
        <div className="mt-4 space-y-1 rounded-xl bg-violet-500/[0.06] px-3.5 py-2.5 text-sm ring-1 ring-violet-400/15">
          {removed.length > 0 && <p className="text-zinc-300"><span className="text-rose-300">Off:</span> {removed.map(name).join(', ')}</p>}
          {added.length > 0 && <p className="text-zinc-300"><span className="text-emerald-300">On:</span> {added.map(name).join(', ')}</p>}
          {removed.length === 1 && added.length === 1 && <p className="flex items-center gap-1.5 text-xs text-zinc-500">{name(removed[0])} <ArrowRight size={11} /> {name(added[0])}</p>}
        </div>
      )}
    </Modal>
  );
}

export default function Clients() {
  const { user } = useAuth();
  const [clients, setClients] = useState<Client[] | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ClientStatus | 'all'>('active');
  const [adding, setAdding] = useState(false);
  const [reassign, setReassign] = useState<Client | null>(null);
  const owner = user.role === 'owner';

  useEffect(() => { api.clients().then(setClients); }, []);
  const list = useMemo(
    () => (clients ?? []).filter((c) => (status === 'all' || c.status === status) && `${c.name} ${c.profile.headline} ${c.profile.targetRoles}`.toLowerCase().includes(q.toLowerCase())),
    [clients, q, status],
  );

  if (!clients) return <PageSkeleton />;
  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={owner ? 'The people you are working for: their bio, what they need to do, and every application made for them.' : 'The clients you are assigned to.'}
        actions={owner && <button className="btn-primary" onClick={() => setAdding(true)}><UserPlus size={16} /> Onboard client</button>}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={status}
          onChange={setStatus}
          items={(['active', 'paused', 'done', 'all'] as const).map((s) => ({ id: s, label: s === 'all' ? 'All' : CLIENT_STATUS[s].label, count: s === 'all' ? clients.length : clients.filter((c) => c.status === s).length }))}
        />
        <div className="relative w-full sm:w-64">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
          <input className="input pl-9" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {!clients.length ? (
        <Empty icon={<Users size={22} />} title={owner ? 'No clients yet' : 'No clients assigned to you yet'}>
          {owner ? <>Onboard your first client: add their bio, give them tasks and track the applications you make for them.</> : 'The owner assigns clients to staff.'}
        </Empty>
      ) : !list.length ? (
        <Empty icon={<Search size={22} />} title={status === 'active' && !q ? 'No active clients' : 'No clients match'}>
          {status !== 'all' && !q && clients.length > 0
            ? <>Your {clients.length === 1 ? 'client is' : `${clients.length} clients are`} under other tabs. <button className="text-violet-300 underline underline-offset-4" onClick={() => setStatus('all')}>Show all</button></>
            : 'Try another filter.'}
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c, i) => <ClientCard key={c.id} c={c} delay={i * 25} owner={owner} onReassign={() => setReassign(c)} />)}
        </div>
      )}

      {reassign && <AssignStaffModal client={reassign} onClose={() => setReassign(null)} onSaved={(c) => setClients((l) => l?.map((x) => (x.id === c.id ? c : x)) ?? null)} />}
      {adding && <OnboardModal onClose={() => setAdding(false)} onCreated={(c) => setClients((l) => [...(l ?? []), c])} />}
    </>
  );
}

function ClientCard({ c, delay, owner, onReassign }: { c: Client; delay: number; owner: boolean; onReassign: () => void }) {
  const s = c.summary;
  const alerts = [
    s.overdue > 0 && { text: `${s.overdue} overdue`, dot: 'bg-rose-400', cls: 'text-rose-300' },
    s.inReview > 0 && { text: `${s.inReview} to review`, dot: 'bg-violet-400', cls: 'text-violet-300' },
    s.needsInput > 0 && { text: `${s.needsInput} details missing`, dot: 'bg-amber-400', cls: 'text-amber-300' },
  ].filter(Boolean) as { text: string; dot: string; cls: string }[];
  return (
    <Link to={`/clients/${c.id}`} style={{ animationDelay: `${delay}ms` }} className="card card-hover animate-rise flex flex-col p-5">
      <div className="flex items-center gap-3">
        <ClientAvatar client={c} size={42} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-zinc-100">{c.name}</p>
          <p className="truncate text-xs text-zinc-500">{c.profile.headline || c.profile.targetRoles || 'No headline yet'}</p>
        </div>
        <span className={`chip shrink-0 ${CLIENT_STATUS[c.status].cls}`}>{CLIENT_STATUS[c.status].label}</span>
      </div>

      <div className="mt-5 grid grid-cols-3 divide-x divide-white/[0.06]">
        <Stat n={s.open} label="Open tasks" />
        <Stat n={s.applications} label="Applied" />
        <Stat n={s.interviews + s.offers} label="Interviews" />
      </div>

      <div className="mt-4 mb-4 flex min-h-5 flex-wrap gap-x-3 gap-y-1 text-xs">
        {alerts.map((x) => <span key={x.text} className={`inline-flex items-center gap-1.5 ${x.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${x.dot}`} />{x.text}</span>)}
        {!alerts.length && <span className="inline-flex items-center gap-1.5 text-zinc-500"><Check size={12} /> Nothing waiting</span>}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
        <StaffLine client={c} owner={owner} onReassign={onReassign} compact />
        <span className="shrink-0 text-[11px] text-zinc-500">Updated {timeAgo(c.updatedAt)}</span>
      </div>
    </Link>
  );
}

const Stat = ({ n, label }: { n: number; label: string }) => (
  <div className="px-3 first:pl-0">
    <p className="text-xl font-semibold tracking-tight text-white tabular-nums">{n}</p>
    <p className="text-[11px] text-zinc-500">{label}</p>
  </div>
);

/** "Ada Okafor" -> "ada.okafor" */
export const suggestUsername = (name: string) => name.trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s.]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).join('.').slice(0, 32);

/** An easy-to-read random password, e.g. "kq7m-hx3t-p9wd". */
export function makePassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(12));
  const s = [...r].map((b) => abc[b % abc.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Username + password inputs, with a button that makes a password. */
export function LoginFields({ username, password, onChange, passwordLabel = 'Password', optionalPassword }: {
  username: string; password: string; onChange: (v: { username: string; password: string }) => void; passwordLabel?: string; optionalPassword?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Username"><input className="input font-mono" value={username} onChange={(e) => onChange({ username: e.target.value.toLowerCase().replace(/\s/g, ''), password })} autoComplete="off" /></Field>
      <Field label={passwordLabel}>
        <div className="flex gap-2">
          <input className="input min-w-0 flex-1 font-mono" value={password} onChange={(e) => onChange({ username, password: e.target.value })} placeholder={optionalPassword ? 'Leave blank to keep it' : 'At least 8 characters'} autoComplete="off" />
          <button type="button" className="btn-outline shrink-0 px-2.5" title="Make a password" onClick={() => onChange({ username, password: makePassword() })}><RefreshCw size={14} /></button>
        </div>
      </Field>
    </div>
  );
}

/** Staff (assistant accounts) to pick from, for the owner. */
export function useStaffList(enabled: boolean) {
  const [staff, setStaff] = useState<User[]>([]);
  useEffect(() => { if (enabled) api.users().then((u) => setStaff(u.filter((x) => x.role === 'assistant'))); }, [enabled]);
  return staff;
}

export function StaffPicker({ staff, value, onChange }: { staff: User[]; value: string[]; onChange: (ids: string[]) => void }) {
  if (!staff.length) return <p className="text-sm text-zinc-500">No staff yet. Add assistants under Settings → Team, then assign them here.</p>;
  return (
    <div className="space-y-1.5">
      {staff.map((s) => {
        const on = value.includes(s.id);
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}
            className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${on ? 'border-violet-400/40 bg-violet-500/10' : 'border-white/[0.07] hover:border-white/[0.14]'}`}
          >
            <span className="grid h-7 w-7 place-items-center rounded-full bg-zinc-800 text-[11px] font-semibold text-zinc-200">{initials(s.name)}</span>
            <span className="min-w-0 flex-1"><span className="block text-sm text-zinc-100">{s.name}</span><span className="text-xs text-zinc-500">@{s.username}</span></span>
            <span className={`grid h-[18px] w-[18px] place-items-center rounded-md border ${on ? 'border-violet-400 bg-violet-500 text-[#fff]' : 'border-white/20'}`}>{on && <Check size={12} strokeWidth={3} />}</span>
          </button>
        );
      })}
    </div>
  );
}

function OnboardModal({ onClose, onCreated }: { onClose: () => void; onCreated: (c: Client) => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const staff = useStaffList(true);
  const [f, setF] = useState({ name: '', email: '', phone: '', location: '', headline: '', targetRoles: '' });
  const [staffIds, setStaffIds] = useState<string[]>([]);
  const [login, setLogin] = useState({ username: '', password: makePassword() });
  const [userTouched, setUserTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const username = userTouched ? login.username : suggestUsername(f.name);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const create = async () => {
    setBusy(true);
    try {
      const { name, ...profile } = f;
      const c = await api.addClient({ name: name.trim(), profile: { ...profile, fullName: name.trim() }, staffIds, username, password: login.password });
      onCreated(c);
      toast(`${c.name} onboarded`);
      navigate(`/clients/${c.id}/bio`);
    } catch (e) { toast((e as Error).message, 'err'); setBusy(false); }
  };

  return (
    <Modal
      title="Onboard a client"
      onClose={onClose}
      wide
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.name.trim() || username.length < 3 || login.password.length < 8} onClick={create}><Plus size={15} /> {busy ? 'Creating…' : 'Create client'}</button></>}
    >
      <p className="mb-4 text-sm text-zinc-400">Start with the basics. You can add their full bio, documents and the details you need from them next, then send them their username and password.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client name" className="sm:col-span-2"><input autoFocus className="input" value={f.name} onChange={set('name')} placeholder="e.g. Ada Okafor" /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Location"><input className="input" value={f.location} onChange={set('location')} /></Field>
        <Field label="Target roles"><input className="input" value={f.targetRoles} onChange={set('targetRoles')} placeholder="e.g. Product designer, UX lead" /></Field>
        <Field label="Headline" className="sm:col-span-2"><input className="input" value={f.headline} onChange={set('headline')} placeholder="One line about them" /></Field>
      </div>
      <p className="label mt-5 flex items-center gap-1.5"><KeyRound size={13} /> Their sign-in</p>
      <LoginFields username={username} password={login.password} onChange={(v) => { setUserTouched(true); setLogin(v); }} />
      <p className="mt-2 text-xs text-zinc-500">You and their staff can look these up any time. They can change the password after signing in.</p>
      <p className="label mt-5 flex items-center gap-1.5"><KanbanSquare size={13} /> Staff on this client</p>
      <StaffPicker staff={staff} value={staffIds} onChange={setStaffIds} />
    </Modal>
  );
}
