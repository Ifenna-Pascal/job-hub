import { useEffect, useMemo, useState } from 'react';
import { Activity as ActivityIcon } from 'lucide-react';
import { api, type Activity } from '../api';
import { Empty, PageHeader, TRACK_META, PageSkeleton } from '../components/ui';

export default function ActivityPage() {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [who, setWho] = useState('all');
  useEffect(() => { api.activity().then(setItems); }, []);

  const people = useMemo(() => [...new Set((items ?? []).map((a) => a.userName))], [items]);
  const list = (items ?? []).filter((a) => who === 'all' || a.userName === who);
  const byDay = list.reduce<Record<string, Activity[]>>((acc, a) => {
    const day = new Date(a.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    (acc[day] ??= []).push(a);
    return acc;
  }, {});

  if (!items) return <PageSkeleton />;
  return (
    <>
      <PageHeader
        title="Activity"
        subtitle="Who applied where, and when — every change made in Job Hub."
        actions={
          <select className="input w-auto" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="all">Everyone</option>
            {people.map((p) => <option key={p}>{p}</option>)}
          </select>
        }
      />
      {items && !list.length ? (
        <Empty icon={<ActivityIcon size={22} />} title="No activity yet" />
      ) : (
        <div className="space-y-6">
          {Object.entries(byDay).map(([day, acts]) => (
            <div key={day}>
              <p className="label mb-2">{day}</p>
              <div className="card divide-y divide-white/[0.05]">
                {acts.map((a) => (
                  <div key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-xs font-semibold text-zinc-300">{a.userName.slice(0, 1)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-zinc-200"><span className="font-medium text-white">{a.userName}</span> <span className="text-zinc-400">{a.action.toLowerCase()}</span></p>
                      {a.detail && <p className="truncate text-xs text-zinc-500">{a.detail}</p>}
                    </div>
                    {a.track && <span className={`chip ${TRACK_META[a.track].soft}`}>{TRACK_META[a.track].short}</span>}
                    <span className="shrink-0 font-mono text-xs text-zinc-500">{new Date(a.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
