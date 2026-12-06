import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, AtSign, ClipboardCheck, ExternalLink, Heart, Lightbulb, Link2, Loader2, NotebookPen, Pin, Plus, RefreshCw, Repeat2, Search, Trash2, Wallet } from 'lucide-react';
import { api, type Assessment, type Earning, type Region, type Site, type SiteStatus, type TweetsResponse } from '../api';
import { useAuth } from '../auth';
import { CopyButton, Favicon, Field, OpenLink, SaveBadge, Section, STATUS_META, Tabs, fmtDate, money, timeAgo, today, uid, useAutosave, useTrack, trackPath, PageSkeleton, Skeleton, useConfirm } from '../components/ui';

type Tab = 'info' | 'updates' | 'earnings' | 'assessments';

export default function SiteDetail() {
  const { id } = useParams();
  const track = useTrack();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [site, setSite] = useState<Site | null>(null);
  const [tab, setTab] = useState<Tab>('info');

  useEffect(() => { api.site(id!).then(setSite); }, [id]);
  const status = useAutosave(site, api.saveSite);

  if (!site) return <PageSkeleton />;
  const update = (patch: Partial<Site>) => setSite({ ...site, ...patch });

  const remove = async () => {
    if (!(await confirm({ title: `Delete ${site.name}?`, message: 'Its notes, links, earnings and assessments go with it. This can’t be undone.', danger: true }))) return;
    await api.deleteSite(site.id);
    navigate(`/${trackPath(track)}/sites`);
  };

  return (
    <>
      <Link to={`/${trackPath(track)}/sites`} className="mb-5 inline-flex items-center gap-1.5 text-sm text-zinc-500 transition hover:text-zinc-200">
        <ArrowLeft size={15} /> All sites
      </Link>

      <div className="card mb-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Favicon url={site.url} name={site.name} size={52} />
            <div className="min-w-0 flex-1">
              <input className="w-full bg-transparent text-2xl font-semibold tracking-tight text-white outline-none" value={site.name} onChange={(e) => update({ name: e.target.value })} />
              <input className="w-full max-w-md bg-transparent text-sm text-zinc-500 outline-none placeholder:text-zinc-600" placeholder="Add website — https://" value={site.url} onChange={(e) => update({ url: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SaveBadge status={status} />
            {site.url && <a href={site.url} target="_blank" rel="noreferrer" className="btn-primary"><ExternalLink size={15} /> Open site</a>}
          </div>
        </div>
        <div className="mt-5 grid gap-4 border-t border-white/[0.06] pt-5 sm:grid-cols-3">
          <Field label="Status">
            <select className="input" value={site.status} onChange={(e) => update({ status: e.target.value as SiteStatus })}>
              {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Group">
            <select className="input" value={site.region} onChange={(e) => update({ region: e.target.value as Region })}>
              <option value="nigerian">Nigerian</option>
              <option value="global">Non-Nigerian</option>
            </select>
          </Field>
          <Field label="Account email used">
            <div className="flex items-center gap-1">
              <input className="input" placeholder="Which email is this account on?" value={site.accountEmail} onChange={(e) => update({ accountEmail: e.target.value })} />
              <CopyButton value={site.accountEmail} />
            </div>
          </Field>
        </div>
      </div>

      <div className="mb-5">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'info', label: 'Links & notes' },
            { id: 'updates', label: <><AtSign size={13} /> Updates</>, count: site.updates.length || undefined },
            { id: 'assessments', label: 'Assessments', count: site.assessments.length },
            { id: 'earnings', label: 'Earnings', count: site.earnings.length },
          ]}
        />
      </div>

      {tab === 'info' && <InfoTab site={site} update={update} />}
      {tab === 'updates' && <UpdatesTab site={site} update={update} />}
      {tab === 'assessments' && <AssessmentsTab site={site} update={update} />}
      {tab === 'earnings' && <EarningsTab site={site} update={update} />}

      {user.role === 'owner' && (
        <button onClick={remove} className="btn-danger mt-8"><Trash2 size={15} /> Delete this site</button>
      )}
    </>
  );
}

function InfoTab({ site, update }: { site: Site; update: (p: Partial<Site>) => void }) {
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [hint, setHint] = useState('');

  const addLink = () => {
    if (!linkUrl.trim()) return;
    const url = /^https?:\/\//.test(linkUrl) ? linkUrl.trim() : `https://${linkUrl.trim()}`;
    update({ links: [...site.links, { id: uid(), label: linkLabel.trim() || url, url }] });
    setLinkLabel(''); setLinkUrl('');
  };
  const addHint = () => {
    if (!hint.trim()) return;
    update({ hints: [...site.hints, { id: uid(), text: hint.trim(), done: false }] });
    setHint('');
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Links" icon={<Link2 size={15} />}>
        <div className="space-y-1">
          {site.links.map((l) => (
            <div key={l.id} className="group flex items-center gap-2 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.03]">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-200">{l.label}</p>
                <p className="truncate text-xs text-zinc-500">{l.url}</p>
              </div>
              <OpenLink href={l.url} />
              <CopyButton value={l.url} />
              <button className="btn-ghost px-2 py-1.5 hover:text-rose-300" onClick={() => update({ links: site.links.filter((x) => x.id !== l.id) })}><Trash2 size={14} /></button>
            </div>
          ))}
          {!site.links.length && <p className="px-2 text-sm text-zinc-500">Dashboards, onboarding pages, assessments, payout pages…</p>}
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input className="input sm:w-36" placeholder="Label" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} />
          <input className="input" placeholder="URL" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLink()} />
          <button className="btn-outline shrink-0" onClick={addLink}><Plus size={14} /> Add</button>
        </div>
      </Section>

      <Section title="Hints & tips" icon={<Lightbulb size={15} />}>
        <div className="space-y-1">
          {site.hints.map((h) => (
            <label key={h.id} className="group flex cursor-pointer items-start gap-3 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.03]">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-violet-500" checked={h.done} onChange={() => update({ hints: site.hints.map((x) => (x.id === h.id ? { ...x, done: !x.done } : x)) })} />
              <span className={`flex-1 text-sm ${h.done ? 'text-zinc-600 line-through' : 'text-zinc-300'}`}>{h.text}</span>
              <button className="text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={(e) => { e.preventDefault(); update({ hints: site.hints.filter((x) => x.id !== h.id) }); }}><Trash2 size={14} /></button>
            </label>
          ))}
          {!site.hints.length && <p className="px-2 text-sm text-zinc-500">What to select, what to avoid, assessment advice…</p>}
        </div>
        <div className="mt-4 flex gap-2">
          <input className="input" placeholder="Add a hint and press Enter" value={hint} onChange={(e) => setHint(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addHint()} />
          <button className="btn-outline shrink-0" onClick={addHint}><Plus size={14} /> Add</button>
        </div>
      </Section>

      <Section title="General info" icon={<NotebookPen size={15} />} className="lg:col-span-2">
        <textarea
          className="input min-h-48 resize-y leading-relaxed"
          placeholder="Pay rates, project names, onboarding progress, payout method, contact person…"
          value={site.notes}
          onChange={(e) => update({ notes: e.target.value })}
        />
      </Section>
    </div>
  );
}

