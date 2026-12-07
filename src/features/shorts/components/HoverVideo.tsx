'use client';

/**
 * A silent loop of an uploaded short over a still image while the pointer rests on it (desktop): mounted only while
 * `active`, so nothing downloads until then.
 */
export default function HoverVideo({ src, active, className = '' }: { src: string; active: boolean; className?: string }) {
  if (!active) return null;
  return (
    <video src={src} autoPlay muted loop playsInline preload="auto" aria-hidden
      className={`pointer-events-none absolute inset-0 h-full w-full object-cover animate-in fade-in duration-300 ${className}`} />
  );
}

/** Whether this device has a real hover (a mouse), so previews don't start on a tap. */
export const canHover = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
