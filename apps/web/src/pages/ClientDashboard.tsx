import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Briefcase, CalendarClock, Check, Copy, Eye, EyeOff, Inbox, KanbanSquare, KeyRound, ListTodo, Trash2, UserRound, Users } from 'lucide-react';
import { api, type Client, type ClientApplication, type ClientStatus, type ClientTask } from '../api';
import { useAuth } from '../auth';
import { Empty, Modal, PageSkeleton, STAGE_META, fmtDate, timeAgo, useConfirm, useToast } from '../components/ui';
import { ClientBio } from '../components/client/ClientBio';
import { ClientTasks, TASK_STATUS, PRIORITY } from '../components/client/ClientTasks';
import { ClientApps } from '../components/client/ClientApps';
import { CLIENT_STATUS, ClientAvatar, LoginFields, StaffPicker, StaffStack, makePassword, suggestUsername, useStaffList } from './Clients';

export type ClientTab = 'overview' | 'bio' | 'tasks' | 'backlog' | 'applications';
const TABS: { id: ClientTab; label: string; icon: typeof Eye }[] = [
  { id: 'overview', label: 'Overview', icon: Eye },
  { id: 'bio', label: 'Bio', icon: UserRound },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'backlog', label: 'Backlog', icon: Inbox },
  { id: 'applications', label: 'Applications', icon: KanbanSquare },
];

/**
 * One client's workspace. Staff reach it at /clients/:id/:tab; a signed-in client gets it as their whole app at /:tab.
 */
export default function ClientDashboard() {
  const { user } = useAuth();
  const params = useParams();
  const isClient = user.role === 'client';
  const id = isClient ? user.clientId! : params.id!;
  const tab = (TABS.some((t) => t.id === params.tab) ? params.tab : 'overview') as ClientTab;
  const base = isClient ? '' : `/clients/${id}`;
  const [client, setClient] = useState<Client | null>(null);
  const [missing, setMissing] = useState(false);
  const reload = useCallback(() => api.client(id).then(setClient).catch(() => setMissing(true)), [id]);
  useEffect(() => { setClient(null); reload(); }, [reload]);

  if (missing) return <Empty icon={<Users size={22} />} title="Client not found">You may not be assigned to this client. <Link to="/clients" className="underline">Back to clients</Link></Empty>;
  if (!client) return <PageSkeleton />;
  return (
    <>
      <Header client={client} isClient={isClient} onChange={setClient} />

      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-white/[0.06]">
        {TABS.map(({ id: t, label, icon: Icon }) => (
          <NavLink
            key={t}
            to={`${base}/${t}`}
            className={() => `-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition ${tab === t ? 'border-violet-400 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-200'}`}
          >
            <Icon size={15} /> {label}
            {t === 'bio' && client.summary.needsInput > 0 && <span className="rounded-full bg-amber-500/15 px-1.5 font-mono text-[10px] text-amber-300">{client.summary.needsInput}</span>}
            {t === 'backlog' && client.summary.backlog > 0 && <span className="rounded-full bg-white/[0.07] px-1.5 font-mono text-[10px] text-zinc-300">{client.summary.backlog}</span>}
            {t === 'tasks' && client.summary.open > 0 && <span className="rounded-full bg-white/[0.07] px-1.5 font-mono text-[10px] text-zinc-300">{client.summary.open}</span>}
          </NavLink>
        ))}
      </div>

      {tab === 'overview' && <Overview client={client} base={base} isClient={isClient} />}
      {tab === 'bio' && <ClientBio client={client} isClient={isClient} onChange={setClient} />}
      {tab === 'tasks' && <ClientTasks key="board" client={client} isClient={isClient} onChanged={reload} />}
      {tab === 'backlog' && <ClientTasks key="backlog" mode="backlog" client={client} isClient={isClient} onChanged={reload} />}
      {tab === 'applications' && <ClientApps client={client} isClient={isClient} onChanged={reload} />}
    </>
  );
}

