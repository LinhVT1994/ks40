import type { LinkCard } from '@/lib/lenote-markdown';

/** A link card in an email: `site` is the small line under it ("Cửa hàng · Minh Anh", "youtube.com"). */
export type EmailCard = LinkCard & { site: string };

/** A line holding one address and nothing else: a web address, or a page of Lenote ("/shop/x"). */
const ALONE = /^ {0,3}<?(https?:\/\/[^\s<>]+|\/(?!\/)[^\s<>]*)>?\s*$/i;

/** Each line of the Markdown, with the address standing alone on it, if any; code blocks are left out. */
function* eachLine(content: string): Generator<{ line: string; url?: string }> {
  let fence = '';
  for (const line of content.split(/\r?\n/)) {
    const mark = /^\s*(```|~~~)/.exec(line)?.[1];
    if (mark) fence = !fence ? mark : fence === mark ? '' : fence;
    yield { line, url: fence || mark ? undefined : ALONE.exec(line)?.[1] };
  }
}

/** The addresses to make a card of, once each. */
export const cardLinks = (content: string) => [...new Set([...eachLine(content)].flatMap(l => l.url ?? []))];

/** The Markdown with a placeholder where each card goes, in a paragraph of its own; an address without a card stays a link. */
export function placeCards(content: string, cards: Record<string, EmailCard>): { content: string; placed: EmailCard[] } {
  const placed: EmailCard[] = [];
  const lines = [...eachLine(content.replace(/\uE000/g, ''))].map(({ line, url }) => {
    if (!url) return line;
    // A page of Lenote is not a web address yet: written out as a link, or it would arrive as plain words.
    if (!Object.hasOwn(cards, url)) return url.startsWith('/') ? `[${url}](${url})` : line;
    return `\n\uE000${placed.push(cards[url]) - 1}\uE000\n`;
  });
  return { content: lines.join('\n'), placed };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Shortened at the end of a word. */
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,.;:–—-]+$/, '')}…` : s);

/** A small row: the picture on the left; the title, a line about the page and where it is on the right.
 *  The picture keeps the shape of a share image (1200 × 630), so words on it are not cut. Tables and inline styles: mail apps know little else. */
function cardHtml({ url, title, description, image, site }: EmailCard): string {
  const href = escapeHtml(url);
  return `<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:4px 0 16px;border:1px solid #e5e5ea;border-radius:14px;border-collapse:separate;"><tr>
    ${image ? `<td class="card-pic" width="152" style="width:152px;padding:12px 0 12px 12px;vertical-align:middle;"><a href="${href}" style="display:block;"><img class="card-pic" src="${escapeHtml(image)}" width="152" height="80" alt="" style="display:block;width:152px;height:80px;object-fit:cover;border:0;border-radius:9px;background:#f5f5f7;"></a></td>` : ''}
    <td style="padding:12px 16px;vertical-align:middle;">
      <a href="${href}" style="display:block;font-size:15px;line-height:1.35;font-weight:600;letter-spacing:-0.01em;color:#1d1d1f;text-decoration:none;">${escapeHtml(clip(title, 60))}</a>
      ${description ? `<div class="card-text" style="margin-top:3px;font-size:13px;line-height:1.45;color:#6e6e73;">${escapeHtml(clip(description, 76))}</div>` : ''}
      <div style="margin-top:5px;font-size:12px;line-height:1.4;color:#86868b;">${escapeHtml(site)}</div>
    </td>
  </tr></table>`;
}

/** The cards put into the finished HTML. */
export const drawCards = (html: string, placed: EmailCard[]) =>
  html.replace(/<p[^>]*>\uE000(\d+)\uE000<\/p>/g, (_, i: string) => cardHtml(placed[Number(i)]));
