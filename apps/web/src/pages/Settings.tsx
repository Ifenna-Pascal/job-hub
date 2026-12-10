import { useEffect, useState } from 'react';
import { AtSign, Bot, Building2, Check, DatabaseBackup, Download, Upload, KeyRound, Plus, Radio, Send, Trash2, UserCog, UserRound, Users } from 'lucide-react';
import { api, TRACKS, type Ats, type Client, type Settings as SettingsData, type Track, type User } from '../api';
import { useAuth } from '../auth';
import { Field, Modal, PageHeader, Section, TRACK_META, Toggle, fmtDate, uid, useToast, PageSkeleton, useConfirm } from '../components/ui';

export default function Settings() {
  const { user } = useAuth();
  const toast = useToast();
  const owner = user.role === 'owner';
  const [s, setS] = useState<SettingsData | null>(null);
  useEffect(() => { api.settings().then(setS); }, []);
  if (!s) return <PageSkeleton />;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); api.settings().then(setS); } catch (e) { toast((e as Error).message, 'err'); }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle={owner ? 'Job sources, alerts, AI writing and your team.' : 'Only the owner can change workspace settings.'} />
      <div className="grid gap-5 lg:grid-cols-2">
        <SourcesSection s={s} owner={owner} onSave={(src) => run(() => api.saveSources({ ...src, companyBoards: undefined }), 'Sources saved')} />
        <div className="space-y-5">
          <AlertsSection s={s} owner={owner} onSave={(n) => run(() => api.saveNotify(n), 'Alerts saved')} onTest={() => run(() => api.testNotify(), 'Test message sent')} />
          <AiSection s={s} owner={owner} onSave={(k) => run(() => api.saveAiKey(k), 'AI key saved')} />
          <XSection s={s} owner={owner} onSave={(k) => run(() => api.saveXToken(k), k ? 'X token saved' : 'X token removed')} />
        </div>
        <CompanyBoardsSection s={s} owner={owner} onSave={(src) => run(() => api.saveSources({ companyBoards: src.companyBoards }), 'Careers pages saved')} />
        {owner && <TeamSection />}
        {owner && <BackupSection />}
        <AccountSection />
        <PasswordSection />
      </div>
    </>
  );
}

