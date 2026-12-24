import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import type { LinkCard } from '@/lib/lenote-markdown';

/*
 * Reads a web page's title, description and image (Open Graph) for a link card. The address comes from a user, so
 * the server must never be talked into calling its own network: only public addresses, checked on the very lookup
 * the connection uses (a second lookup could answer differently), and again on every redirect.
 */

const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 4;

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, bits, 'ipv4');
// Teredo, documentation and 6to4: inside 2000::/3 but not plain public hosts.
for (const [net, bits] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]] as const) blocked.addSubnet(net, bits, 'ipv6');
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  // Loopback, private, link-local and IPv4-mapped addresses are all outside 2000::/3.
  if (family === 6) return global6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
  return false;
}

/** The URL when it may be fetched: http(s), the default port, no credentials, not a private IP. */
export function previewableUrl(raw: string, base?: string): URL | null {
  let url: URL;
  try { url = new URL(raw, base); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicAddress(host) : !host.includes('.')) return null;
  return url;
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    if (!addresses.length || !addresses.every(a => isPublicAddress(a.address))) {
      return callback(Object.assign(new Error('Address is not public'), { code: 'EBLOCKED' }), '', 0);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

type Page = { redirect: string } | { body: Buffer; contentType: string };

function get(url: URL, signal: AbortSignal): Promise<Page> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).get(url, {
      agent: false,
      lookup: publicLookup,
      signal,
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)',
        accept: 'text/html,application/xhtml+xml',
        'accept-language': 'vi,en;q=0.8',
        'accept-encoding': 'identity',
      },
    }, res => {
      const status = res.statusCode ?? 0;
      const contentType = String(res.headers['content-type'] ?? '');
      const encoding = res.headers['content-encoding'] ?? 'identity';
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        return resolve({ redirect: res.headers.location });
      }
      if (status !== 200 || !/html/i.test(contentType) || encoding !== 'identity') {
        res.destroy();
        return reject(new Error(`Not a readable page (${status})`));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      const done = () => resolve({ body: Buffer.concat(chunks), contentType });
      res.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        // The head is long past: what we have is enough.
        if (size >= MAX_BYTES) { done(); res.destroy(); }
      });
      res.on('end', done);
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', middot: '·', laquo: '«', raquo: '»' };
const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
const tidy = (s: string | undefined, max: number) => {
  const text = decodeEntities(s ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

function decodeBody(body: Buffer, contentType: string) {
  const charset = contentType.match(/charset=["']?([\w-]+)/i)?.[1]
    ?? body.subarray(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8';
  try { return new TextDecoder(charset).decode(body); } catch { return new TextDecoder().decode(body); }
}

/** A page's card, from its Open Graph tags, then Twitter's, then plain <title> and description. */
export function parseLinkCard(html: string, pageUrl: string): LinkCard {
  const meta = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const a of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    const key = (attrs.property ?? attrs.name ?? '').toLowerCase();
    if (key && attrs.content?.trim() && !meta.has(key)) meta.set(key, attrs.content);
  }
  const pick = (...keys: string[]) => keys.map(k => meta.get(k)).find(Boolean);
  const title = tidy(pick('og:title', 'twitter:title') ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1], 160);
  const description = tidy(pick('og:description', 'twitter:description', 'description'), 240);
  const rawImage = tidy(pick('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'), 2000);
  // Readers' browsers load the image, and the site only allows https ones.
  const image = rawImage ? previewableUrl(rawImage, pageUrl) : null;
  return {
    url: pageUrl,
    title: title || new URL(pageUrl).hostname.replace(/^www\./, ''),
    ...(description && { description }),
    ...(image?.protocol === 'https:' && { image: image.href }),
  };
}

/** The card of the page at `url` (from previewableUrl). Throws when the page cannot be read. */
export async function fetchLinkCard(url: URL): Promise<LinkCard> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let at = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const page = await get(at, signal);
    if ('body' in page) {
      // Keep the address the writer pasted; relative images resolve against where it led.
      return { ...parseLinkCard(decodeBody(page.body, page.contentType), at.href), url: url.href };
    }
    const next = previewableUrl(page.redirect, at.href);
    if (!next) throw new Error('Redirect not allowed');
    at = next;
  }
  throw new Error('Too many redirects');
}
