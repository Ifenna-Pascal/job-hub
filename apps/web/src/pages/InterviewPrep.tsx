import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, BookOpen, Building2, ChevronDown, ExternalLink, History, Lightbulb, ListChecks, Loader2, MessageCircleQuestion, NotebookPen, Plus, Sparkles, Star, Trash2, X,
} from 'lucide-react';
import { api, type ChecklistItem, type Debrief, type DebriefOutcome, type InterviewPrep as Prep, type JobDetails, type PrepBundle, type PrepQuestion } from '../api';
import {
  CheckBox, Empty, Field, Modal, PageHeader, PageSkeleton, STAGE_META, SaveBadge, Section, TrackEyebrow, fmtDate, today, trackPath, uid, useAutosave, useConfirm, useToast, useTrack,
} from '../components/ui';

type Editable = Pick<Prep, 'companyNotes' | 'questions' | 'storyIds' | 'myQuestions' | 'checklist'>;
const editable = (p: Prep): Editable => ({ companyNotes: p.companyNotes, questions: p.questions, storyIds: p.storyIds, myQuestions: p.myQuestions, checklist: p.checklist });

export const OUTCOME_META: Record<DebriefOutcome, { label: string; cls: string }> = {
  waiting: { label: 'Waiting to hear', cls: 'bg-white/[0.04] text-zinc-300 ring-white/10' },
  next_round: { label: 'Next round', cls: 'bg-violet-500/10 text-violet-300 ring-violet-400/20' },
  offer: { label: 'Offer', cls: 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20' },
  rejected: { label: 'Rejected', cls: 'bg-rose-500/10 text-rose-300 ring-rose-400/20' },
};

const SOURCE_META: Record<PrepQuestion['source'], { label: string; cls: string }> = {
  past: { label: 'Asked before', cls: 'bg-amber-500/10 text-amber-300 ring-amber-400/20' },
  ai: { label: 'From the job description', cls: 'bg-violet-500/10 text-violet-300 ring-violet-400/20' },
  bank: { label: 'Common', cls: 'bg-white/[0.04] text-zinc-400 ring-white/10' },
  you: { label: 'Yours', cls: 'bg-cyan-500/10 text-cyan-300 ring-cyan-400/20' },
};

/** An application's interview prep page: everything to get ready, and the debriefs afterwards. */
export default function InterviewPrep() {
  const track = useTrack();
  const { id = '' } = useParams();
  const toast = useToast();
  const [bundle, setBundle] = useState<PrepBundle | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Editable | null>(null);
  const [logging, setLogging] = useState(false);
  const status = useAutosave(draft, (d) => api.savePrep(bundle!.prep.id, d));

  useEffect(() => {
    setBundle(null); setDraft(null); setError('');
    api.prep(id).then((b) => { setBundle(b); setDraft(editable(b.prep)); }).catch((e) => setError((e as Error).message));
  }, [id]);

  if (error) {
    return (
      <>
        <BackLink track={track} />
        <Empty icon={<MessageCircleQuestion size={22} />} title="No prep page here">{error}</Empty>
      </>
    );
  }
  if (!bundle || !draft) return <PageSkeleton />;

  const { application: a, prep } = bundle;
  const patch = (p: Partial<Editable>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const done = draft.checklist.filter((c) => c.done).length;
  const total = draft.checklist.length;
  /** Server results (debriefs, AI questions) replace the page, keeping it in step with what was saved. */
  const take = (b: PrepBundle) => { setBundle(b); setDraft(editable(b.prep)); };

  return (
    <>
      <BackLink track={track} />
      <PageHeader
        eyebrow={
          <div className="flex flex-wrap items-center gap-2">
            <TrackEyebrow track={track} />
            <span className={`chip ${STAGE_META[a.stage].cls}`}>{STAGE_META[a.stage].label}</span>
            <span className="chip bg-white/[0.04] text-zinc-300 ring-white/10">{bundle.roleLabel} role</span>
          </div>
        }
        title={`Prep: ${a.title}`}
        subtitle={<>{a.company || 'Company not set'}{a.pay ? ` · ${a.pay}` : ''} · applied {fmtDate(a.appliedAt)}</>}
        actions={
          <>
            <SaveBadge status={status} />
            {a.url && <a className="btn-outline" href={a.url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Posting</a>}
            <button className="btn-primary" onClick={() => setLogging(true)}><NotebookPen size={15} /> Log debrief</button>
          </>
        }
      />

      <div className="card mb-6 flex flex-wrap items-center gap-4 p-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium text-zinc-100">{total && done === total ? 'Ready' : 'Getting ready'}</span>
            <span className={`font-mono text-xs ${total && done === total ? 'text-emerald-300' : 'text-zinc-500'}`}>{done}/{total} ready</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-300" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
        </div>
        <div className="flex gap-5 text-xs text-zinc-400">
          <span><b className="font-mono text-zinc-100">{draft.questions.filter((x) => x.done).length}/{draft.questions.length}</b> questions practised</span>
          <span><b className="font-mono text-zinc-100">{draft.storyIds.length}</b> stories</span>
          <span><b className="font-mono text-zinc-100">{prep.debriefs.length}</b> debriefs</span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <CompanySection bundle={bundle} notes={draft.companyNotes} onNotes={(companyNotes) => patch({ companyNotes })} />
          <QuestionsSection
            roleLabel={bundle.roleLabel}
            questions={draft.questions}
            onChange={(questions) => patch({ questions })}
            onSuggest={async () => {
              try {
                const b = await api.suggestQuestions(prep.id);
                take(b);
                toast(b.added ? `${b.added} question${b.added === 1 ? '' : 's'} added from the job description` : 'No new questions this time');
              } catch (e) { toast((e as Error).message, 'err'); }
            }}
          />
          <StoriesSection track={track} bundle={bundle} storyIds={draft.storyIds} onChange={(storyIds) => patch({ storyIds })} />
          <DebriefsSection
            debriefs={prep.debriefs}
            onLog={() => setLogging(true)}
            onDelete={async (d) => take(await api.savePrep(prep.id, { debriefs: prep.debriefs.filter((x) => x.id !== d.id) }))}
          />
        </div>

        <div className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          <Section title="Ready checklist" icon={<ListChecks size={15} />}>
            <p className="-mt-2 mb-3 text-xs text-zinc-500">Your definition of done for this {a.stage === 'assessment' ? 'assessment' : 'interview'}. Tick each item when it’s true.</p>
            <Checklist items={draft.checklist} onChange={(checklist) => patch({ checklist })} placeholder="Add an item…" progress />
          </Section>
          <Section title="Your questions for them" icon={<MessageCircleQuestion size={15} />}>
            <p className="-mt-2 mb-3 text-xs text-zinc-500">Tick each one once you’ve asked it.</p>
            <Checklist items={draft.myQuestions} onChange={(myQuestions) => patch({ myQuestions })} placeholder="Add a question…" />
          </Section>
          <LessonsSection lessons={bundle.lessons} track={track} />
        </div>
      </div>

      {logging && (
        <DebriefModal
          stage={a.stage === 'assessment' ? 'assessment' : 'interview'}
          onClose={() => setLogging(false)}
          onSave={async (d, moveTo) => {
            try {
              take(await api.addDebrief(prep.id, d));
              if (moveTo) {
                const next = await api.updateApplication(a.id, { stage: moveTo });
                setBundle((b) => (b ? { ...b, application: next } : b));
              }
              toast(moveTo ? `Debrief logged · moved to ${STAGE_META[moveTo].label}` : 'Debrief logged');
              setLogging(false);
            } catch (e) { toast((e as Error).message, 'err'); }
          }}
        />
      )}
    </>
  );
}

function BackLink({ track }: { track: ReturnType<typeof useTrack> }) {
  return (
    <Link to={`/${trackPath(track)}/interviews`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-zinc-100">
      <ArrowLeft size={15} /> Interview prep
    </Link>
  );
}

/* ---------- company and job description ---------- */

function CompanySection({ bundle, notes, onNotes }: { bundle: PrepBundle; notes: string; onNotes: (v: string) => void }) {
  const { application: a, job, site } = bundle;
  const [details, setDetails] = useState<JobDetails | null>(null);
  const [loading, setLoading] = useState(!!job);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!job) return;
    api.jobDetails(job.id).then(setDetails).catch(() => setDetails(null)).finally(() => setLoading(false));
  }, [job]);
  const sections = details?.sections ?? [];

  return (
    <Section title="Company & job description" icon={<Building2 size={15} />}>
      <Field label="Your company notes" className="mb-4">
        <textarea className="input min-h-28" placeholder="What they build, who you’ll meet, recent news, why you want this role…" value={notes} onChange={(e) => onNotes(e.target.value)} />
      </Field>

      {(a.notes || site?.notes) && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {a.notes && <Note label="Application notes">{a.notes}</Note>}
          {site?.notes && <Note label={`${site.name} notes`}>{site.notes}</Note>}
        </div>
      )}

      <p className="label">Job description</p>
      {!job ? (
        <p className="rounded-xl bg-white/[0.03] px-3.5 py-3 text-sm text-zinc-500 ring-1 ring-white/[0.06]">
          This application wasn’t logged from Job Scout, so there’s no scraped description. Paste the key parts into your company notes{a.url ? <> or <a href={a.url} target="_blank" rel="noreferrer" className="text-violet-300 hover:text-violet-200">open the posting</a></> : ''}.
        </p>
      ) : loading ? (
        <p className="flex items-center gap-2 py-3 text-sm text-zinc-500"><Loader2 size={14} className="animate-spin" /> Loading the job description…</p>
      ) : (
        <div className="rounded-xl bg-white/[0.03] ring-1 ring-white/[0.06]">
          <div className={`relative overflow-hidden px-4 py-3 text-sm leading-relaxed text-zinc-300 ${open ? '' : 'max-h-72'}`}>
            {job.location && <p className="mb-2 text-xs text-zinc-500">{job.location}{job.pay ? ` · ${job.pay}` : ''}</p>}
            {sections.length ? sections.map((s, i) => (
              <div key={i} className="mb-3 last:mb-0">
                {s.heading && <p className="mb-1 font-medium text-zinc-100">{s.heading}</p>}
                {s.paragraphs.map((p, j) => <p key={j} className="mb-1.5">{p}</p>)}
                {!!s.bullets.length && <ul className="ml-4 list-disc space-y-0.5">{s.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>}
              </div>
            )) : <p className="whitespace-pre-line">{job.overview || 'No description was found for this job.'}</p>}
            {!open && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-panel to-transparent" />}
          </div>
          <button className="flex w-full items-center justify-center gap-1 border-t border-white/[0.06] py-2 text-xs text-zinc-400 transition hover:text-zinc-100" onClick={() => setOpen((o) => !o)}>
            <ChevronDown size={13} className={open ? 'rotate-180' : ''} /> {open ? 'Show less' : 'Show the full description'}
          </button>
        </div>
      )}
    </Section>
  );
}

const Note = ({ label, children }: { label: string; children: string }) => (
  <div className="rounded-xl bg-white/[0.03] px-3.5 py-3 ring-1 ring-white/[0.06]">
    <p className="label mb-1">{label}</p>
    <p className="text-sm whitespace-pre-line text-zinc-300">{children}</p>
  </div>
);

/* ---------- likely questions ---------- */

function QuestionsSection({ roleLabel, questions, onChange, onSuggest }: { roleLabel: string; questions: PrepQuestion[]; onChange: (q: PrepQuestion[]) => void; onSuggest: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (id: string, p: Partial<PrepQuestion>) => onChange(questions.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const practised = questions.filter((x) => x.done).length;

  return (
    <Section
      title="Likely questions"
      icon={<MessageCircleQuestion size={15} />}
      actions={
        <button className="btn-outline py-1.5 text-xs" disabled={busy} onClick={async () => { setBusy(true); await onSuggest(); setBusy(false); }}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Suggest from job description
        </button>
      }
    >
      <p className="-mt-2 mb-3 text-xs text-zinc-500">For a {roleLabel.toLowerCase()} role, plus anything earlier interviews asked. Open a question to write your talking points; tick it once you’ve practised it out loud. <span className="font-mono">{practised}/{questions.length}</span></p>
      <div className="space-y-1">
        {questions.map((x) => {
          const open = openId === x.id;
          return (
            <div key={x.id} className={`rounded-xl transition ${open ? 'bg-white/[0.03] ring-1 ring-white/[0.06]' : 'hover:bg-white/[0.02]'}`}>
              <div className="group flex items-start gap-3 px-2.5 py-2">
                <div className="mt-0.5"><CheckBox checked={x.done} onChange={(done) => set(x.id, { done })} label="Practised" /></div>
                <button className="min-w-0 flex-1 text-left" onClick={() => setOpenId(open ? null : x.id)}>
                  <p className={`text-sm leading-snug ${x.done ? 'text-zinc-500' : 'text-zinc-100'}`}>{x.text}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className={`chip px-1.5 py-0 text-[10.5px] ${SOURCE_META[x.source].cls}`}>{SOURCE_META[x.source].label}</span>
                    {x.notes && !open && <span className="truncate text-[11px] text-zinc-500">{x.notes.split('\n')[0]}</span>}
                  </div>
                </button>
                <ChevronDown size={14} className={`mt-1 shrink-0 text-zinc-500 transition ${open ? 'rotate-180' : ''}`} />
                <button className="mt-0.5 text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300 focus:opacity-100" onClick={() => onChange(questions.filter((y) => y.id !== x.id))} aria-label="Remove question"><X size={14} /></button>
              </div>
              {open && (
                <div className="px-2.5 pb-3 pl-[38px]">
                  <textarea autoFocus className="input min-h-24 text-sm" placeholder="Your talking points: the story you’ll tell, numbers to mention, what you’ll avoid…" value={x.notes} onChange={(e) => set(x.id, { notes: e.target.value })} />
                </div>
              )}
            </div>
          );
        })}
        <form className="flex items-center gap-3 px-2.5 pt-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onChange([...questions, { id: uid(), text: text.trim(), notes: '', source: 'you', done: false }]); setText(''); } }}>
          <Plus size={15} className="shrink-0 text-zinc-600" />
          <input className="min-w-0 flex-1 bg-transparent py-1 text-sm text-zinc-300 outline-none placeholder:text-zinc-600" placeholder="Add a question you expect…" value={text} onChange={(e) => setText(e.target.value)} />
        </form>
      </div>
    </Section>
  );
}

/* ---------- project stories ---------- */

function StoriesSection({ track, bundle, storyIds, onChange }: { track: ReturnType<typeof useTrack>; bundle: PrepBundle; storyIds: string[]; onChange: (ids: string[]) => void }) {
  const [picking, setPicking] = useState(false);
  const chosen = useMemo(() => storyIds.map((id) => bundle.answers.find((x) => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x), [storyIds, bundle.answers]);
  const toggle = (id: string) => onChange(storyIds.includes(id) ? storyIds.filter((x) => x !== id) : [...storyIds, id]);

  return (
    <Section
      title="Project stories"
      icon={<BookOpen size={15} />}
      actions={bundle.answers.length > 0 && <button className="btn-outline py-1.5 text-xs" onClick={() => setPicking((p) => !p)}>{picking ? 'Done choosing' : 'Choose stories'}</button>}
    >
      <p className="-mt-2 mb-3 text-xs text-zinc-500">Pulled from your <Link to={`/${trackPath(track)}/bank`} className="text-violet-300 hover:text-violet-200">Info Bank</Link> ready answers. Pick the ones that prove you fit this role.</p>
      {!bundle.answers.length ? (
        <p className="rounded-xl bg-white/[0.03] px-3.5 py-3 text-sm text-zinc-500 ring-1 ring-white/[0.06]">Your Info Bank has no ready answers yet. Add a few project stories there and they’ll show up here.</p>
      ) : picking ? (
        <div className="flex flex-wrap gap-1.5">
          {bundle.answers.map((x) => (
            <button key={x.id} onClick={() => toggle(x.id)} className={`chip max-w-full transition ${storyIds.includes(x.id) ? 'bg-violet-500/15 text-violet-200 ring-violet-400/30' : 'bg-transparent text-zinc-400 ring-white/10 hover:text-zinc-200'}`}>
              <span className="truncate">{x.question || 'Untitled answer'}</span>
            </button>
          ))}
        </div>
      ) : !chosen.length ? (
        <p className="text-sm text-zinc-500">No stories chosen yet. Use “Choose stories” to pick some.</p>
      ) : (
        <div className="space-y-2.5">
          {chosen.map((x) => (
            <div key={x.id} className="tile px-4 py-3 hover:!bg-white/[0.03]">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-zinc-100">{x.question || 'Untitled answer'}</p>
                <button className="text-zinc-600 transition hover:text-rose-300" onClick={() => toggle(x.id)} aria-label="Remove story"><X size={14} /></button>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-zinc-400">{x.answer || 'No answer written yet.'}</p>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ---------- checklists ---------- */

/** A one-line text box that grows to fit, so long items wrap in the narrow side column. */
function GrowText({ value, onChange, className, label }: { value: string; onChange: (v: string) => void; className: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`min-w-0 flex-1 resize-none overflow-hidden bg-transparent leading-snug outline-none ${className}`}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      aria-label={label}
    />
  );
}

function Checklist({ items, onChange, placeholder, progress }: { items: ChecklistItem[]; onChange: (v: ChecklistItem[]) => void; placeholder: string; progress?: boolean }) {
  const [text, setText] = useState('');
  const n = items.filter((c) => c.done).length;
  return (
    <>
      {progress && (
        <div className="mb-3 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-300" style={{ width: `${items.length ? (n / items.length) * 100 : 0}%` }} />
          </div>
          <span className={`font-mono text-xs ${items.length && n === items.length ? 'text-emerald-300' : 'text-zinc-500'}`}>{n}/{items.length}</span>
        </div>
      )}
      <div className="-mx-2 space-y-0.5">
        {items.map((c) => (
          <div key={c.id} className={`group flex items-start gap-3 rounded-lg px-2 py-1.5 transition ${c.done ? 'bg-emerald-500/[0.04]' : 'hover:bg-white/[0.03]'}`}>
            <div className="pt-px"><CheckBox checked={c.done} onChange={(done) => onChange(items.map((x) => (x.id === c.id ? { ...x, done } : x)))} /></div>
            <GrowText
              className={`text-sm ${c.done ? 'text-zinc-500 line-through decoration-zinc-600' : 'text-zinc-100'}`}
              value={c.text}
              onChange={(text) => onChange(items.map((x) => (x.id === c.id ? { ...x, text } : x)))}
              label="Checklist item"
            />
            <button className="mt-0.5 text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300 focus:opacity-100" onClick={() => onChange(items.filter((x) => x.id !== c.id))} aria-label="Remove item"><X size={14} /></button>
          </div>
        ))}
        <form className="flex items-center gap-3 px-2 pt-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onChange([...items, { id: uid(), text: text.trim(), done: false }]); setText(''); } }}>
          <Plus size={15} className="shrink-0 text-zinc-600" />
          <input className="min-w-0 flex-1 bg-transparent text-sm text-zinc-300 outline-none placeholder:text-zinc-600" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        </form>
      </div>
    </>
  );
}

/* ---------- debriefs and lessons ---------- */

export function Stars({ n, onChange }: { n: number; onChange?: (n: number) => void }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const star = <Star size={onChange ? 20 : 12} className={i <= n ? 'fill-amber-400 text-amber-400' : 'text-zinc-600'} />;
        return onChange
          ? <button key={i} type="button" onClick={() => onChange(i)} aria-label={`${i} star${i > 1 ? 's' : ''}`} className="rounded p-0.5 transition hover:scale-110">{star}</button>
          : <span key={i}>{star}</span>;
      })}
    </span>
  );
}

function DebriefCard({ d, title, onDelete }: { d: Debrief; title?: string; onDelete?: () => void }) {
  const lines = d.asked.split('\n').map((l) => l.trim()).filter(Boolean);
  return (
    <div className="tile px-4 py-3 hover:!bg-white/[0.03]">
      <div className="flex flex-wrap items-center gap-2">
        {title && <span className="text-sm font-medium text-zinc-100">{title}</span>}
        <span className={`chip ${STAGE_META[d.stage].cls}`}>{STAGE_META[d.stage].label}</span>
        <span className={`chip ${OUTCOME_META[d.outcome].cls}`}>{OUTCOME_META[d.outcome].label}</span>
        <Stars n={d.rating} />
        <span className="ml-auto text-xs text-zinc-500">{fmtDate(d.date)} · {d.by}</span>
        {onDelete && <button className="text-zinc-600 transition hover:text-rose-300" onClick={onDelete} aria-label="Delete debrief"><Trash2 size={13} /></button>}
      </div>
      <div className="mt-2.5 grid gap-3 text-sm sm:grid-cols-3">
        <div><p className="label mb-1">They asked</p>{lines.length ? <ul className="ml-4 list-disc space-y-0.5 text-zinc-300">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="text-zinc-500">—</p>}</div>
        <div><p className="label mb-1">Went well</p><p className="whitespace-pre-line text-zinc-300">{d.wentWell || '—'}</p></div>
        <div><p className="label mb-1">To improve</p><p className="whitespace-pre-line text-zinc-300">{d.toImprove || '—'}</p></div>
      </div>
    </div>
  );
}

function DebriefsSection({ debriefs, onLog, onDelete }: { debriefs: Debrief[]; onLog: () => void; onDelete: (d: Debrief) => Promise<void> }) {
  const confirm = useConfirm();
  const sorted = [...debriefs].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Section title="Debriefs" icon={<NotebookPen size={15} />} actions={<button className="btn-outline py-1.5 text-xs" onClick={onLog}><Plus size={14} /> Log debrief</button>}>
      <p className="-mt-2 mb-3 text-xs text-zinc-500">After each round, log what they asked and how it went. The questions feed the next prep page for this kind of role.</p>
      {!sorted.length ? (
        <p className="text-sm text-zinc-500">Nothing logged yet.</p>
      ) : (
        <div className="space-y-2.5">
          {sorted.map((d) => (
            <DebriefCard key={d.id} d={d} onDelete={async () => { if (await confirm({ title: 'Delete this debrief?', message: 'Its notes will be removed from this prep page and from later ones.', danger: true })) await onDelete(d); }} />
          ))}
        </div>
      )}
    </Section>
  );
}

function LessonsSection({ lessons, track }: { lessons: PrepBundle['lessons']; track: ReturnType<typeof useTrack> }) {
  return (
    <Section title="Lessons from past interviews" icon={<Lightbulb size={15} />}>
      {!lessons.length ? (
        <p className="text-sm text-zinc-500">Debriefs from interviews for the same kind of role, or at the same company, will show here.</p>
      ) : (
        <div className="space-y-3">
          {lessons.map((l) => (
            <Link key={l.debrief.id} to={`/${trackPath(track)}/interviews/${l.applicationId}`} className="block rounded-xl px-3 py-2.5 ring-1 ring-white/[0.06] transition hover:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium text-zinc-100">{l.title}</p>
                <Stars n={l.debrief.rating} />
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500">
                <History size={11} /> {l.company || '—'} · {fmtDate(l.debrief.date)}
                {l.sameCompany && <span className="chip bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-300 ring-amber-400/20">Same company</span>}
              </p>
              {l.debrief.toImprove && <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-300"><span className="text-zinc-500">To improve: </span>{l.debrief.toImprove}</p>}
            </Link>
          ))}
        </div>
      )}
    </Section>
  );
}

function DebriefModal({ stage: initial, onClose, onSave }: { stage: Debrief['stage']; onClose: () => void; onSave: (d: Partial<Debrief>, moveTo: 'offer' | 'rejected' | null) => Promise<void> }) {
  const [d, setD] = useState<Partial<Debrief>>({ stage: initial, date: today(), rating: 3, outcome: 'waiting', asked: '', wentWell: '', toImprove: '' });
  const [move, setMove] = useState(true);
  const [busy, setBusy] = useState(false);
  const closing = d.outcome === 'offer' || d.outcome === 'rejected' ? (d.outcome as 'offer' | 'rejected') : null;
  const set = (p: Partial<Debrief>) => setD((x) => ({ ...x, ...p }));
  return (
    <Modal
      title="How did it go?"
      onClose={onClose}
      wide
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={async () => { setBusy(true); await onSave(d, closing && move ? closing : null); setBusy(false); }}>{busy ? 'Saving…' : 'Save debrief'}</button></>}
    >
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Field label="Round">
          <select className="input" value={d.stage} onChange={(e) => set({ stage: e.target.value as Debrief['stage'] })}>
            <option value="assessment">Assessment</option><option value="interview">Interview</option>
          </select>
        </Field>
        <Field label="Date"><input className="input" type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="Outcome">
          <select className="input" value={d.outcome} onChange={(e) => set({ outcome: e.target.value as DebriefOutcome })}>
            {(Object.keys(OUTCOME_META) as DebriefOutcome[]).map((o) => <option key={o} value={o}>{OUTCOME_META[o].label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="How it felt" className="mb-4"><Stars n={d.rating ?? 3} onChange={(rating) => set({ rating })} /></Field>
      <Field label="What they asked (one per line)" className="mb-4">
        <textarea className="input min-h-24" placeholder={'Walk me through a project you shipped\nHow would you debug a memory leak?'} value={d.asked} onChange={(e) => set({ asked: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What went well"><textarea className="input min-h-20" value={d.wentWell} onChange={(e) => set({ wentWell: e.target.value })} /></Field>
        <Field label="What to do better next time"><textarea className="input min-h-20" value={d.toImprove} onChange={(e) => set({ toImprove: e.target.value })} /></Field>
      </div>
      {closing && (
        <label className="mt-4 flex items-center gap-2.5 text-sm text-zinc-300">
          <CheckBox checked={move} onChange={setMove} /> Also move the application to {STAGE_META[closing].label}
        </label>
      )}
    </Modal>
  );
}
