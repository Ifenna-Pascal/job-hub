import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { api, type Site } from '../api';
import { Empty, PageHeader, Tabs, TrackEyebrow, fmtDate, money, useTrack, trackPath, PageSkeleton } from '../components/ui';

type Cur = 'USD' | 'NGN';

function lastMonths(n: number) {
  const out: { key: string; label: string }[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, label: m.toLocaleDateString(undefined, { month: 'short' }) });
  }
  return out;
}

const compact = (n: number, c: Cur) => (c === 'USD' ? '$' : '₦') + new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Single-series monthly bars: one hue, rounded data-end, recessive grid, hover tooltip. */
function MonthlyChart({ data, cur }: { data: { label: string; value: number }[]; cur: Cur }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value), 1);
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
  const W = 640, H = 220, padL = 44, padB = 26, padT = 12;
  const plotW = W - padL - 8, plotH = H - padB - padT;
  const bw = Math.min(36, (plotW / data.length) * 0.5);
  const ticks = [0, 0.5, 1].map((t) => t * nice);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Monthly earnings in ${cur}`}>
        {ticks.map((t) => {
          const y = padT + plotH - (t / nice) * plotH;
          return (
            <g key={t}>
              <line x1={padL} x2={W - 8} y1={y} y2={y} stroke="var(--color-white)" strokeOpacity={0.07} strokeDasharray={t ? '3 4' : undefined} />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-zinc-500 font-mono text-[10px]">{compact(t, cur)}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = padL + (plotW / data.length) * (i + 0.5);
          const h = (d.value / nice) * plotH;
          const y = padT + plotH - h;
          const r = Math.min(4, h);
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={cx - plotW / data.length / 2} y={padT} width={plotW / data.length} height={plotH} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${cx - bw / 2},${padT + plotH} V${y + r} Q${cx - bw / 2},${y} ${cx - bw / 2 + r},${y} H${cx + bw / 2 - r} Q${cx + bw / 2},${y} ${cx + bw / 2},${y + r} V${padT + plotH} Z`}
                  fill={hover === i ? '#a78bfa' : '#8b5cf6'}
                  opacity={hover === null || hover === i ? 1 : 0.55}
                  className="transition-all"
                />
              )}
              <text x={cx} y={H - 8} textAnchor="middle" className={`text-[11px] ${hover === i ? 'fill-zinc-200' : 'fill-zinc-500'}`}>{d.label}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 rounded-lg border border-white/10 bg-zinc-900/95 px-2.5 py-1.5 text-xs shadow-xl"
          style={{ left: `${((padL + (plotW / data.length) * (hover + 0.5)) / W) * 100}%`, top: 0 }}
        >
          <p className="text-zinc-400">{data[hover].label}</p>
          <p className="font-mono font-medium text-zinc-100">{money(data[hover].value, cur)}</p>
        </div>
      )}
    </div>
  );
}

export default function Earnings() {
  const track = useTrack();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [cur, setCur] = useState<Cur>('USD');
  useEffect(() => { setSites(null); api.sites(track).then(setSites); }, [track]);

  const entries = useMemo(() => (sites ?? []).flatMap((s) => s.earnings.map((e) => ({ ...e, site: s }))), [sites]);
  const months = lastMonths(6);
  const thisMonth = months[months.length - 1].key;
  const byCur = entries.filter((e) => e.currency === cur);
  const chart = months.map((m) => ({ label: m.label, value: byCur.filter((e) => e.date.startsWith(m.key)).reduce((a, e) => a + e.amount, 0) }));
  const total = byCur.reduce((a, e) => a + e.amount, 0);
  const month = byCur.filter((e) => e.date.startsWith(thisMonth)).reduce((a, e) => a + e.amount, 0);
  const hours = byCur.reduce((a, e) => a + (e.hours ?? 0), 0);
  const perSite = (sites ?? [])
    .map((s) => ({ s, sum: s.earnings.filter((e) => e.currency === cur).reduce((a, e) => a + e.amount, 0), n: s.earnings.filter((e) => e.currency === cur).length }))
    .filter((x) => x.sum > 0)
    .sort((a, b) => b.sum - a.sum);

  if (!sites) return <PageSkeleton />;
  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Earnings"
        subtitle="Pay logged on each job site, rolled up by month."
        actions={<Tabs value={cur} onChange={setCur} items={[{ id: 'USD', label: 'USD' }, { id: 'NGN', label: 'NGN' }]} />}
      />

      {sites && !entries.length ? (
        <Empty icon={<Wallet size={22} />} title="No earnings logged yet">Open a site in <Link className="text-zinc-300 underline underline-offset-4" to={`/${trackPath(track)}/sites`}>Job Sites</Link> → Earnings tab to log pay and payouts.</Empty>
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            {[
              { label: 'This month', value: money(month, cur) },
              { label: 'All time', value: money(total, cur) },
              { label: 'Hours logged', value: hours ? `${hours}h` : '—', sub: hours && total ? `${money(total / hours, cur)}/hr average` : undefined },
            ].map((s) => (
              <div key={s.label} className="card p-5">
                <p className="label">{s.label}</p>
                <p className="font-mono text-2xl font-medium tracking-tight text-white">{s.value}</p>
                {s.sub && <p className="mt-1 text-xs text-zinc-500">{s.sub}</p>}
              </div>
            ))}
          </div>

          <div className="card mb-5 p-5">
            <h2 className="mb-4 text-[15px] font-semibold text-zinc-100">Monthly earnings ({cur}) — last 6 months</h2>
            <MonthlyChart data={chart} cur={cur} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="mb-3 text-[15px] font-semibold text-zinc-100">By site</h2>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-white/[0.05]">
                  {perSite.map(({ s, sum, n }) => (
                    <tr key={s.id}>
                      <td className="py-2.5"><Link to={`/${trackPath(track)}/sites/${s.id}`} className="text-zinc-200 hover:text-white">{s.name}</Link></td>
                      <td className="py-2.5 text-right text-xs text-zinc-500">{n} entr{n === 1 ? 'y' : 'ies'}</td>
                      <td className="py-2.5 text-right font-mono text-emerald-300">{money(sum, cur)}</td>
                    </tr>
                  ))}
                  {!perSite.length && <tr><td className="py-3 text-zinc-500">No {cur} earnings yet.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="card p-5">
              <h2 className="mb-3 text-[15px] font-semibold text-zinc-100">Recent entries</h2>
              <div className="divide-y divide-white/[0.05]">
                {[...entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((e) => (
                  <div key={e.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="w-20 font-mono text-xs text-zinc-500">{fmtDate(e.date)}</span>
                    <span className="flex-1 truncate text-zinc-300">{e.site.name}<span className="text-zinc-500">{e.note ? ` · ${e.note}` : ''}</span></span>
                    <span className="font-mono text-emerald-300">{money(e.amount, e.currency)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
