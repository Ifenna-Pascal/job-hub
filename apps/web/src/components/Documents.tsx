import { useEffect, useRef, useState, type DragEvent } from 'react';
import { AlertTriangle, Braces, Code2, Download, Eye, FilePlus2, FileText, Layers, Mail, PenLine, RefreshCw, Server, Trash2, Upload } from 'lucide-react';
import { api, ROLE_KINDS, ROLE_LABEL, type CoverLetter, type CvFile, type RoleKind, type Track } from '../api';
import { CopyButton, Field, Modal, SaveBadge, Section, SidePanel, Skeleton, Spinner, timeAgo, useAutosave, useConfirm, useToast } from './ui';

const ACCEPT = '.pdf,.doc,.docx,.txt,.md';
const ext = (name: string) => (name.split('.').pop() ?? '').toUpperCase().slice(0, 4);

const SLOT: Record<RoleKind, { title: string; blurb: string; icon: typeof Code2; ring: string; tint: string; text: string }> = {
  frontend: { title: 'Front-end CV', blurb: 'React, Next.js, UI and web roles', icon: Code2, ring: 'ring-cyan-400/25', tint: 'from-cyan-500/[0.12]', text: 'text-cyan-300' },
  backend: { title: 'Back-end CV', blurb: 'APIs, Node, Go, platform and data roles', icon: Server, ring: 'ring-amber-400/25', tint: 'from-amber-500/[0.10]', text: 'text-amber-300' },
  fullstack: { title: 'Full-stack CV', blurb: 'Full-stack roles, and any role that is unclear', icon: Layers, ring: 'ring-violet-400/25', tint: 'from-violet-500/[0.12]', text: 'text-violet-300' },
};

/* ---------------- CVs: one slot per role kind ---------------- */

/** Three CV slots (front end, back end, full stack). The right one is picked for each job automatically. */
export function CvSlots({ track, cvs, onChanged }: { track: Track; cvs: CvFile[]; onChanged: () => Promise<void> }) {
  return (
    <div id="cvs" className="scroll-mt-6"><Section title="Your CVs" icon={<FileText size={15} />}>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">
        One CV for each kind of role. When you apply or write a cover letter, the CV that fits the job is picked for you
        (a full-stack CV stands in when a slot is empty).
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {ROLE_KINDS.map((k) => <CvSlot key={k} track={track} kind={k} cv={cvs.find((c) => c.kind === k)} onChanged={onChanged} />)}
      </div>
      {cvs.some((c) => !c.kind) && (
        <div className="mt-4">
          <p className="label">Other CVs</p>
          <div className="space-y-2">
            {cvs.filter((c) => !c.kind).map((cv) => <CvRow key={cv.id} cv={cv} free={ROLE_KINDS.filter((k) => !cvs.some((c) => c.kind === k))} onChanged={onChanged} />)}
          </div>
        </div>
      )}
    </Section></div>
  );
}

