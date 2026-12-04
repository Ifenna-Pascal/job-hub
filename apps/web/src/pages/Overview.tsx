import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, CalendarClock, Globe, KanbanSquare, Sparkles } from 'lucide-react';
import { api, TRACKS, type Overview as OverviewData, type Track } from '../api';
import { useAuth } from '../auth';
import { PageHeader, STAGE_META, TRACK_META, fmtDate, timeAgo } from '../components/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Overview() {
  const { user } = useAuth();
  const [data, setData] = useState<OverviewData | null>(null);
  useEffect(() => { api.overview().then(setData); }, []);

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name.split(' ')[0]}`}
        subtitle={data?.lastScrape ? `Jobs last pulled ${timeAgo(data.lastScrape.at)}.` : 'Your job search at a glance.'}
      />

      {data && data.followUps.length > 0 && (
        <div className="card mb-6 border-amber-400/20 bg-amber-500/[0.05] p-5">
          <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-amber-100"><Bell size={16} className="text-amber-300" /> Follow-ups due</h2>
          <div className="divide-y divide-white/[0.05]">
            {data.followUps.slice(0, 6).map((a) => (
              <Link key={a.id} to={`/${a.track}/applications`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate"><span className={`mr-2 inline-block h-1.5 w-1.5 rounded-full ${TRACK_META[a.track].dot}`} />{a.title} <span className="text-zinc-500">— {a.company}</span></span>
                <span className="flex shrink-0 items-center gap-1 font-mono text-xs text-amber-300"><CalendarClock size={12} />{fmtDate(a.followUpAt!)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {TRACKS.map((t) => <TrackPanel key={t} track={t} data={data} />)}
      </div>

      {data && data.activity.length > 0 && (
        <div className="card mt-5 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-zinc-100">Recent activity</h2>
            <Link to="/activity" className="flex items-center gap-1 text-sm text-zinc-400 hover:text-white">View all <ArrowRight size={14} /></Link>
          </div>
          <div className="divide-y divide-white/[0.05]">
            {data.activity.map((a) => (
              <div key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-[11px] font-semibold text-zinc-300">{a.userName.slice(0, 1)}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-300"><span className="text-zinc-100">{a.userName}</span> · {a.action.toLowerCase()}{a.detail ? <span className="text-zinc-500"> — {a.detail}</span> : ''}</span>
                <span className="shrink-0 text-xs text-zinc-500">{timeAgo(a.at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function TrackPanel({ track, data }: { track: Track; data: OverviewData | null }) {
  const m = TRACK_META[track];
  const d = data?.tracks[track];
  const inFlight = d ? d.applications.applied + d.applications.assessment + d.applications.interview : 0;

  return (
    <div className="card relative overflow-hidden p-5">
      <div className={`pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full blur-3xl ${track === 'ai' ? 'bg-violet-600/20' : 'bg-cyan-500/15'}`} />
      <div className="relative mb-5 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white"><span className={`h-2 w-2 rounded-full ${m.dot}`} /> {m.label}</h2>
        <Link to={`/${track}/scout`} className="flex items-center gap-1 text-sm text-zinc-400 hover:text-white">Open scout <ArrowRight size={14} /></Link>
      </div>

      <div className="relative mb-5 grid grid-cols-3 gap-2">
        {[
          { icon: Sparkles, value: d?.matches, label: 'Matches', sub: d ? `${d.newMatches} new today` : '', to: `/${track}/scout` },
          { icon: KanbanSquare, value: inFlight, label: 'In progress', sub: d ? `${d.applications.offer} offer${d.applications.offer === 1 ? '' : 's'}` : '', to: `/${track}/applications` },
          { icon: Globe, value: d?.sites, label: 'Job sites', sub: d ? `${d.activeSites} active` : '', to: `/${track}/sites` },
        ].map(({ icon: Icon, value, label, sub, to }) => (
          <Link key={label} to={to} className="rounded-xl border border-white/[0.06] bg-black/20 p-3 transition hover:border-white/[0.12]">
            <Icon size={15} className={m.text} />
            <p className="mt-2 font-mono text-2xl font-medium text-white">{value ?? '–'}</p>
            <p className="text-xs text-zinc-400">{label}</p>
            <p className="text-[11px] text-zinc-600">{sub}</p>
          </Link>
        ))}
      </div>

      {d && (
        <div className="relative mb-5">
          <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-white/[0.04]">
            {(['applied', 'assessment', 'interview', 'offer'] as const).map((s) => {
              const total = Object.values(d.applications).reduce((a, b) => a + b, 0) || 1;
              return d.applications[s] ? <div key={s} className={STAGE_META[s].dot} style={{ width: `${(d.applications[s] / total) * 100}%` }} title={`${STAGE_META[s].label}: ${d.applications[s]}`} /> : null;
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-500">
            {(['applied', 'assessment', 'interview', 'offer', 'rejected'] as const).map((s) => (
              <span key={s} className="flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${STAGE_META[s].dot}`} />{STAGE_META[s].label} {d.applications[s]}</span>
            ))}
          </div>
        </div>
      )}

      <p className="label relative">Latest matches</p>
      <div className="relative divide-y divide-white/[0.05]">
        {d?.latest.map((j) => (
          <a key={j.id} href={j.applyUrl} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm text-zinc-200">{j.title}</p>
              <p className="text-xs text-zinc-500">{j.company} · {timeAgo(j.postedAt)}</p>
            </div>
            {j.pay && <span className="chip shrink-0 bg-emerald-500/10 font-mono text-emerald-300 ring-emerald-400/20">{j.pay}</span>}
          </a>
        ))}
        {d && !d.latest.length && <p className="py-3 text-sm text-zinc-500">No matches yet — refresh in Job Scout.</p>}
      </div>
    </div>
  );
}
