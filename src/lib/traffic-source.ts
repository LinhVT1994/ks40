/**
 * Where a visit came from, as one canonical host (e.g. "facebook.com"), for PageView.referrer.
 *
 * Apps often hide the referrer (TikTok and Zalo in-app browsers send none; Facebook sends l./m./lm.facebook.com),
 * so the entry page is classified from, in order: a utm_source/ref tag on the link, an ad click id the platform
 * appends (fbclid, ttclid, gclid), the in-app browser's user agent, then the referring host.
 */

/** Canonical host → name shown in analytics. */
export const SOURCE_LABELS: Record<string, string> = {
  'facebook.com': 'Facebook',
  'instagram.com': 'Instagram',
  'threads.net': 'Threads',
  'tiktok.com': 'TikTok',
  'zalo.me': 'Zalo',
  'youtube.com': 'YouTube',
  'x.com': 'X (Twitter)',
  'linkedin.com': 'LinkedIn',
  'reddit.com': 'Reddit',
  'github.com': 'GitHub',
  'google.com': 'Google',
  'bing.com': 'Bing',
  'duckduckgo.com': 'DuckDuckGo',
  'line.me': 'LINE',
  'telegram.org': 'Telegram',
  'discord.com': 'Discord',
  'chatgpt.com': 'ChatGPT',
  'email': 'Email',
};

/** Free-form utm_source/ref values people actually type. */
const TAG_ALIASES: Record<string, string> = {
  fb: 'facebook.com', facebook: 'facebook.com', messenger: 'facebook.com',
  ig: 'instagram.com', instagram: 'instagram.com', threads: 'threads.net',
  tiktok: 'tiktok.com', tt: 'tiktok.com',
  zalo: 'zalo.me',
  youtube: 'youtube.com', yt: 'youtube.com',
  x: 'x.com', twitter: 'x.com',
  linkedin: 'linkedin.com', reddit: 'reddit.com', github: 'github.com',
  google: 'google.com', bing: 'bing.com',
  line: 'line.me', telegram: 'telegram.org', discord: 'discord.com', chatgpt: 'chatgpt.com',
  email: 'email', mail: 'email', newsletter: 'email',
};

/** Referring hosts that belong to one source. */
const HOST_RULES: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'facebook.com'],
  [/(^|\.)instagram\.com$/, 'instagram.com'],
  [/(^|\.)threads\.(net|com)$/, 'threads.net'],
  [/(^|\.)tiktok\.com$/, 'tiktok.com'],
  [/(^|\.)zalo\.(me|vn)$/, 'zalo.me'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube.com'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'x.com'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin.com'],
  [/(^|\.)reddit\.com$/, 'reddit.com'],
  [/(^|\.)google\.[a-z.]+$/, 'google.com'],
  [/(^|\.)bing\.com$/, 'bing.com'],
  [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, 'chatgpt.com'],
];

/** In-app browsers, recognisable from the user agent. */
const IN_APP: [RegExp, string][] = [
  [/Instagram/i, 'instagram.com'],
  [/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i, 'facebook.com'],
  [/musical_ly|BytedanceWebview|TikTok|trill_/i, 'tiktok.com'],
  [/Zalo/i, 'zalo.me'],
  [/\bLine\//i, 'line.me'],
];

export function canonicalHost(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, '');
  for (const [re, canon] of HOST_RULES) if (re.test(h)) return canon;
  return h;
}

function fromTag(tag: string): string | null {
  const t = tag.trim().toLowerCase();
  if (!t) return null;
  if (TAG_ALIASES[t]) return TAG_ALIASES[t];
  if (t.includes('.')) return canonicalHost(t).slice(0, 60);
  const clean = t.replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  return clean || null;
}

export type EntrySignals = {
  /** utm_source or ref from the entry URL. */
  tag?: string | null;
  /** Which ad click ids the entry URL carried. */
  clickIds?: { fbclid?: boolean; ttclid?: boolean; gclid?: boolean };
  userAgent: string;
  /** Referring host, already stripped of our own domain. */
  referrerHost: string | null;
};

/** Source of an entry page view; null for a direct visit. */
export function sourceOf({ tag, clickIds, userAgent, referrerHost }: EntrySignals): string | null {
  const tagged = tag ? fromTag(tag) : null;
  if (tagged) return tagged;
  if (clickIds?.fbclid) return 'facebook.com';
  if (clickIds?.ttclid) return 'tiktok.com';
  if (clickIds?.gclid) return 'google.com';
  for (const [re, canon] of IN_APP) if (re.test(userAgent)) return canon;
  return referrerHost ? canonicalHost(referrerHost) : null;
}

export const sourceLabel = (host: string) => SOURCE_LABELS[host] ?? host;

/** Query params that say where a visit came from; dropped before a link is shared on, so the new visit is not credited to the old source. */
const SOURCE_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'fbclid', 'ttclid', 'gclid'];

/**
 * `url` ready to share: earlier source params removed, and `utm_source=<source>` added when the destination is known
 * (a "Share to Facebook" button). Without a source (copy link, the phone's share sheet) the link stays untagged so the
 * visit is still classified from the app's browser or the referrer.
 */
export function shareUrl(url: string, source?: string): string {
  try {
    const u = new URL(url);
    for (const p of SOURCE_PARAMS) u.searchParams.delete(p);
    if (source) u.searchParams.set('utm_source', source);
    u.hash = '';
    return u.toString();
  } catch {
    return url;
  }
}
