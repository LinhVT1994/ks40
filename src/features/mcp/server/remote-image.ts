import 'server-only';

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/* Fetches an image from a public web address for upload_image, without letting a caller reach the server's own network. */

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 15_000;

/** Loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]);
  return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith('ff');
}

async function assertPublic(url: URL) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Chỉ nhận link http(s).');
  if (url.username || url.password) throw new Error('Link không được chứa tên đăng nhập.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map(a => a.address);
  if (addrs.length === 0) throw new Error(`Không tìm thấy máy chủ "${host}".`);
  if (addrs.some(isPrivateAddress)) throw new Error('Link trỏ tới địa chỉ nội bộ, không tải được.');
}

/** The image bytes at a public URL, following a few redirects, at most maxBytes. Throws with a message for the user. */
export async function fetchRemoteImage(raw: string, maxBytes: number): Promise<Buffer> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Link ảnh không hợp lệ.'); }

  for (let hop = 0; ; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: 'image/*', 'user-agent': 'LenoteImageFetcher/1.0' },
    }).catch(() => { throw new Error('Không tải được ảnh từ link này.'); });

    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      if (hop >= MAX_REDIRECTS) throw new Error('Link chuyển hướng quá nhiều lần.');
      url = new URL(res.headers.get('location')!, url);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`Máy chủ ảnh trả lỗi ${res.status}.`);
    if (Number(res.headers.get('content-length') ?? 0) > maxBytes) throw new Error(`Ảnh lớn hơn ${maxBytes / 1024 / 1024}MB.`);

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new Error(`Ảnh lớn hơn ${maxBytes / 1024 / 1024}MB.`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
}