function SourcesSection({ s, owner, onSave }: { s: SettingsData; owner: boolean; onSave: (src: SettingsData['sources']) => void }) {
  const [src, setSrc] = useState(s.sources);
  const [channel, setChannel] = useState('');
  const [chTrack, setChTrack] = useState<Track>('ai');
  const boards: { key: 'myremotejobs' | 'remoteok' | 'weworkremotely' | 'remotive' | 'jobicy' | 'himalayas' | 'expertwoka' | 'hackernews' | 'arbeitnow'; name: string; track: Track; note: string }[] = [
    { key: 'myremotejobs', name: 'MyRemoteJobs', track: 'ai', note: 'Hand-picked remote & AI roles' },
    { key: 'remotive', name: 'Remotive', track: 'ai', note: 'Searched for AI trainer, annotation, RLHF, LLM evaluation' },
    { key: 'jobicy', name: 'Jobicy', track: 'ai', note: 'AI, LLM and data-annotation tags' },
    { key: 'himalayas', name: 'Himalayas', track: 'ai', note: 'Searched for AI trainer, annotation, RLHF, LLM evaluation' },
    { key: 'expertwoka', name: 'ExpertWoka', track: 'ai', note: 'The 60 newest AI training and expert roles, with the direct apply link from each listing' },
    { key: 'hackernews', name: 'Hacker News: Who is hiring?', track: 'frontend', note: 'Every company post in this month’s thread, with its apply links and emails' },
    { key: 'remoteok', name: 'Remote OK', track: 'frontend', note: 'Front-end, back-end, full-stack, React, Node, Go & TypeScript tags' },
    { key: 'weworkremotely', name: 'We Work Remotely', track: 'frontend', note: 'Front-end, back-end & full-stack categories' },
    { key: 'arbeitnow', name: 'Arbeitnow', track: 'frontend', note: 'Remote roles from its free job feed (mostly Europe)' },
  ];
  return (
    <Section
      title="Job sources"
      icon={<Radio size={15} />}
      actions={owner && <button className="btn-primary py-1.5 text-xs" onClick={() => onSave(src)}>Save</button>}
    >
      <p className="label">Telegram channels</p>
      <div className="mb-3 space-y-1.5">
        {src.telegramChannels.map((c) => (
          <div key={c.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
            <Toggle checked={c.enabled} onChange={(v) => setSrc({ ...src, telegramChannels: src.telegramChannels.map((x) => (x.id === c.id ? { ...x, enabled: v } : x)) })} label={`Enable ${c.name}`} />
            <span className="flex-1 text-sm text-zinc-200">@{c.name}</span>
            <span className={`chip ${TRACK_META[c.track].soft}`}>{TRACK_META[c.track].short}</span>
            {owner && <button className="btn-ghost px-1.5 py-1 hover:text-rose-300" onClick={() => setSrc({ ...src, telegramChannels: src.telegramChannels.filter((x) => x.id !== c.id) })}><Trash2 size={13} /></button>}
          </div>
        ))}
      </div>
      {owner && (
        <div className="mb-6 flex gap-2">
          <input className="input" placeholder="t.me/channel or @channel" value={channel} onChange={(e) => setChannel(e.target.value)} />
          <select className="input w-32" value={chTrack} onChange={(e) => setChTrack(e.target.value as Track)}>{TRACKS.map((t) => <option key={t} value={t}>{TRACK_META[t].short}</option>)}</select>
          <button className="btn-outline" onClick={() => { if (channel.trim()) { setSrc({ ...src, telegramChannels: [...src.telegramChannels, { id: uid(), name: channel.trim(), track: chTrack, enabled: true }] }); setChannel(''); } }}><Plus size={14} /></button>
        </div>
      )}
      <p className="label">Job boards</p>
      <div className="space-y-1.5">
        {boards.map((b) => (
          <div key={b.key} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5">
            <Toggle checked={src[b.key]} onChange={(v) => setSrc({ ...src, [b.key]: v })} label={`Enable ${b.name}`} />
            <div className="flex-1"><p className="text-sm text-zinc-200">{b.name}</p><p className="text-xs text-zinc-500">{b.note}</p></div>
            <span className={`chip ${TRACK_META[b.track].soft}`}>{TRACK_META[b.track].short}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}

const ATS_HELP: Record<Ats, string> = {
  ashby: 'jobs.ashbyhq.com/<slug>',
  greenhouse: 'boards.greenhouse.io/<slug>',
  lever: 'jobs.lever.co/<slug>',
};

function CompanyBoardsSection({ s, owner, onSave }: { s: SettingsData; owner: boolean; onSave: (src: SettingsData['sources']) => void }) {
  const [boards, setBoards] = useState(s.sources.companyBoards);
  const [form, setForm] = useState({ name: '', ats: 'greenhouse' as Ats, slug: '', track: 'ai' as Track });
  const patch = (id: string, p: Partial<(typeof boards)[number]>) => setBoards(boards.map((b) => (b.id === id ? { ...b, ...p } : b)));
  return (
    <Section
      title="AI platform careers pages"
      icon={<Building2 size={15} />}
      actions={owner && <button className="btn-primary py-1.5 text-xs" onClick={() => onSave({ ...s.sources, companyBoards: boards })}>Save</button>}
    >
      <p className="-mt-2 mb-4 text-sm text-zinc-500">Jobs posted straight on each platform's own careers page. Each one shows up in Job Scout under its platform name. Most platforms use Ashby, Greenhouse or Lever; the slug is the last part of their jobs URL.</p>
      <div className="mb-3 space-y-1.5">
        {boards.map((b) => (
          <div key={b.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
            <Toggle checked={b.enabled} onChange={(v) => patch(b.id, { enabled: v })} label={`Enable ${b.name}`} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-zinc-200">{b.name}</p>
              <p className="truncate font-mono text-[11px] text-zinc-500">{ATS_HELP[b.ats].replace('<slug>', b.slug)}</p>
            </div>
            <span className={`chip ${TRACK_META[b.track].soft}`}>{TRACK_META[b.track].short}</span>
            {owner && <button className="btn-ghost px-1.5 py-1 hover:text-rose-300" onClick={() => setBoards(boards.filter((x) => x.id !== b.id))} aria-label={`Remove ${b.name}`}><Trash2 size={13} /></button>}
          </div>
        ))}
      </div>
      {owner && (
        <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr_auto_auto]">
          <input className="input" placeholder="Platform name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className="input" value={form.ats} onChange={(e) => setForm({ ...form, ats: e.target.value as Ats })}>
            <option value="greenhouse">Greenhouse</option><option value="ashby">Ashby</option><option value="lever">Lever</option>
          </select>
          <input className="input font-mono text-xs" placeholder="slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          <select className="input w-auto" value={form.track} onChange={(e) => setForm({ ...form, track: e.target.value as Track })}>{TRACKS.map((t) => <option key={t} value={t}>{TRACK_META[t].short}</option>)}</select>
          <button className="btn-outline" aria-label="Add careers page" onClick={() => { if (form.name.trim() && form.slug.trim()) { setBoards([...boards, { id: uid(), ...form, name: form.name.trim(), slug: form.slug.trim(), enabled: true }]); setForm({ ...form, name: '', slug: '' }); } }}><Plus size={14} /></button>
        </div>
      )}
    </Section>
  );
}

function XSection({ s, owner, onSave }: { s: SettingsData; owner: boolean; onSave: (k: string) => void }) {
  const [key, setKey] = useState('');
  return (
    <Section title="X (Twitter) updates" icon={<AtSign size={15} />}>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">
        Each job site has an <span className="text-zinc-300">Updates</span> tab with its X account. To pull the latest posts in automatically, add an X API bearer token from{' '}
        <a className="text-zinc-300 underline underline-offset-4" href="https://developer.x.com/en/portal/dashboard" target="_blank" rel="noreferrer">developer.x.com</a>{' '}
        (reading posts needs a paid or pay-per-use plan). {s.x.hasToken ? <span className="text-emerald-300">Connected.</span> : 'Without one, you still get one-click links and pinned updates.'}
      </p>
      {owner && (
        <div className="flex gap-2">
          <input className="input font-mono text-xs" type="password" placeholder={s.x.hasToken ? 'Token saved — paste to replace' : 'X API bearer token'} value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn-outline" disabled={!key} onClick={() => { onSave(key); setKey(''); }}>Save</button>
          {s.x.hasToken && <button className="btn-ghost hover:text-rose-300" onClick={() => onSave('')}>Remove</button>}
        </div>
      )}
    </Section>
  );
}

function AccountSection() {
  const { user } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username);
  const dirty = name !== user.name || username !== user.username;
  return (
    <Section title="Your account" icon={<UserRound size={15} />}>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input className="input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <button className="btn-outline" disabled={!dirty} onClick={async () => {
          try { await api.updateMe({ name, username }); toast('Account updated — reloading'); setTimeout(() => location.reload(), 600); } catch (e) { toast((e as Error).message, 'err'); }
        }}>Update</button>
      </div>
    </Section>
  );
}

function AlertsSection({ s, owner, onSave, onTest }: { s: SettingsData; owner: boolean; onSave: (n: SettingsData['notify']) => void; onTest: () => void }) {
  const [n, setN] = useState(s.notify);
  return (
    <Section title="Telegram alerts" icon={<Bot size={15} />} actions={owner && <div className="flex gap-1.5"><button className="btn-outline py-1.5 text-xs" onClick={onTest} disabled={!s.notify.botToken}><Send size={13} /> Test</button><button className="btn-primary py-1.5 text-xs" onClick={() => onSave(n)}>Save</button></div>}>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">Get a message when new matching jobs appear. Create a bot with <span className="text-zinc-300">@BotFather</span>, send it a message, then put its token and your chat ID here.</p>
      <div className="mb-4 flex items-center gap-3"><Toggle checked={n.enabled} onChange={(v) => setN({ ...n, enabled: v })} label="Enable alerts" /><span className="text-sm text-zinc-300">Send alerts</span></div>
      <div className="grid gap-3">
        <Field label="Bot token"><input className="input font-mono text-xs" type="password" disabled={!owner} value={n.botToken} onChange={(e) => setN({ ...n, botToken: e.target.value })} placeholder="123456:ABC…" /></Field>
        <Field label="Chat ID"><input className="input font-mono text-xs" disabled={!owner} value={n.chatId} onChange={(e) => setN({ ...n, chatId: e.target.value })} placeholder="Your user or group chat ID" /></Field>
        <Field label="Alert for">
          <div className="flex gap-4">
            {TRACKS.map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" className="accent-violet-500" checked={n.tracks.includes(t)} onChange={(e) => setN({ ...n, tracks: e.target.checked ? [...n.tracks, t] : n.tracks.filter((x) => x !== t) })} />
                {TRACK_META[t].label}
              </label>
            ))}
          </div>
        </Field>
      </div>
    </Section>
  );
}

