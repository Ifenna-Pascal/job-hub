import { useEffect, useRef, useState, type DragEvent } from 'react';
import { AlertCircle, BookUser, Download, Eye, FileText, FileUp, ListPlus, Paperclip, Plus, Trash2, Upload, UserRound } from 'lucide-react';
import { api, CLIENT_PROFILE_FIELDS, type Client, type ClientField, type ClientProfileKey } from '../../api';
import { useAuth } from '../../auth';
import { CopyButton, Field, OpenLink, SaveBadge, Section, Spinner, Toggle, timeAgo, uid, useAutosave, useConfirm, useToast } from '../ui';

type Editable = Pick<Client, 'profile' | 'bio' | 'fields'>;

/** The client's bio: profile, long-form background, the details asked of them, and their documents. */
export function ClientBio({ client, isClient, onChange }: { client: Client; isClient: boolean; onChange: (c: Client) => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Editable>({ profile: client.profile, bio: client.bio, fields: client.fields });
  const [importing, setImporting] = useState(false);
  const bioFile = useRef<HTMLInputElement>(null);
  const status = useAutosave(form, async (f) => onChange(await api.saveClient(client.id, f)));
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); }, []);

  const setProfile = (k: ClientProfileKey, v: string) => setForm((f) => ({ ...f, profile: { ...f.profile, [k]: v } }));
  const setField = (id: string, patch: Partial<ClientField>) => setForm((f) => ({ ...f, fields: f.fields.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

  const importBio = async (file: File) => {
    setImporting(true);
    try {
      const { text } = await api.readClientFile(client.id, file);
      setForm((f) => ({ ...f, bio: f.bio.trim() ? `${f.bio.trim()}\n\n${text}` : text }));
      toast(`Added the text from ${file.name}`);
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setImporting(false); }
  };

  const asked = form.fields.filter((f) => f.ask);
  const missing = asked.filter((f) => !f.value.trim()).length;

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <Section title="Profile" icon={<UserRound size={15} />} actions={<SaveBadge status={status} />}>
          <div className="grid gap-4 sm:grid-cols-2">
            {CLIENT_PROFILE_FIELDS.map(([key, label, kind]) => (
              <Field key={key} label={label} className={kind === 'wide' ? 'sm:col-span-2' : ''}>
                <div className="flex items-center gap-1">
                  <input className="input" value={form.profile[key] ?? ''} onChange={(e) => setProfile(key, e.target.value)} />
                  {kind === 'link' && <OpenLink href={form.profile[key] ?? ''} />}
                  <CopyButton value={form.profile[key] ?? ''} />
                </div>
              </Field>
            ))}
          </div>
        </Section>

        <Section
          title="Bio & background"
          icon={<BookUser size={15} />}
          actions={
            <>
              <input ref={bioFile} type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBio(f); e.target.value = ''; }} />
              <button className="btn-outline py-1.5 text-xs" disabled={importing} onClick={() => bioFile.current?.click()}>{importing ? <Spinner size={13} /> : <FileUp size={13} />} Import from file</button>
            </>
          }
        >
          <p className="-mt-2 mb-3 text-sm text-zinc-500">
            {isClient ? 'Tell us about yourself: experience, strengths, what you want next.' : 'Everything about them: experience, strengths, story, what they want next. Paste it, or import the text from a CV or bio file.'}
          </p>
          <textarea
            className="input min-h-72 resize-y leading-relaxed"
            value={form.bio}
            onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
            placeholder={'Career summary, key projects, strengths, what they are looking for…'}
          />
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
            <span>{form.bio.trim() ? `${form.bio.trim().split(/\s+/).length.toLocaleString()} words` : 'Empty'}</span>
            <CopyButton value={form.bio} label="Copy bio" />
          </div>
        </Section>

        <div id="details" className="scroll-mt-6">
          <Section
            title={isClient ? 'Details we need from you' : 'Details'}
            icon={<ListPlus size={15} />}
            actions={!isClient && (
              <button className="btn-outline py-1.5 text-xs" onClick={() => setForm((f) => ({ ...f, fields: [...f.fields, { id: uid(), label: '', hint: '', value: '', ask: true, updatedAt: '', updatedBy: '' }] }))}>
                <Plus size={13} /> Add field
              </button>
            )}
          >
            <p className="-mt-2 mb-4 text-sm text-zinc-500">
              {isClient
                ? missing ? <>Please fill in the <b className="text-amber-200">{missing}</b> empty field{missing === 1 ? '' : 's'} below. Everything saves as you type.</> : 'All done, thank you. You can update these any time.'
                : <>Fields marked <span className="text-amber-200">“Ask client”</span> show up on their dashboard for them to fill in. {missing > 0 && <span className="text-amber-200">{missing} still empty.</span>}</>}
            </p>
            <div className="space-y-3">
              {form.fields.filter((f) => !isClient || f.ask || f.value).map((f) => (
                <FieldRow key={f.id} f={f} isClient={isClient} onChange={(p) => setField(f.id, p)} onRemove={() => setForm((x) => ({ ...x, fields: x.fields.filter((y) => y.id !== f.id) }))} />
              ))}
              {!form.fields.length && <p className="py-4 text-center text-sm text-zinc-500">No fields yet.</p>}
            </div>
          </Section>
        </div>
      </div>

      <div className="space-y-5">
        <Documents client={client} onChange={onChange} />
        {!isClient && (
          <Section title="At a glance" icon={<AlertCircle size={15} />}>
            <dl className="space-y-2 text-sm">
              <Row k="Onboarded" v={timeAgo(client.createdAt)} />
              <Row k="Can sign in" v={client.hasLogin ? 'Yes' : 'Not yet'} />
              <Row k="Details filled" v={`${asked.length - missing}/${asked.length}`} />
              <Row k="Documents" v={String(client.docs.length)} />
            </dl>
          </Section>
        )}
      </div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="text-zinc-500">{k}</dt><dd className="text-zinc-200">{v}</dd></div>;

function FieldRow({ f, isClient, onChange, onRemove }: { f: ClientField; isClient: boolean; onChange: (p: Partial<ClientField>) => void; onRemove: () => void }) {
  const empty = f.ask && !f.value.trim();
  return (
    <div className={`group rounded-xl border p-3 transition ${empty ? 'border-amber-400/20 bg-amber-500/[0.03]' : 'border-white/[0.06] bg-black/20'}`}>
      <div className="flex items-center gap-2">
        {isClient ? (
          <p className="flex-1 text-sm font-medium text-zinc-100">{f.label}</p>
        ) : (
          <input className="min-w-0 flex-1 bg-transparent px-1 text-sm font-medium text-zinc-100 outline-none placeholder:text-zinc-600" placeholder="Field name, e.g. Notice period" value={f.label} onChange={(e) => onChange({ label: e.target.value })} />
        )}
        {!isClient && (
          <label className="flex shrink-0 items-center gap-2 text-[11px] text-zinc-500" title="Show this on the client’s dashboard for them to fill in">
            Ask client <Toggle checked={f.ask} onChange={(ask) => onChange({ ask })} label="Ask client" />
          </label>
        )}
        <CopyButton value={f.value} />
        {!isClient && <button className="rounded-md p-1 text-zinc-600 transition hover:text-rose-300" onClick={onRemove} aria-label="Remove field"><Trash2 size={13} /></button>}
      </div>
      {isClient ? (
        f.hint && <p className="mt-0.5 px-0 text-xs text-zinc-500">{f.hint}</p>
      ) : (
        <input className="mt-0.5 w-full bg-transparent px-1 text-xs text-zinc-500 outline-none placeholder:text-zinc-700" placeholder="Hint for the client (optional)" value={f.hint} onChange={(e) => onChange({ hint: e.target.value })} />
      )}
      <textarea
        className="input mt-2 min-h-16 resize-y text-sm leading-relaxed"
        placeholder={empty ? (isClient ? 'Your answer' : 'Waiting for the client…') : ''}
        value={f.value}
        onChange={(e) => onChange({ value: e.target.value })}
      />
      {f.updatedBy && f.value && <p className="mt-1 text-[11px] text-zinc-600">Updated by {f.updatedBy} · {timeAgo(f.updatedAt)}</p>}
    </div>
  );
}

const ext = (name: string) => (name.split('.').pop() ?? '').toUpperCase().slice(0, 4);

function Documents({ client, onChange }: { client: Client; onChange: (c: Client) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const staff = user.role !== 'client';

  const upload = async (files: FileList | File[]) => {
    setBusy(true);
    try {
      for (const file of [...files]) await api.uploadClientDoc(client.id, file, file.name.replace(/\.[^.]+$/, ''));
      onChange(await api.client(client.id));
      toast(files.length > 1 ? `${files.length} files uploaded` : 'File uploaded');
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setBusy(false); }
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files); };
  const remove = async (id: string, label: string) => {
    if (!(await confirm({ title: `Delete “${label}”?`, message: 'The file is removed for good.', danger: true }))) return;
    await api.deleteClientDoc(id);
    onChange(await api.client(client.id));
  };

  return (
    <Section title="Documents" icon={<Paperclip size={15} />} actions={<button className="btn-outline py-1.5 text-xs" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Spinner size={13} /> : <Upload size={13} />} Upload</button>}>
      <input ref={input} type="file" multiple accept=".pdf,.doc,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" hidden onChange={(e) => { if (e.target.files?.length) void upload(e.target.files); e.target.value = ''; }} />
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`space-y-2 rounded-xl transition ${over ? 'ring-2 ring-violet-400/40' : ''}`}
      >
        {client.docs.map((d) => (
          <div key={d.id} className="rounded-xl border border-white/[0.06] bg-black/20 p-3">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-8 shrink-0 place-items-center rounded-md bg-rose-500/15 text-[9px] font-bold text-rose-200">{ext(d.fileName)}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-100" title={d.fileName}>{d.label}</p>
                <p className="truncate text-xs text-zinc-500">{d.uploadedBy} · {timeAgo(d.uploadedAt)}</p>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-1">
              <a className="btn-ghost px-2 py-1 text-xs" href={`/api/client-docs/${d.id}/file`} target="_blank" rel="noreferrer"><Eye size={13} /> View</a>
              <a className="btn-ghost px-2 py-1 text-xs" href={`/api/client-docs/${d.id}/file?download=1`}><Download size={13} /> Download</a>
              {(staff || d.uploadedBy === user.name) && <button className="btn-ghost ml-auto px-2 py-1 text-xs hover:text-rose-300" onClick={() => remove(d.id, d.label)} aria-label={`Delete ${d.label}`}><Trash2 size={13} /></button>}
            </div>
          </div>
        ))}
        {!client.docs.length && (
          <button className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-white/[0.12] px-4 py-8 text-center transition hover:border-white/25" onClick={() => input.current?.click()}>
            <FileText size={18} className="text-zinc-400" />
            <span className="text-sm font-medium text-zinc-200">Upload CVs, certificates, portfolios</span>
            <span className="text-xs text-zinc-500">PDF, Word, text or images. Drop them here or click.</span>
          </button>
        )}
      </div>
    </Section>
  );
}
