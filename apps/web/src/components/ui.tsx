import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { AlertTriangle, Check, Copy, ExternalLink, HelpCircle, Loader2, X } from 'lucide-react';
import type { SiteStatus, Stage, Track } from '../api';

export const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- Track ---------- */

export const TRACK_META: Record<Track, { label: string; short: string; dot: string; text: string; soft: string }> = {
  ai: { label: 'AI Jobs', short: 'AI', dot: 'bg-violet-400', text: 'text-violet-300', soft: 'bg-violet-500/10 ring-violet-400/20 text-violet-200' },
  frontend: { label: 'Software Jobs', short: 'Software', dot: 'bg-cyan-400', text: 'text-cyan-300', soft: 'bg-cyan-500/10 ring-cyan-400/20 text-cyan-200' },
};

/** The track's URL segment: the software track lives at /software (its id stays "frontend" so saved data keeps working). */
export const trackPath = (t: Track) => (t === 'frontend' ? 'software' : t);

export function useTrack(): Track {
  const { track } = useParams();
  return track === 'software' || track === 'frontend' ? 'frontend' : 'ai';
}

/* ---------- Toasts ---------- */

type Toast = { id: string; text: string; tone: 'ok' | 'err' };
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = uid();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[70] flex flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`animate-rise pointer-events-auto flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm shadow-2xl backdrop-blur-xl ${t.tone === 'ok' ? 'border-white/10 bg-zinc-900/90 text-zinc-100' : 'border-rose-400/30 bg-rose-950/90 text-rose-100'}`}>
            {t.tone === 'ok' ? <Check size={15} className="text-emerald-400" /> : <X size={15} className="text-rose-300" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Confirm dialog ---------- */

export interface ConfirmOptions { title: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }
type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };
const ConfirmCtx = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);
/** `if (await confirm({ title: 'Delete this?', danger: true })) …` — a styled dialog instead of window.confirm. */
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const ask = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...o, resolve })), []);
  const close = (ok: boolean) => { pending?.resolve(ok); setPending(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {pending && <ConfirmDialog {...pending} onClose={close} />}
    </ConfirmCtx.Provider>
  );
}

function ConfirmDialog({ title, message, confirmLabel, cancelLabel, danger, onClose }: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(false); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <Overlay>
      <div className="animate-fade-in fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={() => onClose(false)}>
        <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="animate-pop w-full max-w-sm rounded-2xl border border-white/10 bg-panel p-6 text-center shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
          <div className={`mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full ring-1 ${danger ? 'bg-rose-500/10 text-rose-300 ring-rose-400/20' : 'bg-violet-500/10 text-violet-300 ring-violet-400/20'}`}>
            {danger ? <AlertTriangle size={22} /> : <HelpCircle size={22} />}
          </div>
          <h2 id="confirm-title" className="text-base font-semibold text-white">{title}</h2>
          {message && <div className="mt-2 text-sm leading-relaxed text-zinc-400">{message}</div>}
          <div className="mt-6 grid grid-cols-2 gap-2">
            <button className="btn-outline" onClick={() => onClose(false)}>{cancelLabel ?? 'Cancel'}</button>
            <button
              ref={okRef}
              className={danger ? "btn bg-rose-500 text-[#fff] hover:bg-rose-400" : "btn-primary"}
              onClick={() => onClose(true)}
            >
              {confirmLabel ?? (danger ? 'Delete' : 'Confirm')}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

/* ---------- Loading ---------- */

/** The app's loader: a soft orbit spinner with an optional line of text. */
export function Spinner({ size = 28 }: { size?: number }) {
  return (
    <span className="relative inline-block" style={{ width: size, height: size }} aria-hidden>
      <span className="absolute inset-0 rounded-full border-2 border-white/[0.07]" />
      <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-violet-400 border-r-cyan-400/70" style={{ animationDuration: '0.8s' }} />
    </span>
  );
}

export function Loader({ label = 'Loading', className = '' }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={`animate-fade-in flex min-h-[40vh] flex-col items-center justify-center gap-4 ${className}`}>
      <Spinner size={34} />
      <p className="text-sm text-zinc-500">{label}<span className="loading-dots" /></p>
    </div>
  );
}

