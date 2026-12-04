'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ImagePlus, Loader2, Settings } from 'lucide-react';
import { resolveCover } from '@/lib/profile-covers';
import CoverPicker from './CoverPicker';

type Props = {
  cover: string | null;
  editable?: boolean;
};

/** Background layer for a cover value; fills its positioned parent. */
export function CoverBackground({ cover }: { cover: string | null }) {
  const resolved = resolveCover(cover);
  return (
    <div
      className="absolute inset-0 bg-cover bg-center transition-[background] duration-500"
      style={resolved.kind === 'image'
        ? { backgroundImage: `url("${encodeURI(resolved.url)}")` }
        : { background: resolved.background }}
    />
  );
}

/** Profile "wall": a full-width background behind the header, with the profile content starting just below it. */
export default function ProfileCover({ cover: initialCover, editable = false }: Props) {
  const [cover, setCover] = useState(initialCover);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      {/* The cover: a rounded banner under the top bar, aligned with the profile content */}
      <div className="absolute top-[84px] left-0 right-0 h-[150px] sm:h-[240px] lg:h-[280px] -z-10" aria-hidden="true">
        <div className="mx-auto h-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="relative h-full overflow-hidden rounded-[1.75rem] ring-1 ring-inset ring-black/[0.05] dark:ring-white/[0.08]">
            <CoverBackground cover={cover} />
          </div>
        </div>
      </div>

      {editable && (
        /* Phones: the settings button sits on the cover's bottom edge, half on it and half below. */
        <div className="absolute top-[84px] left-0 right-0 h-[150px] sm:h-[240px] z-20 pointer-events-none lg:hidden">
          <div className="relative mx-auto h-full max-w-[1200px] px-4 sm:px-6">
            <Link href="/settings" aria-label="Cài đặt" title="Cài đặt"
              className="ui-pill-glass pointer-events-auto absolute bottom-0 right-7 sm:right-9 flex h-9 w-9 translate-y-[38px] items-center justify-center rounded-full text-muted transition-colors hover:text-ink">
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {editable && (
        <div className="absolute top-[96px] left-0 right-0 z-20 pointer-events-none">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pr-7 sm:pr-9 lg:pr-11 flex justify-end">
            <div ref={panelRef} className="relative pointer-events-auto">
              <button
                type="button"
                onClick={() => setOpen(o => !o)}
                disabled={busy}
                aria-expanded={open}
                className="ui-glass inline-flex items-center gap-2 h-9 px-4 rounded-full text-[13px] font-medium text-ink transition-colors disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                Ảnh bìa
              </button>

              {open && (
                <div className="absolute right-0 mt-2 w-[min(320px,calc(100vw-48px))] p-4 rounded-2xl bg-surface border border-line shadow-xl">
                  <CoverPicker cover={cover} onChange={setCover} onUploaded={() => setOpen(false)} onBusyChange={setBusy} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
