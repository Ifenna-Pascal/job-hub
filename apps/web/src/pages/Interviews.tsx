import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, MessagesSquare, NotebookPen } from 'lucide-react';
import { api, type PrepSummary, type Stage } from '../api';
import { Empty, PageHeader, PageSkeleton, STAGE_META, Tabs, TrackEyebrow, timeAgo, trackPath, useTrack } from '../components/ui';
import { OUTCOME_META, Stars } from './InterviewPrep';

const ACTIVE: Stage[] = ['assessment', 'interview'];

/** Every application with a prep page: what's coming up, how ready you are, and how past rounds went. */
export default function Interviews() {
  const track = useTrack();
  const [list, setList] = useState<PrepSummary[] | null>(null);
  const [view, setView] = useState<'upcoming' | 'past'>('upcoming');
  useEffect(() => { setList(null); api.preps(track).then(setList); }, [track]);

  const [upcoming, past] = useMemo(() => {
    const all = list ?? [];
    return [all.filter((p) => ACTIVE.includes(p.application.stage)), all.filter((p) => !ACTIVE.includes(p.application.stage))];
  }, [list]);

  if (!list) return <PageSkeleton />;
  const shown = view === 'upcoming' ? upcoming : past;

  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Interview prep"
        subtitle="A prep page for every application at Assessment or Interview, and a debrief after each round."
        actions={<Link to={`/${trackPath(track)}/applications`} className="btn-outline">Applications <ArrowUpRight size={14} /></Link>}
      />

      <div className="mb-5">
        <Tabs value={view} onChange={setView} items={[{ id: 'upcoming', label: 'In progress', count: upcoming.length }, { id: 'past', label: 'Past', count: past.length }]} />
      </div>

      {!shown.length ? (
        <Empty icon={<MessagesSquare size={22} />} title={view === 'upcoming' ? 'No interviews to prep for' : 'No past interviews yet'}>
          {view === 'upcoming'
            ? <>Move an application to <b className="text-zinc-300">Assessment</b> or <b className="text-zinc-300">Interview</b> on the Applications board and its prep page appears here.</>
            : 'Applications that moved on to an offer, or closed, keep their prep page and debriefs here.'}
        </Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((p) => <PrepCard key={p.id} p={p} track={track} />)}
        </div>
      )}
    </>
  );
}

function PrepCard({ p, track }: { p: PrepSummary; track: ReturnType<typeof useTrack> }) {
  const a = p.application;
  const { done, total } = p.progress;
  const ready = total > 0 && done === total;
  return (
    <Link to={`/${trackPath(track)}/interviews/${a.id}`} className="card card-hover block p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-zinc-100">{a.title}</p>
          <p className="mt-0.5 truncate text-sm text-zinc-500">{a.company || '—'} · {p.roleLabel} role</p>
        </div>
        <span className={`chip shrink-0 ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <span className={`font-mono text-xs ${ready ? 'text-emerald-300' : 'text-zinc-500'}`}>{done}/{total} ready</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        {p.lastDebrief ? (
          <>
            <NotebookPen size={12} /> {p.debriefs} debrief{p.debriefs === 1 ? '' : 's'}
            <span className={`chip px-1.5 py-0 text-[10.5px] ${OUTCOME_META[p.lastDebrief.outcome].cls}`}>{OUTCOME_META[p.lastDebrief.outcome].label}</span>
            <Stars n={p.lastDebrief.rating} />
          </>
        ) : <span>No debrief yet</span>}
        <span className="ml-auto">Updated {timeAgo(p.updatedAt)}</span>
      </div>
    </Link>
  );
}