const ASSESS_CLS: Record<Assessment['status'], string> = {
  pending: 'bg-amber-500/10 text-amber-300 ring-amber-400/20',
  passed: 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20',
  failed: 'bg-rose-500/10 text-rose-300 ring-rose-400/20',
};

function AssessmentsTab({ site, update }: { site: Site; update: (p: Partial<Site>) => void }) {
  const [draft, setDraft] = useState<Omit<Assessment, 'id'>>({ name: '', date: today(), status: 'pending', score: '', note: '' });
  const add = () => {
    if (!draft.name.trim()) return;
    update({ assessments: [...site.assessments, { ...draft, id: uid() }] });
    setDraft({ name: '', date: today(), status: 'pending', score: '', note: '' });
  };
  const set = (id: string, patch: Partial<Assessment>) => update({ assessments: site.assessments.map((a) => (a.id === id ? { ...a, ...patch } : a)) });

  return (
    <Section title="Assessments & tests" icon={<ClipboardCheck size={15} />}>
      <div className="mb-5 grid gap-2 sm:grid-cols-[1fr_150px_130px_100px_auto]">
        <input className="input" placeholder="e.g. Coding assessment, AI interview" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input className="input" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        <select className="input" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Assessment['status'] })}>
          <option value="pending">Pending</option><option value="passed">Passed</option><option value="failed">Failed</option>
        </select>
        <input className="input" placeholder="Score" value={draft.score} onChange={(e) => setDraft({ ...draft, score: e.target.value })} />
        <button className="btn-primary" onClick={add}><Plus size={14} /> Log</button>
      </div>
      <div className="divide-y divide-white/[0.05]">
        {[...site.assessments].sort((a, b) => b.date.localeCompare(a.date)).map((a) => (
          <div key={a.id} className="group flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-zinc-200">{a.name}</p>
              <input className="w-full bg-transparent text-xs text-zinc-500 outline-none placeholder:text-zinc-700" placeholder="Add a note…" value={a.note} onChange={(e) => set(a.id, { note: e.target.value })} />
            </div>
            <span className="font-mono text-xs text-zinc-500">{fmtDate(a.date)}</span>
            {a.score && <span className="font-mono text-xs text-zinc-300">{a.score}</span>}
            <select className={`chip cursor-pointer appearance-none bg-transparent pr-2.5 outline-none ${ASSESS_CLS[a.status]}`} value={a.status} onChange={(e) => set(a.id, { status: e.target.value as Assessment['status'] })}>
              <option value="pending">Pending</option><option value="passed">Passed</option><option value="failed">Failed</option>
            </select>
            <button className="text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={() => update({ assessments: site.assessments.filter((x) => x.id !== a.id) })}><Trash2 size={14} /></button>
          </div>
        ))}
        {!site.assessments.length && <p className="py-4 text-sm text-zinc-500">No assessments logged yet.</p>}
      </div>
    </Section>
  );
}

