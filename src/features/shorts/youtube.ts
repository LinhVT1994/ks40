/*
 * YouTube links for Shorts. Lenote does not use any YouTube API: the author posts the Short on their channel and
 * pastes its link; we keep the video id and play it in a plain embed.
 */

const ID = /^[\w-]{11}$/;

/** The video id in a YouTube link (Shorts, watch, youtu.be, embed, live) or a bare id; null when there is none. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (ID.test(s)) return s;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, kind, rest] = url.pathname.split('/');
    if (kind === 'watch') id = url.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(kind)) id = rest ?? null;
  }
  return id && ID.test(id) ? id : null;
}

/** The video's still image (served by YouTube for every public video, no key needed). */
export function youTubeThumbnail(id: string, size: 'hq' | 'max' = 'hq') {
  return `https://i.ytimg.com/vi/${id}/${size === 'max' ? 'maxresdefault' : 'hqdefault'}.jpg`;
}

/** The embed that plays a short on its own: autoplay, loop, no related videos from other channels. */
export function youTubeEmbed(id: string, { muted }: { muted: boolean }) {
  const q = new URLSearchParams({
    autoplay: '1', mute: muted ? '1' : '0', loop: '1', playlist: id, playsinline: '1',
    controls: '0', rel: '0', modestbranding: '1', iv_load_policy: '3',
  });
  return `https://www.youtube-nocookie.com/embed/${id}?${q}`;
}

/** The Short's own page on YouTube. */
export function youTubeShortUrl(id: string) {
  return `https://www.youtube.com/shorts/${id}`;
}
