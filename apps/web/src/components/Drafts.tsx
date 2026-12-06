import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, PenLine, Search, Sparkles, Trash2 } from 'lucide-react';
import { api, type DraftKind, type SavedDraft, type Track } from '../api';
import { DraftModal } from './dialogs';
import { CopyButton, SaveBadge, Section, Tabs, timeAgo, useAutosave, useToast, useConfirm } from './ui';

const KIND_LABEL: Record<DraftKind, string> = { cover_letter: 'Cover letter', answer: 'Answer', pitch: 'Pitch' };

/** Every generated cover letter / answer / pitch, kept and editable. */
export function DraftsSection({ track, initial }: { track: Track; initial: SavedDraft[] }) {
  const [drafts, setDrafts] = useState(initial);
  const [kind, setKind] = useState<'all' | DraftKind>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => setDrafts(initial), [initial]);
  const reload = () => api.bank(track).then((b) => setDrafts(b.drafts));

  const list = useMemo(() => {
    const n = q.toLowerCase();
    return drafts.filter((d) => (kind === 'all' || d.kind === kind) && (!n || `${d.question} ${d.jobTitle} ${d.company} ${d.text}`.toLowerCase().includes(n)));
  }, [drafts, kind, q]);

  const remove = async (d: SavedDraft) => {
    if (!(await confirm({ title: 'Delete this draft?', message: 'It will be removed from your Info Bank. This can’t be undone.', danger: true }))) return;
    await api.deleteDraft(d.id);
    setDrafts((all) => all.filter((x) => x.id !== d.id));
    toast('Draft deleted');
  };

  return (
    <div id="drafts" className="scroll-mt-6">
      <Section
        title="Generated drafts"
        icon={<PenLine size={15} />}
        actions={<button className="btn-outline py-1.5 text-xs" onClick={() => setWriting(true)}><Sparkles size={13} /> New draft</button>}
      >
        <p className="-mt-2 mb-4 text-sm text-zinc-500">Every cover letter, answer and pitch generated here or in Job Scout is kept below. Edit any of them; changes save on their own.</p>
        {drafts.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Tabs
              value={kind}
              onChange={setKind}
              items={[
                { id: 'all', label: 'All', count: drafts.length },
                { id: 'cover_letter', label: 'Cover letters', count: drafts.filter((d) => d.kind === 'cover_letter').length },
                { id: 'answer', label: 'Answers', count: drafts.filter((d) => d.kind === 'answer').length },
                { id: 'pitch', label: 'Pitches', count: drafts.filter((d) => d.kind === 'pitch').length },
              ]}
            />
            <div className="relative min-w-40 flex-1">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500" />
              <input className="input py-1.5 pl-8 text-sm" placeholder="Search drafts…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
        )}
        {!drafts.length ? (
          <p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-sm text-zinc-500">Nothing yet. Use “Write cover letter” on a job, or New draft.</p>
        ) : (
          <div className="space-y-2">
            {list.map((d) => (
              <DraftRow key={d.id} d={d} open={open === d.id} onToggle={() => setOpen(open === d.id ? null : d.id)} onRemove={() => remove(d)}
                onChange={(next) => setDrafts((all) => all.map((x) => (x.id === next.id ? next : x)))} />
            ))}
            {!list.length && <p className="py-3 text-sm text-zinc-500">No drafts match.</p>}
          </div>
        )}
      </Section>
      {writing && <DraftModal track={track} onClose={() => { setWriting(false); reload(); }} />}
    </div>
  );
}

function DraftRow({ d, open, onToggle, onRemove, onChange }: { d: SavedDraft; open: boolean; onToggle: () => void; onRemove: () => void; onChange: (d: SavedDraft) => void }) {
  // Seeded with the stored text so the autosave's "skip first value" ignores the load, not the first edit.
  const [cur, setEdit] = useState({ question: d.question, text: d.text });
  const status = useAutosave(cur, async (e) => onChange(await api.updateDraft(d.id, e)));
  const title = d.kind === 'answer' ? d.question || 'Untitled question' : d.jobTitle ? `${d.jobTitle}${d.company ? ` — ${d.company}` : ''}` : KIND_LABEL[d.kind];

  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/20">
      <button className="flex w-full items-center gap-3 px-3.5 py-3 text-left" onClick={onToggle}>
        <span className="chip shrink-0 bg-white/[0.04] text-zinc-300 ring-white/10">{KIND_LABEL[d.kind]}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-zinc-100">{title}</span>
          {!open && <span className="block truncate text-xs text-zinc-500">{d.text.slice(0, 140)}</span>}
        </span>
        <span className="shrink-0 text-[11px] text-zinc-500">{d.createdBy} · {timeAgo(d.createdAt)}</span>
        <ChevronDown size={15} className={`shrink-0 text-zinc-500 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-white/[0.05] p-3.5">
          {d.kind === 'answer' && (
            <>
              <label className="label">Question</label>
              <input className="input mb-3" value={cur.question} onChange={(e) => setEdit({ ...cur, question: e.target.value })} />
            </>
          )}
          <label className="label">{d.kind === 'answer' ? 'Answer' : 'Text'}</label>
          <textarea className="input min-h-48 resize-y leading-relaxed" value={cur.text} onChange={(e) => setEdit({ ...cur, text: e.target.value })} />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-3 text-xs text-zinc-500">
              {!d.ai && <span className="text-amber-300/80">Template draft</span>}
              <SaveBadge status={status} />
            </span>
            <span className="flex gap-1.5">
              <button className="btn-ghost px-2 py-1.5 hover:text-rose-300" onClick={onRemove} aria-label="Delete draft"><Trash2 size={14} /></button>
              <CopyButton value={cur.text} label="Copy" className="btn-outline px-3 py-1.5 text-xs" />
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
