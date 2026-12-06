import { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Info, ListPlus, MessageSquareQuote, Plus, Star, Trash2, Upload, UserRound } from 'lucide-react';
import { api, type Bank, type Profile } from '../api';
import { CoverLettersSection, CvSlots } from '../components/Documents';
import { DraftsSection } from '../components/Drafts';
import { CopyButton, Field, Modal, OpenLink, PageHeader, SaveBadge, Section, TrackEyebrow, timeAgo, uid, useAutosave, useToast, useTrack, PageSkeleton, useConfirm } from '../components/ui';

const FIELDS: { key: keyof Profile; label: string; link?: boolean; wide?: boolean }[] = [
  { key: 'fullName', label: 'Full name' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'location', label: 'Location' },
  { key: 'linkedin', label: 'LinkedIn', link: true },
  { key: 'github', label: 'GitHub', link: true },
  { key: 'portfolio', label: 'Portfolio', link: true },
  { key: 'hourlyRate', label: 'Expected rate' },
  { key: 'headline', label: 'Headline', wide: true },
  { key: 'availability', label: 'Availability', wide: true },
];

export default function InfoBank() {
  const track = useTrack();
  const toast = useToast();
  const confirm = useConfirm();
  const [bank, setBank] = useState<Bank | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLabel, setUploadLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setBank(null); api.bank(track).then(setBank); }, [track]);
  const loaded = !!bank;
  useEffect(() => {
    if (loaded && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [loaded]);
  const status = useAutosave(bank, (b) => api.saveBank(track, { profile: b.profile, customFields: b.customFields, answers: b.answers }));

  if (!bank) return <PageSkeleton />;
  const setProfile = (k: keyof Profile, v: string) => setBank({ ...bank, profile: { ...bank.profile, [k]: v } });
  const reloadCvs = async () => { const b = await api.bank(track); setBank((cur) => (cur ? { ...cur, cvs: b.cvs } : b)); };
  const software = track === 'frontend';

  const doUpload = async () => {
    if (!uploadFile) return;
    setBusy(true);
    try {
      await api.uploadCv(track, uploadFile, uploadLabel || uploadFile.name.replace(/\.[^.]+$/, ''));
      await reloadCvs();
      toast('CV uploaded');
      setUploadFile(null);
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader
        eyebrow={<TrackEyebrow track={track} />}
        title="Info Bank"
        subtitle="Everything needed to fill an application — one click to copy."
        actions={<SaveBadge status={status} />}
      />

      {software && <div className="mb-5"><CvSlots track={track} cvs={bank.cvs} onChanged={reloadCvs} /></div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <CoverLettersSection key={track} track={track} initial={bank.coverLetters} />
          <Section title="Profile" icon={<UserRound size={15} />}>
            <div className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map(({ key, label, link, wide }) => (
                <Field key={key} label={label} className={wide ? 'sm:col-span-2' : ''}>
                  <div className="flex items-center gap-1">
                    <input className="input" value={bank.profile[key]} onChange={(e) => setProfile(key, e.target.value)} />
                    {link && <OpenLink href={bank.profile[key]} />}
                    <CopyButton value={bank.profile[key]} />
                  </div>
                </Field>
              ))}
            </div>
          </Section>

          <Section
            title="Ready answers"
            icon={<MessageSquareQuote size={15} />}
            actions={<button className="btn-outline py-1.5 text-xs" onClick={() => setBank({ ...bank, answers: [...bank.answers, { id: uid(), question: '', answer: '' }] })}><Plus size={14} /> Add answer</button>}
          >
            <p className="-mt-2 mb-4 text-sm text-zinc-500">Approved answers to common application questions. AI drafts use these too.</p>
            <div className="space-y-3">
              {bank.answers.map((a, i) => (
                <div key={a.id} className="rounded-xl border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex items-center gap-1">
                    <input
                      className="w-full bg-transparent px-1 text-sm font-medium text-zinc-100 outline-none placeholder:text-zinc-600"
                      placeholder="Question"
                      value={a.question}
                      onChange={(e) => setBank({ ...bank, answers: bank.answers.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) })}
                    />
                    <CopyButton value={a.answer} label="Copy" />
                    <button className="btn-ghost px-2 py-1.5 hover:text-rose-300" onClick={() => setBank({ ...bank, answers: bank.answers.filter((x) => x.id !== a.id) })}><Trash2 size={14} /></button>
                  </div>
                  <textarea
                    className="input mt-2 min-h-24 resize-y leading-relaxed"
                    placeholder="Answer"
                    value={a.answer}
                    onChange={(e) => setBank({ ...bank, answers: bank.answers.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })}
                  />
                </div>
              ))}
            </div>
          </Section>
          <DraftsSection track={track} initial={bank.drafts} />
        </div>

        <div className="space-y-5">
          {!software && <div id="cvs" className="scroll-mt-6"><Section
            title="CV versions"
            icon={<FileText size={15} />}
            actions={<button className="btn-outline py-1.5 text-xs" onClick={() => fileRef.current?.click()}><Upload size={13} /> Upload</button>}
          >
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt,.md" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setUploadFile(f); setUploadLabel(f.name.replace(/\.[^.]+$/, '')); } e.target.value = ''; }} />
            <div className="space-y-2">
              {bank.cvs.map((cv) => (
                <div key={cv.id} className={`rounded-xl border p-3 ${cv.isDefault ? 'border-violet-400/25 bg-violet-500/[0.06]' : 'border-white/[0.06] bg-black/20'}`}>
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-8 shrink-0 place-items-center rounded-md bg-rose-500/15 text-[9px] font-bold text-rose-300">PDF</div>
                    <div className="min-w-0 flex-1">
                      <input
                        className="w-full bg-transparent text-sm font-medium text-zinc-100 outline-none"
                        defaultValue={cv.label}
                        onBlur={(e) => e.target.value !== cv.label && api.updateCv(cv.id, { label: e.target.value }).then(reloadCvs)}
                      />
                      <p className="truncate text-xs text-zinc-500">{cv.fileName} · {timeAgo(cv.uploadedAt)}</p>
                    </div>
                    {cv.isDefault && <span className="chip bg-violet-500/15 text-violet-200 ring-violet-400/25">Default</span>}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    <a className="btn-ghost px-2 py-1 text-xs" href={`/api/cvs/${cv.id}/file`} target="_blank" rel="noreferrer"><Eye size={13} /> View</a>
                    <a className="btn-ghost px-2 py-1 text-xs" href={`/api/cvs/${cv.id}/file?download=1`}><Download size={13} /> Download</a>
                    {!cv.isDefault && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => api.updateCv(cv.id, { isDefault: true }).then(reloadCvs)}><Star size={13} /> Make default</button>}
                    <button
                      className="btn-ghost ml-auto px-2 py-1 text-xs hover:text-rose-300"
                      onClick={async () => { if (await confirm({ title: `Delete “${cv.label}”?`, message: 'The file is removed for good.', danger: true })) { await api.deleteCv(cv.id); reloadCvs(); } }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
              {!bank.cvs.length && <p className="text-sm text-zinc-500">No CV yet — upload one. Keep separate versions (e.g. "AI Training CV — Dec 2026").</p>}
            </div>
          </Section></div>}

          <Section title="Notes for whoever applies" icon={<Info size={15} />}>
            <textarea
              className="input min-h-44 resize-y leading-relaxed"
              value={bank.profile.assistantNotes}
              onChange={(e) => setProfile('assistantNotes', e.target.value)}
              placeholder="Context, rules and preferences for the person applying on your behalf…"
            />
          </Section>

          <Section
            title="Other details"
            icon={<ListPlus size={15} />}
            actions={<button className="btn-ghost py-1 text-xs" onClick={() => setBank({ ...bank, customFields: [...bank.customFields, { id: uid(), label: '', value: '' }] })}><Plus size={14} /> Add</button>}
          >
            <div className="space-y-3.5">
              {bank.customFields.map((f, i) => (
                <div key={f.id} className="group">
                  <div className="flex items-center justify-between">
                    <input
                      className="label mb-1 w-full bg-transparent outline-none placeholder:text-zinc-700"
                      placeholder="LABEL"
                      value={f.label}
                      onChange={(e) => setBank({ ...bank, customFields: bank.customFields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                    />
                    <button className="text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" onClick={() => setBank({ ...bank, customFields: bank.customFields.filter((x) => x.id !== f.id) })}><Trash2 size={13} /></button>
                  </div>
                  <div className="flex items-center gap-1">
                    <input className="input" value={f.value} onChange={(e) => setBank({ ...bank, customFields: bank.customFields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                    <CopyButton value={f.value} />
                  </div>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>

      {uploadFile && (
        <Modal
          title="Upload CV version"
          onClose={() => setUploadFile(null)}
          footer={<><button className="btn-ghost" onClick={() => setUploadFile(null)}>Cancel</button><button className="btn-primary" disabled={busy} onClick={doUpload}>{busy ? 'Uploading…' : 'Upload'}</button></>}
        >
          <p className="mb-4 text-sm text-zinc-400">{uploadFile.name}</p>
          <Field label="Name this version">
            <input autoFocus className="input" value={uploadLabel} onChange={(e) => setUploadLabel(e.target.value)} placeholder="e.g. AI Training CV — Dec 2026" />
          </Field>
        </Modal>
      )}
    </>
  );
}
