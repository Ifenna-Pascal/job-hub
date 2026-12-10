import { useEffect, useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ExternalLink, ImagePlus, Loader2, X } from 'lucide-react';
import { api, type TaskImage } from '../api';
import { useToast } from './ui';

export const imageUrl = (id: string) => `/api/images/${id}`;

/**
 * Screenshots on a task. With `editable`, add them by button, drag-and-drop or pasting (⌘V / Ctrl+V);
 * click any picture to see it full size.
 */
export function TaskImages({ images, onChange, editable, label = 'Screenshots', compact }: { images: TaskImage[]; onChange?: (next: TaskImage[]) => void; editable?: boolean; label?: string; compact?: boolean }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const latest = useRef(images);
  latest.current = images;

  const add = async (files: File[]) => {
    const pics = files.filter((f) => f.type.startsWith('image/'));
    if (!pics.length) return;
    setBusy((n) => n + pics.length);
    for (const f of pics) {
      try {
        const img = await api.uploadImage(f);
        latest.current = [...latest.current, img];
        onChange?.(latest.current);
      } catch (e) { toast((e as Error).message, 'err'); }
      finally { setBusy((n) => n - 1); }
    }
  };

  // Paste a screenshot straight from the clipboard while this is on screen.
  useEffect(() => {
    if (!editable) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      void add(files.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `screenshot-${Date.now()}${i ? `-${i}` : ''}.png`, { type: f.type }))));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [editable]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!editable && !images.length) return null;
  if (compact) {
    return (
      <div className="flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
        {images.map((img, i) => (
          <button key={img.id} type="button" onClick={() => setView(i)} title={img.name} className="h-12 w-16 overflow-hidden rounded-lg border border-white/[0.08] bg-black/30 transition hover:border-violet-400/50">
            <img src={imageUrl(img.id)} alt={img.name} loading="lazy" className="h-full w-full object-cover" />
          </button>
        ))}
        {view !== null && images[view] && <Lightbox images={images} index={view} onIndex={setView} onClose={() => setView(null)} />}
      </div>
    );
  }
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); };

  return (
    <div>
      <p className="label">{label}{editable && <span className="ml-1.5 tracking-normal normal-case text-zinc-600">(optional · paste with ⌘V / Ctrl+V)</span>}</p>
      <div
        className={`grid grid-cols-3 gap-2 rounded-xl transition sm:grid-cols-4 ${over ? 'ring-2 ring-violet-400/50' : ''}`}
        onDragOver={editable ? (e) => { e.preventDefault(); setOver(true); } : undefined}
        onDragLeave={editable ? () => setOver(false) : undefined}
        onDrop={editable ? drop : undefined}
      >
        {images.map((img, i) => (
          <div key={img.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-white/[0.08] bg-black/30">
            <button type="button" className="h-full w-full" onClick={() => setView(i)} title={img.name}>
              <img src={imageUrl(img.id)} alt={img.name} loading="lazy" className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]" />
            </button>
            {editable && (
              <button
                type="button"
                aria-label="Remove picture"
                className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-[#fff] opacity-0 transition group-hover:opacity-100 focus:opacity-100"
                onClick={() => onChange?.(images.filter((x) => x.id !== img.id))}
              >
                <X size={13} />
              </button>
            )}
          </div>
        ))}
        {Array.from({ length: busy }, (_, i) => (
          <div key={`up-${i}`} className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-white/[0.12] text-zinc-500"><Loader2 size={18} className="animate-spin" /></div>
        ))}
        {editable && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-white/[0.12] text-xs text-zinc-500 transition hover:border-violet-400/40 hover:text-violet-300"
          >
            <span className="flex flex-col items-center gap-1.5"><ImagePlus size={18} /> Add picture</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {view !== null && images[view] && <Lightbox images={images} index={view} onIndex={setView} onClose={() => setView(null)} />}
    </div>
  );
}

/** A picture shown full size over the page, with arrows when there are several. */
export function Lightbox({ images, index, onIndex, onClose }: { images: TaskImage[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const img = images[index];
  const many = images.length > 1;
  const go = (d: number) => onIndex((index + d + images.length) % images.length);
  useEffect(() => {
    // Capture phase, so Escape closes the picture and not the task behind it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); }
      else if (many && e.key === 'ArrowRight') go(1);
      else if (many && e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return createPortal(
    <div className="animate-fade-in fixed inset-0 z-[70] flex flex-col bg-[#09090bf2] backdrop-blur-sm" onMouseDown={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="flex items-center gap-3 px-4 py-3 text-sm text-[#e4e4e7]" onMouseDown={(e) => e.stopPropagation()}>
        <span className="min-w-0 flex-1 truncate">{img.name}{many && <span className="ml-2 text-[#71717a]">{index + 1} / {images.length}</span>}</span>
        <a href={imageUrl(img.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[#a1a1aa] hover:bg-[#ffffff14] hover:text-[#fff]"><ExternalLink size={13} /> Original</a>
        <button className="grid h-8 w-8 place-items-center rounded-lg text-[#a1a1aa] hover:bg-[#ffffff14] hover:text-[#fff]" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-16">
        <img src={imageUrl(img.id)} alt={img.name} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" onMouseDown={(e) => e.stopPropagation()} />
        {many && (
          <>
            <button className="absolute left-3 grid h-10 w-10 place-items-center rounded-full bg-[#ffffff14] text-[#fff] hover:bg-[#ffffff26]" onMouseDown={(e) => { e.stopPropagation(); go(-1); }} aria-label="Previous"><ChevronLeft size={20} /></button>
            <button className="absolute right-3 grid h-10 w-10 place-items-center rounded-full bg-[#ffffff14] text-[#fff] hover:bg-[#ffffff26]" onMouseDown={(e) => { e.stopPropagation(); go(1); }} aria-label="Next"><ChevronRight size={20} /></button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