function EarningsTab({ site, update }: { site: Site; update: (p: Partial<Site>) => void }) {
  const [draft, setDraft] = useState({ date: today(), amount: '', currency: 'USD' as Earning['currency'], hours: '', note: '' });
  const add = () => {
    const amount = Number(draft.amount);
    if (!amount) return;
    update({ earnings: [...site.earnings, { id: uid(), date: draft.date, amount, currency: draft.currency, hours: Number(draft.hours) || null, note: draft.note }] });
    setDraft({ ...draft, amount: '', hours: '', note: '' });
  };
  const totals = (['USD', 'NGN'] as const).map((c) => ({ c, sum: site.earnings.filter((e) => e.currency === c).reduce((a, e) => a + e.amount, 0) })).filter((t) => t.sum);
  const hours = site.earnings.reduce((a, e) => a + (e.hours ?? 0), 0);

  return (
    <Section
      title="Earnings & payouts"
      icon={<Wallet size={15} />}
      actions={<div className="flex gap-4 font-mono text-sm">{totals.map((t) => <span key={t.c} className="text-emerald-300">{money(t.sum, t.c)}</span>)}{hours > 0 && <span className="text-zinc-400">{hours}h</span>}</div>}
    >
      <div className="mb-5 grid gap-2 sm:grid-cols-[150px_120px_90px_90px_1fr_auto]">
        <input className="input" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        <input className="input" type="number" min={0} placeholder="Amount" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
        <select className="input" value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as Earning['currency'] })}><option>USD</option><option>NGN</option></select>
        <input className="input" type="number" min={0} placeholder="Hours" value={draft.hours} onChange={(e) => setDraft({ ...draft, hours: e.target.value })} />
        <input className="input" placeholder="Note (project, payout ref…)" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn-primary" onClick={add}><Plus size={14} /> Log</button>
      </div>
      <div className="divide-y divide-white/[0.05]">
        {[...site.earnings].sort((a, b) => b.date.localeCompare(a.date)).map((e) => (
          <div key={e.id} className="group flex items-center gap-4 py-2.5 text-sm">
            <span className="w-24 font-mono text-xs text-zinc-500">{fmtDate(e.date)}</span>
            <span className="flex-1 truncate text-zinc-400">{e.note || '—'}</span>
            {e.hours && <span className="font-mono text-xs text-zinc-500">{e.hours}h</span>}
            <span className="font-mono font-medium text-emerald-300">{money(e.amount, e.currency)}</span>
            <button className="text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={() => update({ earnings: site.earnings.filter((x) => x.id !== e.id) })}><Trash2 size={14} /></button>
          </div>
        ))}
        {!site.earnings.length && <p className="py-4 text-sm text-zinc-500">No earnings logged yet. They roll up into the Earnings page.</p>}
      </div>
    </Section>
  );
}

