'use client';

import { useState } from 'react';
import { Plug } from 'lucide-react';

/**
 * The icon of the site the app returns to (its redirect host, which Lenote has checked), not a logo the app
 * claims for itself. Tries the large touch icon, then the favicon, then a neutral plug.
 */
export default function AppIcon({ host }: { host: string | null }) {
  const sources = host ? [`https://${host}/apple-touch-icon.png`, `https://${host}/favicon.ico`] : [];
  const [at, setAt] = useState(0);
  const src = sources[at];

  return (
    <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/[0.06] dark:bg-white/5 dark:ring-white/10">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- an outside site's icon, not worth the image optimizer
        <img src={src} alt="" referrerPolicy="no-referrer" className={at === 0 ? 'h-full w-full object-cover' : 'h-8 w-8'} onError={() => setAt(i => i + 1)} />
      ) : (
        <Plug className="h-6 w-6 text-zinc-500 dark:text-slate-400" strokeWidth={1.8} />
      )}
    </span>
  );
}
