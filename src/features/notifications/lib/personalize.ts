import type { BroadcastEmail } from '@/lib/email';

/** Who an email is written to: what the variables stand for. */
export type Person = { name?: string | null; username?: string | null; email?: string | null };

/** The variables a broadcast may use, in its subject, text and button. */
export const EMAIL_VARIABLES = [
  { key: 'Name', label: 'Tên', about: 'Tên hiển thị của người nhận' },
  { key: 'Username', label: 'Tên người dùng', about: 'Tên trong link trang cá nhân; chưa đặt thì dùng tên hiển thị' },
  { key: 'Email', label: 'Email', about: 'Địa chỉ email của người nhận' },
] as const;

/** `{Name}`, in any case and with spaces inside the braces. */
const VARIABLE = /\{\s*(\p{L}[\p{L}\p{N}_]*)\s*\}/gu;

function valueOf(key: string, p: Person): string | undefined {
  const clean = (s?: string | null) => (s ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const name = clean(p.name) || 'bạn';
  switch (key.toLowerCase()) {
    case 'name': return name;
    case 'username': return clean(p.username) || name;
    case 'email': return clean(p.email);
  }
}

/** The text with its variables filled in; one that does not exist stays as typed. */
export const fillText = (text: string, p: Person) => text.replace(VARIABLE, (typed, key: string) => valueOf(key, p) ?? typed);

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const unescapeHtml = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]!));

/** The same in finished HTML: only between the tags, and what a member called themselves is never markup. */
const fillHtml = (html: string, p: Person) => html.split(/(<[^>]*>)/).map((part, i) =>
  (i % 2 ? part : part.replace(VARIABLE, (typed, key: string) => { const v = valueOf(key, p); return v === undefined ? typed : escapeHtml(v); }))).join('');

/** Variables that look meant but do not exist ("{Nmae}"), to point out before sending. Code is left alone. */
export function unknownVariables(...texts: (string | undefined)[]): string[] {
  const prose = texts.join('\n').replace(/(```|~~~)[\s\S]*?(\1|$)/g, '').replace(/`[^`\n]*`/g, '');
  return [...new Set([...prose.matchAll(VARIABLE)].filter(m => valueOf(m[1], {}) === undefined).map(m => m[0]))];
}

/** The email as this person gets it. `track` turns each web link of the text and the button into one that is counted. */
export function personalize(email: BroadcastEmail, person: Person, track?: (url: string) => string): BroadcastEmail {
  const link = (url: string) => (track && /^https?:\/\//i.test(url) ? track(url) : url);
  return {
    ...email,
    subject: fillText(email.subject, person),
    heading: fillText(email.heading, person),
    preheader: email.preheader && fillText(email.preheader, person),
    bodyHtml: email.bodyHtml && fillHtml(email.bodyHtml, person)
      .replace(/(<a\b[^>]*?\shref=")([^"]*)(")/g, (_, a: string, url: string, z: string) => a + escapeHtml(link(unescapeHtml(url))) + z),
    ctaLabel: email.ctaLabel && fillText(email.ctaLabel, person),
    ctaUrl: email.ctaUrl && link(email.ctaUrl),
  };
}
