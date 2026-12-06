import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Globe, Lightbulb, Link2, Plus, Search, Wallet } from 'lucide-react';
import { api, type Region, type Site, type SiteGroup, type SiteStatus } from '../api';
import { Empty, Favicon, Field, Modal, PageHeader, STATUS_META, StatusPill, Tabs, TrackEyebrow, useTrack, trackPath, PageSkeleton } from '../components/ui';

const REGION_LABEL: Record<Region, string> = { nigerian: '🇳🇬 Nigerian', global: '🌍 Non-Nigerian' };
/** Software Jobs sites are grouped by kind instead of by region. */
const GROUP_LABEL: Record<SiteGroup, string> = { board: 'Job boards', community: 'Communities', network: 'Talent networks', company: 'Companies', nigerian: '🇳🇬 Nigerian' };
const GROUPS: SiteGroup[] = ['board', 'community', 'network', 'company', 'nigerian'];
const groupOf = (s: Site): SiteGroup => s.group ?? (s.region === 'nigerian' ? 'nigerian' : 'board');

export default function Sites() {
  const track = useTrack();
  const navigate = useNavigate();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [region, setRegion] = useState<Region>('nigerian');
  const [group, setGroup] = useState<SiteGroup>('board');
  const software = track === 'frontend';
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<SiteStatus | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  useEffect(() => { setSites(null); api.sites(track).then(setSites); }, [track]);

  const add = async () => {
    if (!name.trim()) return;
    const u = url.trim() && !/^https?:\/\//.test(url.trim()) ? `https://${url.trim()}` : url.trim();
    const site = await api.addSite(track, software ? { name: name.trim(), url: u, group } : { name: name.trim(), url: u, region });
    navigate(`/${trackPath(track)}/sites/${site.id}`);
  };

  const inRegion = (sites ?? []).filter((s) => (software ? groupOf(s) === group : s.region === region));
  const list = inRegion.filter((s) => (status === 'all' || s.status === status) && s.name.toLowerCase().includes(q.toLowerCase()));

  if (!sites) return <PageSkeleton />;
  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Job Sites"
        subtitle="A store-keep for every platform: status, links, hints, assessments and earnings."
        actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Add site</button>}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {software ? (
          <Tabs
            value={group}
            onChange={setGroup}
            items={GROUPS.filter((g) => g !== 'company' || sites.some((s) => groupOf(s) === g)).map((g) => ({ id: g, label: GROUP_LABEL[g], count: sites.filter((s) => groupOf(s) === g).length }))}
          />
        ) : (
          <Tabs
            value={region}
            onChange={setRegion}
            items={(['nigerian', 'global'] as Region[]).map((r) => ({ id: r, label: REGION_LABEL[r], count: sites?.filter((s) => s.region === r).length }))}
          />
        )}
        <div className="relative w-full sm:w-64">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
          <input className="input pl-9" placeholder="Search sites" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5">
        {(['all', ...Object.keys(STATUS_META)] as (SiteStatus | 'all')[]).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${status === s ? 'bg-white text-zinc-900' : 'bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.07] hover:text-zinc-100'}`}
          >
            {s === 'all' ? 'All' : STATUS_META[s].label}
            <span className="ml-1.5 opacity-50">{s === 'all' ? inRegion.length : inRegion.filter((x) => x.status === s).length}</span>
          </button>
        ))}
      </div>

      {sites && !list.length ? (
        <Empty icon={<Globe size={22} />} title="No sites here">Try another filter, or add a site to this group.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((s, i) => {
            const usd = s.earnings.filter((e) => e.currency === 'USD').reduce((a, e) => a + e.amount, 0);
            return (
              <Link key={s.id} to={`/${trackPath(track)}/sites/${s.id}`} style={{ animationDelay: `${i * 25}ms` }} className="card card-hover animate-rise group flex flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Favicon url={s.url} name={s.name} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-zinc-100">{s.name}</p>
                      <p className="truncate text-xs text-zinc-500">{s.url ? s.url.replace(/^https?:\/\/(www\.)?/, '') : 'No website yet'}</p>
                    </div>
                  </div>
                  <ArrowUpRight size={16} className="shrink-0 text-zinc-600 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-zinc-300" />
                </div>
                <div className="mt-5 flex items-center justify-between">
                  <StatusPill status={s.status} />
                  <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-500">
                    {usd > 0 && <span className="flex items-center gap-1 text-emerald-300/80"><Wallet size={12} />${usd.toLocaleString()}</span>}
                    <span className="flex items-center gap-1"><Link2 size={12} />{s.links.length}</span>
                    <span className="flex items-center gap-1"><Lightbulb size={12} />{s.hints.length}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {adding && (
        <Modal
          title="Add a job site"
          onClose={() => setAdding(false)}
          footer={<><button className="btn-ghost" onClick={() => setAdding(false)}>Cancel</button><button className="btn-primary" onClick={add} disabled={!name.trim()}>Create site</button></>}
        >
          <div className="space-y-4">
            <Field label="Name"><input autoFocus className="input" placeholder="e.g. Outlier" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
            <Field label="Website"><input className="input" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
            <Field label="Group">
              <Tabs value={region} onChange={setRegion} items={(['nigerian', 'global'] as Region[]).map((r) => ({ id: r, label: REGION_LABEL[r] }))} />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
}