/** Placeholder blocks shaped like the content that is on its way. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-lg ${className}`} />;
}

export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="animate-fade-in space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}
      </div>
    </div>
  );
}

/* ---------- Small pieces ---------- */

export function CopyButton({ value, label, className = '' }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title="Copy"
      disabled={!value}
      onClick={async (e) => {
        e.stopPropagation();
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
      className={`btn-ghost px-2 py-1.5 text-xs ${copied ? 'text-emerald-400 hover:text-emerald-400' : ''} ${className}`}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {label && <span>{copied ? 'Copied' : label}</span>}
    </button>
  );
}

export function OpenLink({ href }: { href: string }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noreferrer" title="Open" className="btn-ghost px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
      <ExternalLink size={14} />
    </a>
  );
}

/** Calls `save(value)` 600ms after the last change; returns a status for a "Saved" badge. */
export function useAutosave<T>(value: T | null, save: (v: T) => Promise<unknown>) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const first = useRef(true);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (value === null) return;
    if (first.current) { first.current = false; return; }
    setStatus('saving');
    let cancelled = false;
    const attempt = async (left: number): Promise<void> => {
      try {
        await saveRef.current(value);
        if (!cancelled) setStatus('saved');
      } catch {
        if (cancelled) return;
        if (left > 0) { await new Promise((r) => setTimeout(r, 1500)); if (!cancelled) return attempt(left - 1); }
        else setStatus('error');
      }
    };
    const t = setTimeout(() => attempt(3), 600);
    return () => { cancelled = true; clearTimeout(t); };
  }, [value]);
  return status;
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function SaveBadge({ status }: { status: SaveStatus }) {
  if (status === 'idle') return null;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${status === 'error' ? 'text-rose-300' : 'text-zinc-500'}`}>
      {status === 'saving' ? <Loader2 size={12} className="animate-spin" /> : <span className={`h-1.5 w-1.5 rounded-full ${status === 'error' ? 'bg-rose-400' : 'bg-emerald-400'}`} />}
      {status === 'saving' ? 'Saving…' : status === 'error' ? 'Not saved — check connection' : 'Saved'}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function TrackEyebrow({ track }: { track: Track }) {
  const m = TRACK_META[track];
  return (
    <span className={`chip ${m.soft}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} /> {m.label}
    </span>
  );
}

