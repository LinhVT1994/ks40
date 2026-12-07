'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { ShortMedia } from '../media';
import { youTubeEmbed } from '../youtube';

/*
 * The player for one short, whatever its source: our <video> for an uploaded file, YouTube's embed otherwise. It fills its (positioned) parent. Used by the /shorts feed and the article page.
 */

export default function ShortPlayer({ short: s, muted }: { short: ShortMedia & { id: string; title: string }; muted: boolean }) {
  if (s.videoUrl) return <FileVideo src={s.videoUrl} poster={s.posterUrl} muted={muted} title={s.title} />;
  if (s.youtubeId) {
    return (
      <iframe key={`${s.id}-${muted}`} src={youTubeEmbed(s.youtubeId, { muted })} title={s.title}
        allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen
        className="absolute inset-0 h-full w-full scale-[1.02] border-0" />
    );
  }
  return null;
}

/** An uploaded video: plays on a loop, follows the feed's sound switch; the line at the bottom shows and moves the time. */
function FileVideo({ src, poster, muted, title }: { src: string; poster: string | null; muted: boolean; title: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = muted;
    v.play().catch(() => { /* the browser wants a tap first */ });
  }, [muted]);
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = ref.current;
    if (!v?.duration) return;
    const box = e.currentTarget.getBoundingClientRect();
    v.currentTime = ((e.clientX - box.left) / box.width) * v.duration;
  };
  return (
    <>
      <video ref={ref} src={src} poster={poster ?? undefined} autoPlay muted loop playsInline preload="auto" aria-label={title}
        onTimeUpdate={e => { const v = e.currentTarget; setProgress(v.duration ? v.currentTime / v.duration : 0); }}
        className="absolute inset-0 h-full w-full object-contain" />
      <div onClick={seek} role="presentation" className="group/seek absolute inset-x-0 bottom-0 z-30 flex h-3 cursor-pointer items-end">
        <div className="h-[3px] w-full bg-white/20 transition-[height] group-hover/seek:h-[5px]">
          <div className="h-full bg-white" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    </>
  );
}