const cleanHandle = (h: string) => h.trim().replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
const xSearch = (q: string, f = 'live') => `https://x.com/search?q=${encodeURIComponent(q)}&f=${f}`;

/** X / Twitter: quick links, auto-pulled posts (with an API token) and pinned updates. */
function UpdatesTab({ site, update }: { site: Site; update: (p: Partial<Site>) => void }) {
  const { user } = useAuth();
  const handle = cleanHandle(site.twitter);
  const [feed, setFeed] = useState<TweetsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ text: '', url: '', date: today() });

  const load = async (force = false) => {
    setLoading(true);
    try { setFeed(await api.tweets(site.id, force)); } finally { setLoading(false); }
  };
  // Wait for the handle to be saved (autosave runs ~600ms after typing) before pulling.
  useEffect(() => { const t = setTimeout(() => load(), handle ? 900 : 0); return () => clearTimeout(t); }, [handle]); // eslint-disable-line react-hooks/exhaustive-deps

  const pin = () => {
    if (!form.text.trim() && !form.url.trim()) return;
    update({ updates: [{ id: uid(), date: form.date, text: form.text.trim() || form.url.trim(), url: form.url.trim(), by: user.name }, ...site.updates] });
    setForm({ text: '', url: '', date: today() });
  };

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <div className="space-y-5 lg:col-span-3">
        <Section title="X account" icon={<AtSign size={15} />}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1">
              <span className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-zinc-500">@</span>
              <input className="input pl-7" placeholder="handle, e.g. mercor_ai" value={site.twitter} onChange={(e) => update({ twitter: cleanHandle(e.target.value) })} />
            </div>
            {!handle && <a className="btn-outline" href={xSearch(site.name, 'user')} target="_blank" rel="noreferrer"><Search size={14} /> Find on X</a>}
          </div>
          {handle && (
            <div className="mt-3 flex flex-wrap gap-2">
              <a className="btn-outline py-1.5 text-xs" href={`https://x.com/${handle}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Profile</a>
              <a className="btn-outline py-1.5 text-xs" href={xSearch(`from:${handle}`)} target="_blank" rel="noreferrer"><RefreshCw size={13} /> Latest posts</a>
              <a className="btn-outline py-1.5 text-xs" href={xSearch(`(@${handle} OR "${site.name}") -from:${handle}`)} target="_blank" rel="noreferrer"><Search size={13} /> What people say</a>
              <a className="btn-outline py-1.5 text-xs" href={xSearch(`"${site.name}" (pay OR payment OR onboarding OR assessment OR project)`)} target="_blank" rel="noreferrer"><Search size={13} /> Pay & project chatter</a>
            </div>
          )}
        </Section>

        <Section
          title="Latest posts"
          icon={<RefreshCw size={15} />}
          actions={handle && feed && !feed.needsToken && <button className="btn-ghost py-1 text-xs" disabled={loading} onClick={() => load(true)}>{loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Refresh</button>}
        >
          {!handle ? (
            <p className="text-sm text-zinc-500">Add the platform’s X handle above to follow its posts.</p>
          ) : !feed ? (
            <div className="space-y-2"><Skeleton className="h-14 rounded-xl" /><Skeleton className="h-14 rounded-xl" /></div>
          ) : feed.needsToken ? (
            <div className="rounded-xl border border-dashed border-white/10 p-4 text-sm text-zinc-400">
              Posts can be pulled in here automatically once an X API token is added in <Link to="/settings" className="text-zinc-200 underline underline-offset-4">Settings → X updates</Link>. Until then, use <a className="text-zinc-200 underline underline-offset-4" href={xSearch(`from:${handle}`)} target="_blank" rel="noreferrer">Latest posts</a> and pin anything important on the right.
            </div>
          ) : (
            <>
              {feed.error && <p className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{feed.error}</p>}
              <div className="divide-y divide-white/[0.05]">
                {feed.tweets.map((t) => (
                  <div key={t.id} className="py-3">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-200">{t.text}</p>
                    <div className="mt-2 flex items-center gap-4 text-xs text-zinc-500">
                      <span>{timeAgo(t.createdAt)}</span>
                      {t.likes !== undefined && <span className="inline-flex items-center gap-1"><Heart size={11} />{t.likes}</span>}
                      {t.reposts !== undefined && <span className="inline-flex items-center gap-1"><Repeat2 size={12} />{t.reposts}</span>}
                      <a href={t.url} target="_blank" rel="noreferrer" className="hover:text-zinc-200">Open</a>
                      <button className="hover:text-zinc-200" onClick={() => update({ updates: [{ id: uid(), date: t.createdAt.slice(0, 10), text: t.text, url: t.url, by: user.name }, ...site.updates] })}><Pin size={11} className="mr-1 inline" />Pin</button>
                    </div>
                  </div>
                ))}
                {!feed.tweets.length && !feed.error && <p className="py-2 text-sm text-zinc-500">No recent posts.</p>}
              </div>
              <p className="mt-2 text-[11px] text-zinc-600">Fetched {timeAgo(feed.at)} · cached for 30 minutes</p>
            </>
          )}
        </Section>
      </div>

      <div className="lg:col-span-2">
        <Section title="Pinned updates" icon={<Pin size={15} />}>
          <p className="-mt-2 mb-3 text-sm text-zinc-500">Keep the news that matters — new projects, pay changes, onboarding waves — with the link to the post.</p>
          <div className="mb-4 space-y-2">
            <textarea className="input min-h-20 resize-y text-sm" placeholder="What happened? e.g. “Opened a new coding project, $50/hr”" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
            <div className="grid gap-2">
              <input className="input text-sm" placeholder="Link to the post (optional)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
              <input className="input text-sm" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <button className="btn-primary w-full justify-center" onClick={pin}><Pin size={14} /> Pin update</button>
          </div>
          <div className="space-y-2">
            {[...site.updates].sort((a, b) => b.date.localeCompare(a.date)).map((u) => (
              <div key={u.id} className="group rounded-xl border border-white/[0.06] bg-black/20 p-3">
                <p className="whitespace-pre-line text-sm text-zinc-200">{u.text}</p>
                <div className="mt-1.5 flex items-center gap-3 text-[11px] text-zinc-500">
                  <span className="font-mono">{fmtDate(u.date)}</span>
                  <span>{u.by}</span>
                  {u.url && <a href={u.url} target="_blank" rel="noreferrer" className="hover:text-zinc-200">Open post</a>}
                  <button className="ml-auto opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={() => update({ updates: site.updates.filter((x) => x.id !== u.id) })} aria-label="Remove update"><Trash2 size={12} /></button>
                </div>
              </div>
            ))}
            {!site.updates.length && <p className="text-sm text-zinc-500">No pinned updates yet.</p>}
          </div>
        </Section>
      </div>
    </div>
  );
}