export function Section({ title, icon, actions, children, className = '' }: { title: string; icon?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
          {icon && <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.05] text-zinc-300">{icon}</span>}
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.02] p-1">
      {items.map((it) => (
        <button
          key={it.id}
          onClick={() => onChange(it.id)}
          className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${value === it.id ? 'bg-white/[0.09] text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06)]' : 'text-zinc-400 hover:text-zinc-200'}`}
        >
          {it.label}
          {it.count !== undefined && <span className={`rounded-md px-1.5 font-mono text-[11px] ${value === it.id ? 'bg-white/10 text-zinc-200' : 'bg-white/[0.04] text-zinc-500'}`}>{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Renders above the page (outside any transformed parent) and freezes page scroll while open. */
export function Overlay({ children }: { children: ReactNode }) {
  useEffect(() => {
    const body = document.body;
    const prev = { overflow: body.style.overflow, pad: body.style.paddingRight };
    const gap = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = 'hidden';
    if (gap > 0) body.style.paddingRight = `${gap}px`;
    return () => { body.style.overflow = prev.overflow; body.style.paddingRight = prev.pad; };
  }, []);
  return createPortal(children, document.body);
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <Overlay>
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/60 p-4 backdrop-blur-sm sm:p-8" onMouseDown={onClose}>
      <div className={`animate-rise flex max-h-[calc(100dvh-4rem)] w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-panel shadow-2xl ${wide ? 'max-w-2xl' : 'max-w-lg'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <h2 className="font-semibold text-white">{title}</h2>
          <button className="btn-ghost px-2" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-white/[0.06] px-5 py-3.5">{footer}</div>}
      </div>
    </div>
    </Overlay>
  );
}

/**
 * A panel that slides in from the right (like the job details drawer). It sits above modals,
 * so it can open from inside one, and Escape closes only the panel.
 */
export function SidePanel({ title, subtitle, onClose, children, footer }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <Overlay>
      <div className="animate-fade-in fixed inset-0 z-[60] flex justify-end overscroll-contain bg-black/50 backdrop-blur-[2px]" onMouseDown={onClose}>
        <aside className="animate-slide-in flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-panel shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] p-6">
            <div className="min-w-0">
              {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">{title}</h2>
            </div>
            <button className="btn-ghost px-2" onClick={onClose} aria-label="Close"><X size={20} /></button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain p-6">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] p-4">{footer}</div>}
        </aside>
      </div>
    </Overlay>
  );
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

/** The round tick box used by the planner's definition of done (and interview prep). */
export function CheckBox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border transition ${checked ? 'border-emerald-400 bg-emerald-500 text-[#fff]' : 'border-white/20 hover:border-white/40'}`}
    >
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative h-5 w-9 shrink-0 rounded-full transition ${checked ? 'bg-violet-500' : 'bg-white/10'}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-6 py-16 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.04] text-zinc-500">{icon}</div>
      <p className="font-medium text-zinc-200">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-zinc-500">{children}</div>}
    </div>
  );
}

export function Favicon({ url, name, size = 40 }: { url: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  let host = '';
  try { host = url ? new URL(url).hostname : ''; } catch { /* invalid */ }
  const letter = name.trim()[0]?.toUpperCase() ?? '?';
  const style = { width: size, height: size };
  if (!host || failed) {
    return (
      <div style={style} className="grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-white/[0.09] to-white/[0.02] text-sm font-semibold text-zinc-200 ring-1 ring-white/10 ring-inset">
        {letter}
      </div>
    );
  }
  return (
    <div style={style} className="grid shrink-0 place-items-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 ring-inset">
      <img src={`https://icons.duckduckgo.com/ip3/${host}.ico`} alt="" className="h-1/2 w-1/2 rounded" onError={() => setFailed(true)} />
    </div>
  );
}

/* ---------- Status vocabularies ---------- */

export const STATUS_META: Record<SiteStatus, { label: string; cls: string }> = {
  not_started: { label: 'Not started', cls: 'bg-white/[0.04] text-zinc-400 ring-white/10' },
  applied: { label: 'Applied', cls: 'bg-sky-500/10 text-sky-300 ring-sky-400/20' },
  in_review: { label: 'In review', cls: 'bg-amber-500/10 text-amber-300 ring-amber-400/20' },
  onboarding: { label: 'Onboarding', cls: 'bg-violet-500/10 text-violet-300 ring-violet-400/20' },
  active: { label: 'Active', cls: 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20' },
  rejected: { label: 'Rejected', cls: 'bg-rose-500/10 text-rose-300 ring-rose-400/20' },
};

export function StatusPill({ status }: { status: SiteStatus }) {
  const m = STATUS_META[status];
  return <span className={`chip ${m.cls}`}>{m.label}</span>;
}

export const STAGE_META: Record<Stage, { label: string; cls: string; dot: string }> = {
  applied: { label: 'Applied', cls: 'bg-sky-500/10 text-sky-300 ring-sky-400/20', dot: 'bg-sky-400' },
  assessment: { label: 'Assessment', cls: 'bg-amber-500/10 text-amber-300 ring-amber-400/20', dot: 'bg-amber-400' },
  interview: { label: 'Interview', cls: 'bg-violet-500/10 text-violet-300 ring-violet-400/20', dot: 'bg-violet-400' },
  offer: { label: 'Offer', cls: 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/20', dot: 'bg-emerald-400' },
  rejected: { label: 'Rejected', cls: 'bg-rose-500/10 text-rose-300 ring-rose-400/20', dot: 'bg-rose-400' },
  withdrawn: { label: 'Withdrawn', cls: 'bg-white/[0.04] text-zinc-400 ring-white/10', dot: 'bg-zinc-500' },
};

/* ---------- Formatting ---------- */

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d}d ago`;
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
export const today = () => new Date().toISOString().slice(0, 10);
export const money = (n: number, c: 'USD' | 'NGN') => new Intl.NumberFormat(undefined, { style: 'currency', currency: c, maximumFractionDigits: c === 'NGN' ? 0 : 2 }).format(n);