function Header({ client, isClient, onChange }: { client: Client; isClient: boolean; onChange: (c: Client) => void }) {
  const { user } = useAuth();
  const owner = user.role === 'owner';
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [team, setTeam] = useState(false);
  const [signIn, setSignIn] = useState(false);

  const setStatus = async (status: ClientStatus) => onChange(await api.saveClient(client.id, { status }));
  const remove = async () => {
    if (!(await confirm({ title: `Remove ${client.name}?`, message: 'Their bio, documents, tasks, applications and sign-in are deleted for good.', confirmLabel: 'Remove client', danger: true }))) return;
    await api.deleteClient(client.id);
    toast(`${client.name} removed`);
    navigate('/clients');
  };

  return (
    <div className="mb-6">
      {!isClient && <Link to="/clients" className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-500 transition hover:text-zinc-200"><ArrowLeft size={14} /> All clients</Link>}
      <div className="card relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full bg-violet-600/15 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <ClientAvatar client={client} size={56} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-white">{isClient ? `Welcome, ${client.profile.fullName.split(' ')[0] || client.name}` : client.name}</h1>
              {isClient ? (
                <span className={`chip ${CLIENT_STATUS[client.status].cls}`}>{CLIENT_STATUS[client.status].label}</span>
              ) : (
                <select
                  className={`chip cursor-pointer appearance-none bg-transparent pr-2 outline-none ${CLIENT_STATUS[client.status].cls}`}
                  value={client.status}
                  onChange={(e) => setStatus(e.target.value as ClientStatus)}
                  aria-label="Client status"
                >
                  {Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k} className="bg-zinc-900 text-zinc-200">{v.label}</option>)}
                </select>
              )}
            </div>
            <p className="mt-1 text-sm text-zinc-400">{client.profile.headline || client.profile.targetRoles || (isClient ? 'Your job search workspace' : 'Add a headline in the Bio tab')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="flex items-center gap-2 rounded-xl border border-white/[0.07] px-3 py-1.5 transition hover:border-white/[0.14] disabled:pointer-events-none" disabled={!owner} onClick={() => setTeam(true)} title={owner ? 'Assign staff' : 'Your team'}>
              <StaffStack staff={client.staff} />
            </button>
            {!isClient && <button className="btn-outline" onClick={() => setSignIn(true)}><KeyRound size={15} /> Sign-in details</button>}
            {owner && <button className="btn-ghost px-2 hover:text-rose-300" onClick={remove} aria-label="Remove client" title="Remove client"><Trash2 size={16} /></button>}
          </div>
        </div>
        {!isClient && !client.hasLogin && (
          <p className="relative mt-4 flex items-center gap-2 text-xs text-zinc-500"><AlertCircle size={13} /> {client.name} can’t sign in yet. Use “Sign-in details” to give them a username and password.</p>
        )}
      </div>

      {team && <TeamModal client={client} onClose={() => setTeam(false)} onSaved={onChange} />}
      {signIn && <SignInModal client={client} owner={owner} onSaved={onChange} onClose={() => setSignIn(false)} />}
    </div>
  );
}

function TeamModal({ client, onClose, onSaved }: { client: Client; onClose: () => void; onSaved: (c: Client) => void }) {
  const staff = useStaffList(true);
  const toast = useToast();
  const [ids, setIds] = useState(client.staffIds);
  const save = async () => { onSaved(await api.saveClient(client.id, { staffIds: ids })); toast('Team updated'); onClose(); };
  return (
    <Modal title={`Staff on ${client.name}`} onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></>}>
      <p className="mb-4 text-sm text-zinc-400">Only you, the client and the staff ticked here can see this client. A staff member can be on several clients.</p>
      <StaffPicker staff={staff} value={ids} onChange={setIds} />
    </Modal>
  );
}