function AiSection({ s, owner, onSave }: { s: SettingsData; owner: boolean; onSave: (k: string) => void }) {
  const [key, setKey] = useState('');
  return (
    <Section title="AI writing (Claude)" icon={<KeyRound size={15} />}>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">
        Cover letters and answers are drafted with Claude. {s.ai.hasKey ? <span className="text-emerald-300">Connected{s.ai.keySource === 'env' ? ' via ANTHROPIC_API_KEY' : ''}.</span> : 'Without a key you get template drafts.'}
      </p>
      {owner && (
        <div className="flex gap-2">
          <input className="input font-mono text-xs" type="password" placeholder={s.ai.keySource === 'settings' ? 'Key saved — paste to replace' : 'Anthropic API key'} value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn-outline" disabled={!key} onClick={() => { onSave(key); setKey(''); }}>Save</button>
          {s.ai.keySource === 'settings' && <button className="btn-ghost hover:text-rose-300" onClick={() => onSave('')}>Remove</button>}
        </div>
      )}
    </Section>
  );
}

function TeamSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const [users, setUsers] = useState<User[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', username: '', password: '' });
  const [clients, setClients] = useState<Client[]>([]);
  const [assigning, setAssigning] = useState<User | null>(null);
  const load = () => { api.users().then(setUsers); api.clients().then(setClients); };
  useEffect(() => { load(); }, []);

  const add = async () => {
    try { await api.addUser(form); toast('Staff member added'); setAdding(false); setForm({ name: '', username: '', password: '' }); load(); }
    catch (e) { toast((e as Error).message, 'err'); }
  };

  return (
    <Section title="Team" icon={<Users size={15} />} actions={<button className="btn-outline py-1.5 text-xs" onClick={() => setAdding(true)}><Plus size={13} /> Add staff</button>}>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">Staff can apply, update sites and log earnings, and work on the clients you assign them to. Clients sign in through their invite link and see only their own dashboard. Everything shows in Activity.</p>
      <div className="divide-y divide-white/[0.05]">
        {users.map((u) => (
          <div key={u.id} className="flex items-center gap-3 py-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.06] text-xs font-semibold text-zinc-200">{u.name.slice(0, 1)}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-zinc-100">{u.name}</p>
              <p className="text-xs text-zinc-500">@{u.username} · since {fmtDate(u.createdAt)}</p>
              {u.role === 'assistant' && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {clients.filter((c) => c.staffIds.includes(u.id)).map((c) => <span key={c.id} className="chip bg-emerald-500/10 px-2 py-0 text-[11px] text-emerald-200 ring-emerald-400/20">{c.name}</span>)}
                  {!clients.some((c) => c.staffIds.includes(u.id)) && <span className="text-[11px] text-zinc-500">No clients</span>}
                  <button className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-violet-300 hover:bg-violet-500/10" onClick={() => setAssigning(u)}><UserCog size={12} /> Clients</button>
                </div>
              )}
            </div>
            <span className={`chip ${u.role === 'owner' ? 'bg-violet-500/10 text-violet-200 ring-violet-400/20' : 'bg-white/[0.04] text-zinc-300 ring-white/10'}`}>{u.role === 'assistant' ? 'staff' : u.role}</span>
            {u.role !== 'owner' && <button className="btn-ghost px-1.5 hover:text-rose-300" onClick={async () => { if (await confirm({ title: `Remove ${u.name}?`, message: 'They will no longer be able to sign in.', confirmLabel: 'Remove', danger: true })) { await api.removeUser(u.id); load(); } }}><Trash2 size={14} /></button>}
          </div>
        ))}
      </div>
      {assigning && <StaffClientsModal staff={assigning} clients={clients} onClose={() => setAssigning(null)} onSaved={load} />}
      {adding && (
        <Modal title="Add a staff member" onClose={() => setAdding(false)} footer={<><button className="btn-ghost" onClick={() => setAdding(false)}>Cancel</button><button className="btn-primary" onClick={add}>Add</button></>}>
          <div className="space-y-4">
            <Field label="Name"><input autoFocus className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Username"><input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
            <Field label="Temporary password"><input className="input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" /></Field>
          </div>
        </Modal>
      )}
    </Section>
  );
}

function BackupSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const restore = async (file: File) => {
    if (!(await confirm({ title: 'Restore this backup?', message: 'Everything here (accounts, sites, applications, drafts, CVs) will be replaced with the backup. You will need to sign in again with the accounts from the backup.', confirmLabel: 'Replace everything', danger: true }))) return;
    setBusy(true);
    try { await api.restoreBackup(file); toast('Backup restored — sign in again'); setTimeout(() => location.reload(), 900); }
    catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  return (
    <Section title="Backup & restore" icon={<DatabaseBackup size={15} />}>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">Download everything (accounts, sites, applications, drafts and CV files) as one file, or load a backup to move your data to another copy of Job Hub.</p>
      <div className="flex flex-wrap gap-2">
        <a className="btn-outline" href="/api/admin/backup"><Download size={14} /> Download backup</a>
        <label className={`btn-outline cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          <Upload size={14} /> {busy ? 'Restoring…' : 'Restore from file'}
          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restore(f); }} />
        </label>
      </div>
    </Section>
  );
}

function PasswordSection() {
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  return (
    <Section title="Your password" icon={<KeyRound size={15} />}>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input className="input" type="password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} />
        <input className="input" type="password" placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} />
        <button className="btn-outline" disabled={!cur || !next} onClick={async () => {
          try { await api.changePassword(cur, next); toast('Password changed'); setCur(''); setNext(''); } catch (e) { toast((e as Error).message, 'err'); }
        }}>Update</button>
      </div>
    </Section>
  );
}

/** Choose which clients one staff member works on (reassigning them between clients). */
function StaffClientsModal({ staff, clients, onClose, onSaved }: { staff: User; clients: Client[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const before = clients.filter((c) => c.staffIds.includes(staff.id)).map((c) => c.id);
  const [ids, setIds] = useState(before);
  const [busy, setBusy] = useState(false);
  const changed = clients.filter((c) => ids.includes(c.id) !== before.includes(c.id));
  const save = async () => {
    setBusy(true);
    try {
      for (const c of changed) {
        const staffIds = ids.includes(c.id) ? [...c.staffIds, staff.id] : c.staffIds.filter((x) => x !== staff.id);
        await api.saveClient(c.id, { staffIds });
      }
      toast(`${staff.name}’s clients updated`);
      onSaved();
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); setBusy(false); }
  };
  return (
    <Modal title={`${staff.name}’s clients`} onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !changed.length} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <p className="mb-4 text-sm text-zinc-400">Tick the clients {staff.name} works on. Untick one to take them off it; they lose access straight away.</p>
      {!clients.length ? <p className="text-sm text-zinc-500">No clients yet.</p> : (
        <div className="space-y-1.5">
          {clients.map((c) => {
            const on = ids.includes(c.id);
            const others = c.staff.filter((s) => s.id !== staff.id).map((s) => s.name);
            return (
              <button key={c.id} type="button" onClick={() => setIds(on ? ids.filter((x) => x !== c.id) : [...ids, c.id])}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${on ? 'border-violet-400/40 bg-violet-500/10' : 'border-white/[0.07] hover:border-white/[0.14]'}`}>
                <span className="min-w-0 flex-1"><span className="block text-sm text-zinc-100">{c.name}</span><span className="text-xs text-zinc-500">{others.length ? `Also: ${others.join(', ')}` : 'No other staff'}</span></span>
                <span className={`grid h-[18px] w-[18px] place-items-center rounded-md border ${on ? 'border-violet-400 bg-violet-500 text-[#fff]' : 'border-white/20'}`}>{on && <Check size={12} strokeWidth={3} />}</span>
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
