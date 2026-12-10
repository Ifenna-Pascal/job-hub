import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark, BookmarkCheck, CheckCircle2, DollarSign, EyeOff, Globe, MapPin, PenLine, Radar, RefreshCw, Search, Send, SlidersHorizontal, Sparkles, X, ExternalLink,
} from 'lucide-react';
import { api, type FilterSettings, type Job, type JobDetails, type JobStatus, type JobsResponse, type Region, type Track } from '../api';
import { CopyButton, Empty, Field, Modal, Overlay, PageHeader, Tabs, TrackEyebrow, timeAgo, useToast, useTrack, Loader, Skeleton } from '../components/ui';
import { DraftModal, LogApplicationModal } from '../components/dialogs';

type Tab = 'matches' | 'saved' | 'applied' | 'all' | 'hidden';
type Sort = 'newest' | 'match' | 'pay';

const SOURCE_LABEL: Record<string, string> = { telegram: 'Telegram', myremotejobs: 'MyRemoteJobs', remoteok: 'Remote OK', weworkremotely: 'We Work Remotely', company: 'Careers page', remotive: 'Remotive', jobicy: 'Jobicy', himalayas: 'Himalayas', expertwoka: 'ExpertWoka', hackernews: 'Hacker News', arbeitnow: 'Arbeitnow' };
/** Where a job came from, with each Telegram channel as its own source ("telegram:GigFinderNG"). */
const sourceKeys = (j: Job) => j.sources.flatMap((s) =>
  s !== 'telegram' ? [s] : j.telegram?.some((p) => !p.site) ? j.telegram.filter((p) => !p.site).map((p) => `telegram:${p.channel}`) : j.channel ? [`telegram:${j.channel}`] : [s]);
const sourceKeyLabel = (k: string) => (k.startsWith('telegram:') ? `${k.slice(9)} · Telegram` : SOURCE_LABEL[k] ?? k);