/** The client's username and password: you and their staff can look them up, change them, or share them. */
function SignInModal({ client, owner, onSaved, onClose }: { client: Client; owner: boolean; onSaved: (c: Client) => void; onClose: () => void }) {
  const toast = useToast();
  const login = client.login;
  const [editing, setEditing] = useState(!login);
  const [form, setForm] = useState({ username: login?.username ?? suggestUsername(client.profile.fullName || client.name), password: login ? '' : makePassword() });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<string | null>(null);
  const address = location.origin;
  const message = login ? `Hi ${client.profile.fullName.split(' ')[0] || client.name}, here is your Job Hub sign-in:\n${address}\nUsername: ${login.username}\nPassword: ${login.password ?? ''}\nYou can change your password after you sign in.` : '';

  const save = async () => {
    setBusy(true);
    try {
      onSaved(await api.setClientLogin(client.id, { username: form.username, ...(form.password ? { password: form.password } : {}) }));
      toast(login ? 'Sign-in updated' : 'Sign-in created');
      setEditing(false);
      setShow(true);
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  const makeInvite = async () => { const { code } = await api.clientInvite(client.id); setInvite(`${address}/join/${code}`); };

  return (
    <Modal
      title={`${client.name}’s sign-in`}
      onClose={onClose}
      footer={editing
        ? <>{login && <button className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}<button className="btn-primary" disabled={busy || form.username.length < 3 || (!login && form.password.length < 8)} onClick={save}>{busy ? 'Saving…' : login ? 'Save' : 'Create sign-in'}</button></>
        : <><button className="btn-ghost mr-auto" onClick={() => { setForm({ username: login!.username, password: '' }); setEditing(true); }}>Change</button><button className="btn-primary" onClick={onClose}>Done</button></>}
    >
      {editing ? (
        <>
          <p className="mb-4 text-sm text-zinc-400">{login ? 'Change their username, or give them a new password. A new password signs them out everywhere.' : `${client.name} can’t sign in yet. Give them a username and password.`}</p>
          <LoginFields username={form.username} password={form.password} onChange={setForm} passwordLabel={login ? 'New password' : 'Password'} optionalPassword={!!login} />
          {!login && owner && (
            <div className="mt-5 border-t border-white/[0.06] pt-4">
              <p className="text-xs text-zinc-500">Or let them choose their own: <button className="text-zinc-300 underline underline-offset-4 hover:text-white" onClick={makeInvite}>make a sign-up link</button></p>
              {invite && <CopyRow value={invite} className="mt-2" />}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="mb-4 text-sm text-zinc-400">Only you and {client.name}’s staff can see this. If they change their password, it updates here.</p>
          <div className="space-y-2">
            <CopyRow label="Address" value={address} />
            <CopyRow label="Username" value={login!.username} />
            <CopyRow label="Password" value={login!.password ?? ''} secret={!show} onToggle={() => setShow(!show)} empty="Not available: set a new one with Change" />
          </div>
          {login!.password && <button className="btn-outline mt-4 w-full" onClick={async () => { await navigator.clipboard.writeText(message); toast('Sign-in message copied'); }}><Copy size={14} /> Copy a message to send them</button>}
        </>
      )}
    </Modal>
  );
}

function CopyRow({ label, value, secret, onToggle, empty, className = '' }: { label?: string; value: string; secret?: boolean; onToggle?: () => void; empty?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div className={`flex items-center gap-2 rounded-xl bg-black/30 p-1.5 pl-3 ring-1 ring-white/[0.08] ${className}`}>
      {label && <span className="w-20 shrink-0 text-[11px] tracking-[0.06em] text-zinc-500 uppercase">{label}</span>}
      <code className="min-w-0 flex-1 truncate font-mono text-sm text-zinc-200">{!value ? <span className="font-sans text-xs text-zinc-500">{empty}</span> : secret ? '•'.repeat(Math.min(value.length, 14)) : value}</code>
      {onToggle && value && <button className="btn-ghost px-2" onClick={onToggle} title={secret ? 'Show' : 'Hide'}>{secret ? <Eye size={14} /> : <EyeOff size={14} />}</button>}
      {value && <button className="btn-ghost px-2" onClick={copy} title="Copy">{copied ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}</button>}
    </div>
  );
}

/* ---------- overview ---------- */

function Overview({ client, base, isClient }: { client: Client; base: string; isClient: boolean }) {
  const [tasks, setTasks] = useState<ClientTask[] | null>(null);
  const [apps, setApps] = useState<ClientApplication[] | null>(null);
  useEffect(() => { api.clientTasks(client.id).then(setTasks); api.clientApps(client.id).then(setApps); }, [client.id]);
  const s = client.summary;
  const today = new Date().toISOString().slice(0, 10);
  const next = (tasks ?? []).filter((t) => t.status !== 'done' && t.status !== 'backlog').sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')).slice(0, 6);
  const missing = client.fields.filter((f) => f.ask && !f.value.trim());

  const stats: [string, number, string, string][] = [
    ['Open tasks', s.open, 'tasks', 'text-white'],
    ['In review', s.inReview, 'tasks', 'text-violet-300'],
    ['Overdue', s.overdue, 'tasks', s.overdue ? 'text-rose-300' : 'text-white'],
    ['Applications', s.applications, 'applications', 'text-white'],
    ['Interviews', s.interviews, 'applications', 'text-sky-300'],
    ['Offers', s.offers, 'applications', 'text-emerald-300'],
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([label, n, tab, cls]) => (
          <Link key={label} to={`${base}/${tab}`} className="card card-hover p-4">
            <p className={`font-mono text-2xl font-medium ${cls}`}>{n}</p>
            <p className="mt-1 text-xs text-zinc-500">{label}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100"><ListTodo size={16} className="text-violet-300" /> {isClient ? 'Your next tasks' : 'Up next'}</h2>
            <Link to={`${base}/tasks`} className="text-xs text-zinc-500 hover:text-zinc-200">Open board →</Link>
          </div>
          {!tasks ? <p className="text-sm text-zinc-500">…</p> : !next.length ? <p className="py-6 text-center text-sm text-zinc-500">Nothing open right now.</p> : (
            <div className="space-y-1.5">
              {next.map((t) => (
                <Link key={t.id} to={`${base}/tasks`} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5 transition hover:border-white/[0.12]">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${TASK_STATUS[t.status].dot}`} />
                  <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">{t.title}</span>
                  <span className={`chip shrink-0 px-1.5 py-0 text-[10.5px] ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span>
                  {t.dueDate && <span className={`flex shrink-0 items-center gap-1 text-[11px] ${t.dueDate < today ? 'text-rose-300' : 'text-zinc-500'}`}><CalendarClock size={11} /> {fmtDate(t.dueDate)}</span>}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100"><Briefcase size={16} className="text-sky-300" /> Latest applications</h2>
            <Link to={`${base}/applications`} className="text-xs text-zinc-500 hover:text-zinc-200">All →</Link>
          </div>
          {!apps ? <p className="text-sm text-zinc-500">…</p> : !apps.length ? <p className="py-6 text-center text-sm text-zinc-500">No applications yet.</p> : (
            <div className="space-y-1.5">
              {[...apps].sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)).slice(0, 6).map((a) => (
                <Link key={a.id} to={`${base}/applications`} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5 transition hover:border-white/[0.12]">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm text-zinc-100">{a.title}</p><p className="truncate text-xs text-zinc-500">{a.company || '—'} · {timeAgo(a.appliedAt)}</p></div>
                  <span className={`chip shrink-0 ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {missing.length > 0 && (
        <div className="card border-amber-400/20 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100"><AlertCircle size={16} className="text-amber-300" /> {isClient ? 'Details we need from you' : `Waiting on ${client.name}`}</h2>
            <Link to={`${base}/bio#details`} className="text-xs text-zinc-500 hover:text-zinc-200">{isClient ? 'Fill them in →' : 'Open bio →'}</Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {missing.map((f) => <span key={f.id} className="rounded-lg bg-amber-500/[0.07] px-2.5 py-1 text-sm text-amber-100 ring-1 ring-amber-400/15">{f.label}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}
