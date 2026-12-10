import { useEffect, useState } from 'react';
import { Library, Mail, RefreshCw, Sparkles, Wand2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, roleKindOf, ROLE_LABEL, type Application, type Client, type Priority, type CoverLetter, type CvFile, type Draft, type Job, type Site, type Track } from '../api';
import { CopyButton, Field, Modal, SaveBadge, Spinner, Tabs, today, uid, useAutosave, useToast, trackPath } from './ui';

/** Log a new application — from a scouted job, or manually — for yourself or for one of your clients. */
export function LogApplicationModal({ track, job, onClose, onSaved }: { track: Track; job?: Job; onClose: () => void; onSaved: (a: Application) => void }) {
  const toast = useToast();
  const [cvs, setCvs] = useState<CvFile[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [forId, setForId] = useState(''); // '' = yourself
  const [mode, setMode] = useState<'applied' | 'schedule'>('applied');
  const [form, setForm] = useState({
    title: job?.title ?? '', company: job?.company ?? '', url: job?.applyUrl ?? '', pay: job?.pay ?? '',
    cvId: '', siteId: '', appliedAt: today(), followUpAt: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), notes: '',
    docId: '', source: job?.platform || job?.source || '', applyBy: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), priority: 'high' as Priority,
  });
  const [busy, setBusy] = useState(false);
  const client = clients.find((c) => c.id === forId);

  useEffect(() => {
    api.bank(track).then((b) => {
      setCvs(b.cvs);
      const kind = track === 'frontend' ? roleKindOf({ title: job?.title ?? form.title, tags: job?.tags }) : null;
      const fit = (kind && (b.cvs.find((c) => c.kind === kind) ?? b.cvs.find((c) => c.kind === 'fullstack'))) || b.cvs.find((c) => c.isDefault);
      setForm((f) => ({ ...f, cvId: fit?.id ?? '' }));
    });
    api.sites(track).then((s) => {
      setSites(s);
      const guess = job && s.find((x) => job.company.toLowerCase().replace(/[^a-z0-9]/g, '').includes(x.name.toLowerCase().replace(/[^a-z0-9]/g, '')));
      if (guess) setForm((f) => ({ ...f, siteId: guess.id, source: guess.name }));
    });
    api.clients().then((l) => {
      const active = l.filter((c) => c.status === 'active');
      setClients(active);
      if (job?.applicationId && active[0]) setForId(active[0].id); // you've applied yourself already
    }).catch(() => {});
  }, [track, job]);

  // A client's own CV is the natural pick when applying for them.
  const pickClient = (id: string) => {
    setForId(id);
    const c = clients.find((x) => x.id === id);
    const cv = c?.docs.find((d) => /cv|resume|résumé/i.test(`${d.label} ${d.fileName}`)) ?? c?.docs[0];
    setForm((f) => ({ ...f, docId: cv?.id ?? '' }));
  };

  const save = async () => {
    setBusy(true);
    try {
      if (!client) {
        const a = await api.addApplication(track, { title: form.title, company: form.company, url: form.url, pay: form.pay, appliedAt: form.appliedAt, notes: form.notes, jobId: job?.id, cvId: form.cvId || null, siteId: form.siteId || null, followUpAt: form.followUpAt || null });
        toast('Application logged');
        onSaved(a);
      } else if (mode === 'applied') {
        await api.addClientApp(client.id, { title: form.title, company: form.company, url: form.url, pay: form.pay, source: form.source, notes: form.notes, appliedAt: form.appliedAt, followUpAt: form.followUpAt || null, docId: form.docId || null, jobId: job?.id ?? null, track });
        toast(`Logged for ${client.name}`);
      } else {
        const where = form.company ? ` at ${form.company}` : '';
        await api.addClientTask(client.id, {
          title: `Apply: ${form.title}${where}`,
          description: [form.pay && `Pay: ${form.pay}`, form.source && `Found on: ${form.source}`, form.notes].filter(Boolean).join('\n'),
          status: 'todo', priority: form.priority, dueDate: form.applyBy || null,
          links: form.url ? [{ id: uid(), label: 'Job posting', url: form.url }] : [],
        });
        toast(`Scheduled on ${client.name}’s board`);
      }
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const scheduling = !!client && mode === 'schedule';

  return (
    <Modal
      title={job ? 'Log this application' : 'Add application'}
      onClose={onClose}
      wide
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !form.title.trim() || (!client && !!job?.applicationId)} onClick={save}>{busy ? 'Saving…' : scheduling ? 'Add to their board' : client ? `Log for ${client.name}` : 'Save application'}</button></>}
    >
      {clients.length > 0 && (
        <div className="mb-5 rounded-xl bg-white/[0.025] p-3.5 ring-1 ring-white/[0.06]">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Applying for">
              <select className="input" value={forId} onChange={(e) => pickClient(e.target.value)}>
                <option value="" disabled={!!job?.applicationId}>Myself{job?.applicationId ? ' (already logged)' : ''}</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            {client && (
              <Field label="What to do">
                <Tabs value={mode} onChange={setMode} items={[{ id: 'applied', label: 'Already applied' }, { id: 'schedule', label: 'Schedule it' }]} />
              </Field>
            )}
          </div>
          {client && <p className="mt-2.5 text-xs text-zinc-500">{scheduling ? `Adds “Apply” to ${client.name}’s To do with the job link and a deadline.` : `Goes into ${client.name}’s Applications, where they can follow it.`}</p>}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role" className="sm:col-span-2"><input className="input" value={form.title} onChange={set('title')} autoFocus={!job} /></Field>
        <Field label="Company"><input className="input" value={form.company} onChange={set('company')} /></Field>
        <Field label="Pay"><input className="input" value={form.pay} onChange={set('pay')} placeholder="$40–60/hr" /></Field>
        <Field label="Link" className="sm:col-span-2"><input className="input" value={form.url} onChange={set('url')} placeholder="https://" /></Field>
        {!client ? (
          <>
            <Field label="CV used">
              <select className="input" value={form.cvId} onChange={set('cvId')}>
                <option value="">—</option>
                {cvs.map((c) => <option key={c.id} value={c.id}>{c.label}{c.isDefault && !c.kind ? ' (default)' : ''}</option>)}
              </select>
            </Field>
            <Field label="Job site">
              <select className="input" value={form.siteId} onChange={set('siteId')}>
                <option value="">—</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          </>
        ) : (
          <>
            {!scheduling && (
              <Field label={`${client.name}’s CV sent`}>
                <select className="input" value={form.docId} onChange={set('docId')}>
                  <option value="">—</option>
                  {client.docs.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </Field>
            )}
            <Field label="Where it was found"><input className="input" value={form.source} onChange={set('source')} placeholder="LinkedIn, referral…" /></Field>
          </>
        )}
        {scheduling ? (
          <>
            <Field label="Apply by"><input className="input" type="date" value={form.applyBy} onChange={set('applyBy')} /></Field>
            <Field label="Priority">
              <select className="input" value={form.priority} onChange={set('priority')}>
                <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
              </select>
            </Field>
          </>
        ) : (
          <>
            <Field label="Applied on"><input className="input" type="date" value={form.appliedAt} onChange={set('appliedAt')} /></Field>
            <Field label="Follow up on"><input className="input" type="date" value={form.followUpAt} onChange={set('followUpAt')} /></Field>
          </>
        )}
        <Field label="Notes" className="sm:col-span-2"><textarea className="input min-h-20" value={form.notes} onChange={set('notes')} placeholder={scheduling ? 'Anything they should know before applying…' : 'Referral used, screening answers, anything to remember…'} /></Field>
      </div>
    </Modal>
  );
}

/** AI writing help: cover letter, answer to a question, or a short pitch. */
export function DraftModal({ track, job, onClose }: { track: Track; job?: Job; onClose: () => void }) {
  const [kind, setKind] = useState<'cover_letter' | 'answer' | 'pitch'>('cover_letter');
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<Draft | null>(null);
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState<false | 'fill' | 'ai' | 'gen'>(false);
  const [letters, setLetters] = useState<CoverLetter[] | null>(null);
  const [letterId, setLetterId] = useState('');
  const toast = useToast();
  useEffect(() => {
    api.bank(track).then((b) => {
      setLetters(b.coverLetters);
      const kind = job ? roleKindOf(job) : null;
      const pick = b.coverLetters.find((l) => l.kind === kind) ?? b.coverLetters.find((l) => l.kind === 'general') ?? b.coverLetters[0];
      setLetterId(pick?.id ?? '');
    });
  }, [track, job]);
  const useLetter = kind === 'cover_letter' && !!letters?.length;
  // Every edit is saved back to the copy kept in the Info Bank.
  const status = useAutosave(edit, (e) => api.updateDraft(e.id, { text: e.text }));
  const text = edit?.text ?? '';

  const show = (r: Draft) => { setResult(r); setEdit({ id: r.draft.id, text: r.text }); };
  const run = async () => {
    setBusy('gen');
    try { show(await api.draft(track, { kind, jobId: job?.id, question: kind === 'answer' ? question : undefined })); }
    catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  /** A copy of one of your own letters for this job: blanks filled, or tailored by AI. */
  const fromLetter = async (ai: boolean) => {
    setBusy(ai ? 'ai' : 'fill');
    try {
      const r = await api.letterForJob(track, letterId, { jobId: job?.id, ai });
      show(r);
      if (ai && !r.ai) toast(r.error ?? 'AI isn’t set up, so the blanks were filled in instead', 'err');
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={job ? `Write for: ${job.title}` : 'Writing assistant'} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={kind} onChange={(k) => { setKind(k); setResult(null); }} items={[{ id: 'cover_letter', label: 'Cover letter' }, { id: 'answer', label: 'Answer a question' }, { id: 'pitch', label: 'Short pitch' }]} />
      </div>
      {kind === 'answer' && (
        <Field label="Application question" className="mb-4">
          <input className="input" placeholder='e.g. "Why are you interested in AI training work?"' value={question} onChange={(e) => setQuestion(e.target.value)} />
        </Field>
      )}
      {!result && useLetter ? (
        <div className="rounded-xl border border-white/[0.08] bg-black/20 p-5">
          <Field label="Start from your letter">
            <select className="input" value={letterId} onChange={(e) => setLetterId(e.target.value)}>
              {letters!.map((l) => <option key={l.id} value={l.id}>{l.name} · {ROLE_LABEL[l.kind]}</option>)}
            </select>
          </Field>
          <p className="mt-3 mb-4 text-sm text-zinc-400">
            You get this job’s own copy to edit, saved under Generated drafts. Your original letter isn’t changed.
            {job && <> This role looks <span className="text-zinc-200">{ROLE_LABEL[roleKindOf(job)].toLowerCase()}</span>.</>}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline" disabled={!!busy} onClick={() => fromLetter(false)}>{busy === 'fill' ? <Spinner size={15} /> : <Mail size={15} />} Fill in for this job</button>
            {job && <button className="btn-primary" disabled={!!busy} onClick={() => fromLetter(true)}>{busy === 'ai' ? <Spinner size={15} /> : <Wand2 size={15} />} {busy === 'ai' ? 'Tailoring…' : 'Tailor to this job with AI'}</button>}
          </div>
        </div>
      ) : !result ? (
        <div className="rounded-xl border border-dashed border-white/10 p-6 text-center">
          <p className="mb-4 text-sm text-zinc-400">Uses your Info Bank, ready answers and default CV{job ? ', plus this job’s description' : ''}. Drafts only use facts already in your bank.</p>
          <button className="btn-primary" disabled={!!busy || (kind === 'answer' && !question.trim())} onClick={run}>
            {busy ? <Spinner size={15} /> : <Sparkles size={15} />} {busy ? 'Writing…' : 'Generate draft'}
          </button>
          {kind === 'cover_letter' && letters && !letters.length && (
            <p className="mt-4 text-xs text-zinc-500">Have your own cover letter? <Link to={`/${trackPath(track)}/bank#cover-letters`} onClick={onClose} className="text-zinc-300 underline underline-offset-4">Add it in Info Bank</Link> and it becomes the starting point.</p>
          )}
        </div>
      ) : (
        <>
          {!result.ai && !result.draft.templateId && <p className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{result.error ?? 'Template draft.'}</p>}
          <div className="mb-2 flex items-center justify-between text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5"><Library size={13} /> Saved to <Link to={`/${trackPath(track)}/bank#drafts`} onClick={onClose} className="text-zinc-300 underline underline-offset-4">Info Bank → Generated drafts</Link> · edit freely</span>
            <SaveBadge status={status} />
          </div>
          <textarea className="input min-h-72 resize-y leading-relaxed" value={text} onChange={(e) => setEdit((d) => d && { ...d, text: e.target.value })} />
          <div className="mt-3 flex items-center justify-between">
            <button className="btn-ghost" disabled={!!busy} onClick={() => setResult(null)}><RefreshCw size={14} /> Start again</button>
            <CopyButton value={text} label="Copy text" className="btn-outline px-3 py-2 text-sm" />
          </div>
        </>
      )}
    </Modal>
  );
}