export default function Scout() {
  const track = useTrack();
  const toast = useToast();
  const [data, setData] = useState<JobsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('matches');
  const [sort, setSort] = useState<Sort>('newest');
  const [q, setQ] = useState('');
  const [source, setSource] = useState('all');
  const [platform, setPlatform] = useState('all');
  const [region, setRegion] = useState<'all' | Region>(() => (localStorage.getItem('scout-region') as Region | null) ?? 'all');
  const pickRegion = (r: 'all' | Region) => { setRegion(r); setPlatform('all'); setSource('all'); localStorage.setItem('scout-region', r); };
  const [minPay, setMinPay] = useState('');
  const [selected, setSelected] = useState<Job | null>(null);
  const [showFilter, setShowFilter] = useState(false);
  const [logging, setLogging] = useState<Job | null>(null);
  const [drafting, setDrafting] = useState<Job | null>(null);

  const load = useCallback(() => api.jobs(track).then(setData), [track]);
  useEffect(() => { setData(null); setTab('matches'); setSource('all'); setPlatform('all'); load(); }, [load]);
  useEffect(() => {
    if (!data?.scraping) return;
    const t = setTimeout(load, 2500);
    return () => clearTimeout(t);
  }, [data, load]);

  const refresh = async () => {
    setRefreshing(true);
    try { await api.refreshJobs(); await load(); toast('Jobs refreshed'); }
    catch (e) { toast((e as Error).message, 'err'); }
    finally { setRefreshing(false); }
  };

  const patchJob = (id: string, patch: Partial<Job>) => {
    setData((d) => d && { ...d, jobs: d.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) });
    setSelected((s) => (s?.id === id ? { ...s, ...patch } : s));
  };
  const setStatus = async (job: Job, status: JobStatus | null) => {
    await api.setJobState(job.id, status);
    patchJob(job.id, { status });
  };

  const isMatch = (j: Job) => !!data && j.match.score >= data.minScore;

  const inTab = (j: Job, t: Tab = tab) =>
    t === 'matches' ? isMatch(j) && j.status !== 'hidden' && !j.applicationId
    : t === 'saved' ? j.status === 'saved'
    : t === 'applied' ? !!j.applicationId
    : t === 'all' ? j.status !== 'hidden'
    : j.status === 'hidden';

  /** Jobs in the chosen region (Nigerian platforms vs everything else). */
  const regional = useMemo(() => (data?.jobs ?? []).filter((j) => track === 'frontend' || region === 'all' || j.region === region), [data, region, track]);

  const counts = useMemo(() => {
    const n = (t: Tab) => regional.filter((j) => inTab(j, t)).length;
    return { matches: n('matches'), saved: n('saved'), applied: n('applied'), all: n('all'), hidden: n('hidden') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regional, data?.minScore]);

  /** Region counts for the current tab. */
  const regionCounts = useMemo(() => {
    const jobs = (data?.jobs ?? []).filter((j) => inTab(j));
    return { all: jobs.length, nigerian: jobs.filter((j) => j.region === 'nigerian').length, global: jobs.filter((j) => j.region !== 'nigerian').length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tab]);

  const list = useMemo(() => {
    const needle = q.toLowerCase();
    const min = Number(minPay) || 0;
    return regional
      .filter((j) => {
        if (!inTab(j)) return false;
        if (source !== 'all' && !sourceKeys(j).includes(source)) return false;
        if (platform !== 'all' && j.platform !== platform) return false;
        if (min && (j.payMax ?? 0) < min) return false;
        if (needle && !`${j.title} ${j.company} ${j.tags.join(' ')} ${j.overview}`.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) =>
        sort === 'match' ? b.match.score - a.match.score
        : sort === 'pay' ? (b.payMax ?? -1) - (a.payMax ?? -1)
        : new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime(),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regional, tab, sort, q, source, platform, minPay]);

  /** Platforms present in the current tab, region and source (ignoring the platform filter), busiest first. */
  const platforms = useMemo(() => {
    const c = new Map<string, number>();
    for (const j of regional) if (inTab(j) && (source === 'all' || sourceKeys(j).includes(source))) c.set(j.platform, (c.get(j.platform) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regional, tab, source]);

  /** Sources present in the current tab and region, busiest first. */
  const sourceCounts = useMemo(() => {
    const c = new Map<string, number>();
    let all = 0;
    for (const j of regional) {
      if (!inTab(j)) continue;
      all++;
      for (const k of new Set(sourceKeys(j))) c.set(k, (c.get(k) ?? 0) + 1);
    }
    return { all, list: [...c.entries()].sort((a, b) => b[1] - a[1]) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regional, tab]);
  const total = platforms.reduce((a, [, n]) => a + n, 0);

  const busy = refreshing || data?.scraping;

  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Job Scout"
        subtitle={data?.lastScrape ? <>Updated {timeAgo(data.lastScrape.at)} · auto-refreshes every 2 hours · <Link to="/settings" className="text-zinc-300 underline decoration-white/20 underline-offset-4 hover:decoration-white/60">manage sources</Link></> : 'Pulling jobs from your sources…'}
        actions={
          <>
            <button className="btn-outline" onClick={() => setShowFilter(true)}><SlidersHorizontal size={15} /> Match rules</button>
            <button className="btn-primary" onClick={refresh} disabled={busy}>
              <RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> {busy ? 'Scouting…' : 'Refresh'}
            </button>
          </>
        }
      />

      {data?.lastScrape?.errors.length ? (
        <div className="mb-5 rounded-xl border border-amber-400/20 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-200">
          Some sources failed last time: {data.lastScrape.errors.join(' · ')}
        </div>
      ) : null}

      {track !== 'frontend' && <div className="mb-4 inline-flex rounded-xl bg-white/[0.03] p-1 ring-1 ring-white/[0.07]">
        {([
          ['all', 'All regions', regionCounts.all],
          ['nigerian', '🇳🇬 Nigerian', regionCounts.nigerian],
          ['global', '🌍 Non-Nigerian', regionCounts.global],
        ] as const).map(([id, label, n]) => (
          <button
            key={id}
            onClick={() => pickRegion(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition ${region === id ? 'bg-white/[0.1] text-white shadow-sm ring-1 ring-white/10' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            {label}
            <span className="font-mono text-[11px] text-zinc-500">{n}</span>
          </button>
        ))}
      </div>}

      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'matches', label: <><Sparkles size={14} className="text-violet-300" /> Matches</>, count: counts.matches },
            { id: 'saved', label: 'Saved', count: counts.saved },
            { id: 'applied', label: 'Applied', count: counts.applied },
            { id: 'all', label: 'All jobs', count: counts.all },
            { id: 'hidden', label: 'Hidden', count: counts.hidden },
          ]}
        />
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
          <input className="input pl-9" placeholder="Search title, company, skills…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="relative">
          <DollarSign size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
          <input className="input w-36 pl-8" type="number" min={0} placeholder="Min $/hr" value={minPay} onChange={(e) => setMinPay(e.target.value)} />
        </div>
        <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="newest">Newest first</option>
          <option value="match">Best match</option>
          <option value="pay">Highest pay</option>
        </select>
      </div>

      {sourceCounts.list.length > 1 && (
        <div className="mb-4">
          <p className="label mb-2">Source — where the job was found</p>
          <div className="flex flex-wrap gap-1.5">
            {[['all', sourceCounts.all] as [string, number], ...sourceCounts.list].map(([k, n]) => (
              <button
                key={k}
                onClick={() => { setSource(k); setPlatform('all'); }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ring-1 transition ${source === k ? 'bg-white text-zinc-900 ring-white' : 'bg-white/[0.03] text-zinc-300 ring-white/[0.07] hover:bg-white/[0.07]'}`}
              >
                {k === 'all' ? 'All sources' : sourceKeyLabel(k)}
                <span className="font-mono text-[10px] text-zinc-500">{n}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {platforms.length > 1 && (
        <div className="mb-5">
          <p className="label mb-2">Platform</p>
          <div className="flex flex-wrap gap-1.5">
            {[['all', total] as [string, number], ...platforms.slice(0, 18)].map(([p, n]) => (
              <button
                key={p}
                onClick={() => setPlatform(p)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ring-1 transition ${platform === p ? 'bg-white text-zinc-900 ring-white' : 'bg-white/[0.03] text-zinc-300 ring-white/[0.07] hover:bg-white/[0.07]'}`}
              >
                {p === 'all' ? 'All platforms' : p}
                <span className={`font-mono text-[10px] ${platform === p ? 'text-zinc-500' : 'text-zinc-500'}`}>{n}</span>
              </button>
            ))}
            {platforms.length > 18 && (
              <select className="input h-[26px] w-auto py-0 text-xs" value={platforms.slice(18).some(([p]) => p === platform) ? platform : ''} onChange={(e) => e.target.value && setPlatform(e.target.value)}>
                <option value="">+{platforms.length - 18} more…</option>
                {platforms.slice(18).map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
              </select>
            )}
          </div>
        </div>
      )}

      {!data ? (
        <div className="grid gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      ) : !list.length ? (
        data.scraping ? (
          <Loader label="Scouting jobs from every source" className="min-h-[30vh]" />
        ) : (
          <Empty icon={<Radar size={22} />} title="Nothing here yet">
            {tab === 'matches' ? 'No new matches right now. Refresh, or loosen the match rules.' : 'Jobs you mark will show up here.'}
          </Empty>
        )
      ) : (
        <div className="grid gap-2.5">
          {list.map((j, i) => (
            <JobCard
              key={j.id}
              job={j}
              index={i}
              match={isMatch(j)}
              onOpen={() => setSelected(j)}
              onStatus={(s) => setStatus(j, s)}
              onApplied={() => setLogging(j)}
            />
          ))}
        </div>
      )}

      {selected && (
        <JobDrawer
          job={selected}
          onClose={() => setSelected(null)}
          onStatus={(s) => setStatus(selected, s)}
          onApplied={() => setLogging(selected)}
          onDraft={() => setDrafting(selected)}
        />
      )}
      {logging && <LogApplicationModal track={track} job={logging} onClose={() => setLogging(null)} onSaved={(a) => patchJob(logging.id, { applicationId: a.id, status: 'applied' })} />}
      {drafting && <DraftModal track={track} job={drafting} onClose={() => setDrafting(null)} />}
      {showFilter && <FilterModal track={track} onClose={() => setShowFilter(false)} onSaved={load} />}
    </>
  );
}

function PayBadge({ job }: { job: Job }) {
  if (!job.pay) return <span className="text-xs text-zinc-600">Pay not listed</span>;
  return <span className="chip bg-emerald-500/10 font-mono text-emerald-300 ring-emerald-400/20">{job.pay}</span>;
}

function JobCard({ job, index, match, onOpen, onStatus, onApplied }: { job: Job; index: number; match: boolean; onOpen: () => void; onStatus: (s: JobStatus | null) => void; onApplied: () => void }) {
  return (
    <div
      onClick={onOpen}
      style={{ animationDelay: `${Math.min(index, 12) * 20}ms` }}
      className="card card-hover animate-rise group cursor-pointer p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-violet-500/10 px-1.5 py-0.5 font-medium text-violet-200 ring-1 ring-violet-400/20">{job.platform}</span>
            <span className="text-zinc-700">•</span>
            <span>{timeAgo(job.postedAt)}</span>
            {job.location && <><span className="text-zinc-700">•</span><span className="inline-flex items-center gap-1"><MapPin size={11} />{job.location}</span></>}
            {sourceKeys(job).map((k) => <span key={k} className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-zinc-500 ring-1 ring-white/[0.05]">{k.startsWith('telegram:') ? `@${k.slice(9)}` : SOURCE_LABEL[k] ?? k}</span>)}
          </div>
          <h3 className="text-[15px] font-semibold text-zinc-100 transition group-hover:text-white">{job.title}</h3>
          {job.overview && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-zinc-500">{job.overview}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PayBadge job={job} />
            {match && (
              <span className="chip bg-violet-500/10 text-violet-200 ring-violet-400/20" title={`Matched: ${job.match.matched.join(', ')}`}>
                <Sparkles size={11} /> {job.match.matched.slice(0, 3).join(' · ')}
              </span>
            )}
            {job.applicationId && <span className="chip bg-sky-500/10 text-sky-300 ring-sky-400/20"><CheckCircle2 size={11} /> Applied</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:flex-col sm:items-end" onClick={(e) => e.stopPropagation()}>
          <a href={job.applyUrl} target="_blank" rel="noreferrer" className="btn-primary py-1.5"><Send size={14} /> Apply</a>
          <div className="flex">
            <button title={job.status === 'saved' ? 'Unsave' : 'Save'} className={`btn-ghost px-2 py-1.5 ${job.status === 'saved' ? 'text-violet-300' : ''}`} onClick={() => onStatus(job.status === 'saved' ? null : 'saved')}>
              {job.status === 'saved' ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
            </button>
            <button title={job.applicationId ? "Applied. Log it for a client too" : "Log application"} className={`btn-ghost px-2 py-1.5 ${job.applicationId ? 'text-sky-300' : ''}`} onClick={onApplied}><CheckCircle2 size={16} /></button>
            <button title={job.status === 'hidden' ? 'Unhide' : 'Not interested'} className="btn-ghost px-2 py-1.5" onClick={() => onStatus(job.status === 'hidden' ? null : 'hidden')}><EyeOff size={16} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

function JobDrawer({ job, onClose, onStatus, onApplied, onDraft }: { job: Job; onClose: () => void; onStatus: (s: JobStatus | null) => void; onApplied: () => void; onDraft: () => void }) {
  const [details, setDetails] = useState<JobDetails | null>(null);

  useEffect(() => {
    setDetails(null);
    api.jobDetails(job.id).then(setDetails).catch(() => setDetails({ sections: [] }));
  }, [job.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sections = details?.sections.length ? details.sections : job.overview ? [{ heading: 'Overview', paragraphs: [job.overview], bullets: [] }] : [];

  return (
    <Overlay>
    <div className="animate-fade-in fixed inset-0 z-40 flex justify-end overscroll-contain bg-black/50 backdrop-blur-[2px]" onClick={onClose}>
      <aside className="animate-slide-in flex h-full w-full max-w-2xl flex-col border-l border-white/10 bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] p-6">
          <div className="min-w-0">
            <p className="text-sm text-zinc-500">{job.company} · posted {timeAgo(job.postedAt)}</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">{job.title}</h2>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <PayBadge job={job} />
              {job.type && <span className="chip bg-white/[0.04] text-zinc-300 ring-white/10">{job.type}</span>}
              {job.location && <span className="chip bg-white/[0.04] text-zinc-300 ring-white/10"><MapPin size={11} />{job.location}</span>}
            </div>
          </div>
          <button className="btn-ghost px-2" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-6">
          <div className="mb-6 rounded-xl border border-white/[0.06] bg-black/30 p-3">
            <p className="label">Application link</p>
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-300">{job.applyUrl}</p>
              <CopyButton value={job.applyUrl} label="Copy" />
            </div>
          </div>

          {(job.match.matched.length > 0 || job.match.blocked.length > 0) && (
            <div className="mb-6">
              <p className="label">Why it matches your CV</p>
              <div className="flex flex-wrap gap-1.5">
                {job.match.matched.map((m) => <span key={m} className="chip bg-violet-500/10 text-violet-200 ring-violet-400/20">{m}</span>)}
                {job.match.blocked.map((m) => <span key={m} className="chip bg-rose-500/10 text-rose-300 line-through ring-rose-400/20">{m}</span>)}
              </div>
            </div>
          )}

          {job.tags.length > 0 && (
            <div className="mb-6">
              <p className="label">Skills</p>
              <div className="flex flex-wrap gap-1.5">{job.tags.map((t) => <span key={t} className="chip bg-white/[0.04] text-zinc-300 ring-white/10">{t}</span>)}</div>
            </div>
          )}

          {job.telegram?.length ? <TelegramSection posts={job.telegram} /> : null}

          <p className="label">Job description</p>
          {!details && <div className="space-y-2 py-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></div>}
          <div className="space-y-6">
            {sections.map((s, i) => (
              <div key={i}>
                <h4 className="mb-2 text-sm font-semibold text-zinc-100">{s.heading}</h4>
                {s.paragraphs.map((p, k) => <p key={k} className="mb-2 text-sm leading-relaxed text-zinc-400">{p}</p>)}
                {s.bullets.length > 0 && (
                  <ul className="space-y-1.5 text-sm leading-relaxed text-zinc-400">
                    {s.bullets.map((b, k) => <li key={k} className="flex gap-2.5"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-zinc-600" />{b}</li>)}
                  </ul>
                )}
              </div>
            ))}
            {details && !sections.length && <p className="text-sm text-zinc-500">This posting doesn't share a readable description. Open the application link for details.</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] p-4">
          <a href={job.applyUrl} target="_blank" rel="noreferrer" className="btn-primary flex-1"><Send size={15} /> Apply now</a>
          <button className="btn-outline" onClick={onDraft}><PenLine size={15} /> Write cover letter</button>
          <button className={`btn-outline ${job.status === 'saved' ? 'text-violet-300' : ''}`} onClick={() => onStatus(job.status === 'saved' ? null : 'saved')}>
            {job.status === 'saved' ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
          </button>
          <button className={`btn-outline ${job.applicationId ? 'text-sky-300' : ''}`} onClick={onApplied}>
            <CheckCircle2 size={15} /> {job.applicationId ? 'Applied · log for a client' : 'Log applied'}
          </button>
        </div>
      </aside>
    </div>
    </Overlay>
  );
}

function FilterModal({ track, onClose, onSaved }: { track: Track; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<FilterSettings | null>(null);
  const [inc, setInc] = useState('');
  const [exc, setExc] = useState('');
  useEffect(() => { api.filter(track).then(setF); }, [track]);
  if (!f) return null;

  const save = async () => { await api.saveFilter(track, f); onSaved(); onClose(); };
  const chip = (term: string, kind: 'include' | 'exclude', weight: number) => (
    <span key={term} className={`chip py-0.5 pr-1 ${kind === 'include' ? 'bg-violet-500/10 text-violet-200 ring-violet-400/20' : 'bg-rose-500/10 text-rose-300 ring-rose-400/20'}`}>
      {term}{kind === 'include' && weight >= 4 && <span className="text-violet-400">★</span>}
      <button className="rounded-full p-0.5 hover:bg-white/10" onClick={() => setF({ ...f, [kind]: f[kind].filter((k) => k.term !== term) })}><X size={11} /></button>
    </span>
  );
  const add = (kind: 'include' | 'exclude', value: string, reset: () => void) => {
    const term = value.trim().toLowerCase();
    if (!term || f[kind].some((k) => k.term === term)) return;
    setF({ ...f, [kind]: [...f[kind], { term, weight: kind === 'include' ? 3 : 6 }] });
    reset();
  };

  return (
    <Modal title="Match rules" onClose={onClose} wide footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save rules</button></>}>
      <p className="mb-5 text-sm text-zinc-400">Built from your CV. A job shows under Matches when its keywords add up past the threshold. Title hits count double; ★ terms count fully anywhere in the description.</p>
      <Field label="Looking for" className="mb-5">
        <div className="mb-2 flex flex-wrap gap-1.5">{f.include.map((k) => chip(k.term, 'include', k.weight))}</div>
        <input className="input" placeholder="Add keyword and press Enter" value={inc} onChange={(e) => setInc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add('include', inc, () => setInc(''))} />
      </Field>
      <Field label="Skip jobs mentioning" className="mb-5">
        <div className="mb-2 flex flex-wrap gap-1.5">{f.exclude.map((k) => chip(k.term, 'exclude', k.weight))}</div>
        <input className="input" placeholder="Add keyword and press Enter" value={exc} onChange={(e) => setExc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add('exclude', exc, () => setExc(''))} />
      </Field>
      <Field label="Strictness">
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-500">Loose</span>
          <input type="range" min={1} max={14} value={f.minScore} onChange={(e) => setF({ ...f, minScore: Number(e.target.value) })} className="flex-1 accent-violet-500" />
          <span className="text-xs text-zinc-500">Strict</span>
          <span className="w-6 text-right font-mono text-sm text-zinc-200">{f.minScore}</span>
        </div>
      </Field>
    </Modal>
  );
}

const ABOUT_CLS: Record<string, string> = {
  'Job page / where to apply': 'bg-violet-500/10 text-violet-300 ring-violet-400/20',
  'CV / résumé help': 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20',
  'Referral link': 'bg-amber-500/10 text-amber-300 ring-amber-400/20',
  'Assessment / interview prep': 'bg-sky-500/10 text-sky-300 ring-sky-400/20',
  'Pay / program update': 'bg-pink-500/10 text-pink-300 ring-pink-400/20',
};

/** What the Telegram channel(s) said about this job: the best post's links and notes, then every other channel that posted it. */
function TelegramSection({ posts }: { posts: NonNullable<Job['telegram']> }) {
  const [best, ...others] = posts;
  return (
    <div className="mb-6 rounded-2xl border border-sky-400/15 bg-sky-500/[0.03] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="label mb-0 flex items-center gap-1.5">
          {best.site ? <><Globe size={12} className="text-sky-300" /> From {best.site}</> : <><Send size={12} className="text-sky-300" /> From Telegram · @{best.channel}</>}
        </p>
        <a href={best.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"><ExternalLink size={12} /> {best.site ? 'Open the listing' : 'Open the post'} · {timeAgo(best.postedAt)}</a>
      </div>

      {best.links.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] font-medium tracking-wide text-zinc-500 uppercase">Important links</p>
          <div className="space-y-1.5">
            {best.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="group flex items-start gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2 transition hover:border-white/[0.14]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-zinc-100 group-hover:text-white">{l.label}</span>
                    <span className={`chip ${ABOUT_CLS[l.about] ?? 'bg-white/[0.04] text-zinc-400 ring-white/10'}`}>{l.about}</span>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">{l.url}</p>
                </div>
                <ExternalLink size={13} className="mt-1 shrink-0 text-zinc-500 group-hover:text-zinc-200" />
              </a>
            ))}
          </div>
        </div>
      )}

      {best.notes.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] font-medium tracking-wide text-zinc-500 uppercase">Good to know</p>
          <ul className="space-y-1 text-sm text-zinc-300">
            {best.notes.map((n, i) => <li key={i} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-sky-400/70" />{n}</li>)}
          </ul>
        </div>
      )}

      {others.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-medium tracking-wide text-zinc-500 uppercase">Also posted by</p>
          <div className="space-y-1.5">
            {others.map((p) => (
              <div key={p.channel} className="rounded-xl border border-white/[0.05] bg-black/10 px-3 py-2 text-sm">
                <a href={p.postUrl} target="_blank" rel="noreferrer" className="font-medium text-zinc-200 hover:text-white">{p.site ?? `@${p.channel}`}</a>
                <span className="text-xs text-zinc-500"> · {timeAgo(p.postedAt)}</span>
                {p.links.filter((l) => !best.links.some((b) => b.url === l.url)).map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white">
                    <ExternalLink size={11} /> {l.label} <span className="text-zinc-600">· {l.about}</span>
                  </a>
                ))}
                {p.notes.filter((n) => !best.notes.includes(n)).map((n, i) => <p key={i} className="mt-1 text-xs text-zinc-400">{n}</p>)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