function CvSlot({ track, kind, cv, onChanged }: { track: Track; kind: RoleKind; cv?: CvFile; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const confirm = useConfirm();
  const meta = SLOT[kind];
  const Icon = meta.icon;
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState(false);

  const upload = async (file: File) => {
    if (!/\.(pdf|docx?|txt|md)$/i.test(file.name)) return toast('Use a PDF, Word (.docx) or text file', 'err');
    if (cv && !(await confirm({ title: `Replace your ${meta.title}?`, message: <>“{cv.fileName}” will be swapped for “{file.name}”.</>, confirmLabel: 'Replace' }))) return;
    setBusy(true);
    try {
      await api.uploadCv(track, file, meta.title, kind);
      await onChanged();
      toast(`${meta.title} ${cv ? 'replaced' : 'uploaded'}`);
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void upload(f); };
  const remove = async () => {
    if (!cv || !(await confirm({ title: `Delete your ${meta.title}?`, message: 'The file and its text are removed. You can upload a new one any time.', danger: true }))) return;
    await api.deleteCv(cv.id);
    await onChanged();
    toast(`${meta.title} deleted`);
  };

  return (
    <div
      className={`relative flex min-h-56 flex-col overflow-hidden rounded-2xl border bg-gradient-to-b to-transparent p-4 transition ${meta.tint} ${over ? 'border-white/30 ring-2 ' + meta.ring : 'border-white/[0.07]'}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
      <div className="flex items-center gap-3">
        <div className={`grid h-9 w-9 place-items-center rounded-xl bg-black/30 ring-1 ${meta.ring} ${meta.text}`}><Icon size={17} /></div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{meta.title}</p>
          <p className="truncate text-xs text-zinc-500">{meta.blurb}</p>
        </div>
      </div>

      {!cv ? (
        <button
          className="mt-4 flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.12] px-3 py-6 text-center transition hover:border-white/25 hover:bg-white/[0.03]"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
        >
          <Upload size={18} className="text-zinc-400" />
          <span className="text-sm font-medium text-zinc-200">Upload {meta.title}</span>
          <span className="text-xs text-zinc-500">Drop a PDF or Word file here, or click</span>
        </button>
      ) : (
        <div className="mt-4 flex flex-1 flex-col">
          <div className="flex items-start gap-3 rounded-xl bg-black/25 p-3 ring-1 ring-white/[0.05]">
            <div className="grid h-11 w-9 shrink-0 place-items-center rounded-md bg-rose-500/15 text-[9px] font-bold text-rose-200">{ext(cv.fileName)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-100" title={cv.fileName}>{cv.fileName}</p>
              <p className="text-xs text-zinc-500">Uploaded {timeAgo(cv.uploadedAt)}</p>
            </div>
          </div>
          {cv.textLength ? (
            <p className="mt-2 text-xs text-zinc-500">{cv.textLength.toLocaleString()} characters read · AI drafts use this text</p>
          ) : (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-300/90"><AlertTriangle size={13} className="mt-px shrink-0" /> No text could be read from this file. Add it under “Text” so drafts can use it.</p>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-1 pt-3">
            <a className="btn-ghost px-2 py-1 text-xs" href={`/api/cvs/${cv.id}/file`} target="_blank" rel="noreferrer"><Eye size={13} /> View</a>
            <a className="btn-ghost px-2 py-1 text-xs" href={`/api/cvs/${cv.id}/file?download=1`}><Download size={13} /> Download</a>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing(true)}><PenLine size={13} /> Text</button>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => fileRef.current?.click()}><RefreshCw size={13} /> Replace</button>
            <button className="btn-ghost ml-auto px-2 py-1 text-xs hover:text-rose-300" onClick={remove} aria-label={`Delete ${meta.title}`}><Trash2 size={13} /></button>
          </div>
        </div>
      )}

      {busy && (
        <div className="animate-fade-in absolute inset-0 grid place-items-center bg-black/55 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-3"><Spinner /><p className="text-xs text-zinc-300">Uploading and reading…</p></div>
        </div>
      )}
      {editing && cv && <CvTextPanel cv={cv} title={meta.title} onClose={() => { setEditing(false); void onChanged(); }} />}
    </div>
  );
}

/** A CV without a slot (uploaded before the slots existed). */
function CvRow({ cv, free, onChanged }: { cv: CvFile; free: RoleKind[]; onChanged: () => Promise<void> }) {
  const confirm = useConfirm();
  const toast = useToast();
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
      <div className="grid h-8 w-7 shrink-0 place-items-center rounded bg-rose-500/15 text-[8px] font-bold text-rose-200">{ext(cv.fileName)}</div>
      <p className="min-w-0 flex-1 truncate text-sm text-zinc-200">{cv.label} <span className="text-zinc-500">· {cv.fileName}</span></p>
      {free.length > 0 && (
        <select
          className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-xs text-zinc-300 outline-none"
          value=""
          onChange={async (e) => { const kind = e.target.value as RoleKind; await api.updateCv(cv.id, { kind, label: SLOT[kind].title }); await onChanged(); toast(`Now your ${SLOT[kind].title}`); }}
          aria-label="Use as"
        >
          <option value="" disabled>Use as…</option>
          {free.map((k) => <option key={k} value={k}>{SLOT[k].title}</option>)}
        </select>
      )}
      <a className="btn-ghost px-2 py-1 text-xs" href={`/api/cvs/${cv.id}/file`} target="_blank" rel="noreferrer" aria-label="View"><Eye size={13} /></a>
      <button
        className="btn-ghost px-2 py-1 text-xs hover:text-rose-300"
        onClick={async () => { if (await confirm({ title: `Delete “${cv.label}”?`, danger: true })) { await api.deleteCv(cv.id); await onChanged(); } }}
      ><Trash2 size={13} /></button>
    </div>
  );
}

/** The text read out of a CV, which drafts use. Editable, in case the file couldn't be read well. */
export function CvTextPanel({ cv, title, onClose }: { cv: CvFile; title: string; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { api.cvText(cv.id).then((r) => setText(r.text)); }, [cv.id]);
  const status = useAutosave(text, (t) => api.updateCv(cv.id, { text: t }));
  return (
    <SidePanel title={title} subtitle={cv.fileName} onClose={onClose} footer={<><SaveBadge status={status} /><CopyButton value={text ?? ''} label="Copy text" className="btn-outline px-3 py-2 text-sm" /></>}>
      <p className="mb-3 text-sm text-zinc-400">This is the text the writing assistant reads from your CV. Fix anything that came out wrong; your file itself stays as it is.</p>
      {text === null ? (
        <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-4" />)}</div>
      ) : (
        <textarea className="input min-h-[60vh] resize-y font-mono text-[13px] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your CV text here" />
      )}
    </SidePanel>
  );
}

/* ---------------- Cover letters ---------------- */

const BLANKS = ['{company}', '{role}', '{name}', '{date}'];

export function CoverLettersSection({ track, initial }: { track: Track; initial: CoverLetter[] }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [letters, setLetters] = useState(initial);
  const [editing, setEditing] = useState<CoverLetter | null>(null);
  const [pending, setPending] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const create = async (b: { name: string; kind: CoverLetter['kind']; file?: File; text?: string }) => {
    const l = await api.addCoverLetter(track, b);
    setLetters((ls) => [...ls, l]);
    setEditing(l);
    toast(b.file ? 'Letter uploaded: check the text and add blanks' : 'New letter: write it, then add blanks');
  };
  const remove = async (l: CoverLetter) => {
    if (!(await confirm({ title: `Delete “${l.name}”?`, message: 'Drafts already written from it stay in Generated drafts.', danger: true }))) return;
    await api.deleteCoverLetter(l.id);
    setLetters((ls) => ls.filter((x) => x.id !== l.id));
    toast('Cover letter deleted');
  };
  const saved = (l: CoverLetter) => setLetters((ls) => ls.map((x) => (x.id === l.id ? l : x)));

  return (
    <div id="cover-letters" className="scroll-mt-6">
      <Section
        title="Cover letters"
        icon={<Mail size={15} />}
        actions={
          <div className="flex gap-1.5">
            <button className="btn-outline py-1.5 text-xs" onClick={() => fileRef.current?.click()}><Upload size={13} /> Upload</button>
            <button className="btn-outline py-1.5 text-xs" onClick={() => void create({ name: 'New cover letter', kind: 'general', text: '' })}><FilePlus2 size={13} /> Write</button>
          </div>
        }
      >
        <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPending(f); e.target.value = ''; }} />
        <p className="-mt-2 mb-4 text-sm text-zinc-500">
          Your own letters, kept as editable text. Put blanks like <code className="rounded bg-white/[0.06] px-1 text-zinc-300">{'{company}'}</code> and{' '}
          <code className="rounded bg-white/[0.06] px-1 text-zinc-300">{'{role}'}</code> in them. When you write for a job, it gets its own copy with the blanks filled, which you can edit (or tailor with AI).
        </p>
        <div className="space-y-2.5">
          {letters.map((l) => (
            <div key={l.id} className="group rounded-xl border border-white/[0.06] bg-black/20 p-3 transition hover:border-white/[0.12]">
              <div className="flex items-start gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-400/20"><Mail size={16} /></div>
                <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(l)}>
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-100">
                    {l.name}
                    <span className="chip bg-white/[0.04] text-zinc-300 ring-white/10">{ROLE_LABEL[l.kind]}</span>
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500">{l.text || 'Empty — click to write it.'}</p>
                  <p className="mt-1 text-[11px] text-zinc-600">Edited {timeAgo(l.updatedAt)}{l.fileName ? ` · from ${l.fileName}` : ''}</p>
                </button>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing(l)}><PenLine size={13} /> Edit</button>
                  <CopyButton value={l.text} />
                  <button className="btn-ghost px-2 py-1 text-xs hover:text-rose-300" onClick={() => void remove(l)} aria-label={`Delete ${l.name}`}><Trash2 size={13} /></button>
                </div>
              </div>
            </div>
          ))}
          {!letters.length && (
            <button
              className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-white/[0.12] px-4 py-8 text-center transition hover:border-white/25 hover:bg-white/[0.02]"
              onClick={() => fileRef.current?.click()}
            >
              <Mail size={18} className="text-zinc-400" />
              <span className="text-sm font-medium text-zinc-200">Upload your cover letter</span>
              <span className="max-w-sm text-xs text-zinc-500">A Word, PDF or text file. Its text is read out so you can edit it here. Or click “Write” to start from scratch.</span>
            </button>
          )}
        </div>
      </Section>

      {pending && <UploadLetterModal file={pending} onClose={() => setPending(null)} onUpload={async (name, kind) => { await create({ name, kind, file: pending }); setPending(null); }} />}
      {editing && <LetterEditor letter={editing} onSaved={saved} onClose={() => setEditing(null)} />}
    </div>
  );
}

function KindSelect({ value, onChange }: { value: CoverLetter['kind']; onChange: (k: CoverLetter['kind']) => void }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value as CoverLetter['kind'])}>
      {(['general', ...ROLE_KINDS] as const).map((k) => <option key={k} value={k}>{k === 'general' ? 'Any role' : `${ROLE_LABEL[k]} roles`}</option>)}
    </select>
  );
}

function UploadLetterModal({ file, onClose, onUpload }: { file: File; onClose: () => void; onUpload: (name: string, kind: CoverLetter['kind']) => Promise<void> }) {
  const toast = useToast();
  const [name, setName] = useState(file.name.replace(/\.[^.]+$/, ''));
  const [kind, setKind] = useState<CoverLetter['kind']>('general');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await onUpload(name, kind); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Modal
      title="Upload cover letter"
      onClose={onClose}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !name.trim()} onClick={go}>{busy ? <><Spinner size={14} /> Reading…</> : 'Upload'}</button></>}
    >
      <div className="mb-4 flex items-center gap-3 rounded-xl bg-black/25 p-3 ring-1 ring-white/[0.05]">
        <div className="grid h-10 w-8 place-items-center rounded-md bg-rose-500/15 text-[9px] font-bold text-rose-200">{ext(file.name)}</div>
        <p className="truncate text-sm text-zinc-300">{file.name}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Use for"><KindSelect value={kind} onChange={setKind} /></Field>
      </div>
    </Modal>
  );
}

function LetterEditor({ letter, onSaved, onClose }: { letter: CoverLetter; onSaved: (l: CoverLetter) => void; onClose: () => void }) {
  const [l, setL] = useState(letter);
  const area = useRef<HTMLTextAreaElement>(null);
  const status = useAutosave(l, async (x) => onSaved(await api.updateCoverLetter(x.id, { name: x.name, kind: x.kind, text: x.text })));
  const set = (patch: Partial<CoverLetter>) => setL((x) => ({ ...x, ...patch }));
  const insert = (blank: string) => {
    const el = area.current;
    const at = el?.selectionStart ?? l.text.length;
    const end = el?.selectionEnd ?? at;
    set({ text: l.text.slice(0, at) + blank + l.text.slice(end) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + blank.length, at + blank.length); });
  };
  return (
    <SidePanel
      title={l.name || 'Cover letter'}
      subtitle="Cover letter template"
      onClose={onClose}
      footer={<><SaveBadge status={status} /><CopyButton value={l.text} label="Copy text" className="btn-outline px-3 py-2 text-sm" /><button className="btn-primary" onClick={onClose}>Done</button></>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input className="input" value={l.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Use for"><KindSelect value={l.kind} onChange={(kind) => set({ kind })} /></Field>
      </div>
      <div className="mt-4 mb-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-xs text-zinc-500"><Braces size={13} /> Insert a blank:</span>
        {BLANKS.map((b) => <button key={b} className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-xs text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.1]" onClick={() => insert(b)}>{b}</button>)}
      </div>
      <textarea
        ref={area}
        className="input min-h-[55vh] resize-y leading-relaxed"
        value={l.text}
        onChange={(e) => set({ text: e.target.value })}
        placeholder={'Dear Hiring Manager,\n\nI’m applying for the {role} role at {company}…'}
      />
      <p className="mt-2 text-xs text-zinc-500">Blanks are filled in for each job. [Company Name] and [Job Title] work too.</p>
    </SidePanel>
  );
}
