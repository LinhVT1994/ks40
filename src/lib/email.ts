import { Resend } from 'resend';
import { SITE_URL } from '@/lib/seo';

/** Slogan under the logo in every email. */
export const EMAIL_SLOGAN = 'Viết, học và chia sẻ kiến thức cùng cộng đồng Lenote.dev.';
import { BRAND_LOGO_VERSION } from '@/lib/brand';

const resend = new Resend(process.env.RESEND_API_KEY);

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Logo, wordmark and the site's tagline under them, shared by every email. */
const brandHeader = (logo = 36) => `<table cellpadding="0" cellspacing="0" role="presentation"><tr>
  <td style="vertical-align:middle;padding-right:10px;"><img src="${SITE_URL}/icon-192.png?v=${BRAND_LOGO_VERSION}" width="${logo}" height="${logo}" alt="" style="display:block;border:0;"></td>
  <td style="vertical-align:middle;">
    <div style="font-size:20px;line-height:1.1;color:#1d1d1f;"><strong style="font-weight:700;">Lenote</strong><span style="color:#0071e3;">.dev</span></div>
    <div style="margin-top:3px;font-size:12px;line-height:1.3;color:#86868b;">${escapeHtml(EMAIL_SLOGAN).replace('Lenote.dev', '<strong style="font-weight:700;color:#1d1d1f;">Lenote</strong><span style="color:#0071e3;">.dev</span>')}</div>
  </td>
</tr></table>`;

/** HTML for the password reset email. Pure, so it can be previewed (see /dev/emails). */
export function passwordResetEmailHtml(email: string, resetUrl: string): string {
  return consultationEmailHtml({
    heading: 'Đặt lại mật khẩu',
    lines: [`Chào bạn, chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản **${email}**. Nếu đây là bạn, hãy nhấn nút bên dưới để tạo mật khẩu mới.`],
    ctaUrl: resetUrl,
    ctaLabel: 'Đặt lại mật khẩu',
    note: 'Liên kết này hết hạn sau **30 phút**. Nếu bạn không yêu cầu, hãy bỏ qua email này, mật khẩu của bạn vẫn giữ nguyên.',
    footer: 'Bạn nhận email này vì có yêu cầu đặt lại mật khẩu trên Lenote.dev.',
  });
}

export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  await resend.emails.send({
    from: 'Lenote <no-reply@lenote.dev>',
    to: email,
    subject: 'Đặt lại mật khẩu Lenote',
    html: passwordResetEmailHtml(email, resetUrl),
  });
}


/** A linked entry in an email list; the first one with an image is shown large. */
export type EmailItem = { title: string; url: string; meta?: string; summary?: string; image?: string };

export type ConsultationEmail = {
  to: string; subject: string; heading: string;
  /** The button; without an address there is none. */
  ctaUrl?: string; ctaLabel?: string;
  /** Paragraphs; wrap the key parts in `**…**` to show them in bold. */
  lines: string[];
  /** Ready HTML under the paragraphs, already safe and styled inline (broadcastEmail). */
  bodyHtml?: string;
  /** Shown after the subject in the inbox list; defaults to the first paragraph. */
  preheader?: string;
  /** Small boxed note under the button, e.g. when a link expires. Supports `**…**`. */
  note?: string;
  /** Optional list, e.g. the articles in a digest. */
  items?: EmailItem[];
  /** Why the reader gets this email; defaults to the consultation wording. */
  footer?: string;
  /** Link under the footer, e.g. to turn this kind of email off. */
  footerLink?: { label: string; url: string };
};

/** `**text**` in an (already escaped) line becomes bold, for names, times, amounts and codes. */
const emphasize = (html: string) => html.replace(/\*\*(.+?)\*\*/g, '<strong style="font-weight:600;color:#0071e3;">$1</strong>');

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Article list: the first item as a large card with its image, the rest as rows with a thumbnail. */
function emailItemsHtml(items: EmailItem[]): string {
  const [first, ...rest] = items;
  const text = (i: EmailItem, size: number, summaryLen: number) => `
      <a href="${encodeURI(i.url)}" style="display:block;font-size:${size}px;font-weight:600;line-height:1.3;letter-spacing:-0.01em;color:#1d1d1f;text-decoration:none;">${escapeHtml(i.title)}</a>
      ${i.summary ? `<div style="margin-top:6px;font-size:14px;line-height:1.5;color:#6e6e73;">${escapeHtml(clip(i.summary, summaryLen))}</div>` : ''}
      ${i.meta ? `<div style="margin-top:6px;font-size:12px;color:#86868b;">${escapeHtml(i.meta)}</div>` : ''}`;
  const hero = `<tr><td style="padding:4px 0 20px;">
      ${first.image ? `<a href="${encodeURI(first.url)}" style="display:block;margin-bottom:14px;"><img src="${encodeURI(first.image)}" width="424" alt="" style="display:block;width:100%;max-width:424px;height:auto;aspect-ratio:1.91/1;object-fit:cover;border-radius:16px;border:0;background:#f5f5f7;"></a>` : ''}
      ${text(first, 19, 160)}
    </td></tr>`;
  const rows = rest.map(i => `<tr><td style="padding:16px 0;border-top:1px solid #e5e5ea;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
        ${i.image ? `<td width="96" style="width:96px;padding-right:14px;vertical-align:top;"><a href="${encodeURI(i.url)}"><img src="${encodeURI(i.image)}" width="96" height="72" alt="" style="display:block;width:96px;height:72px;object-fit:cover;border-radius:12px;border:0;background:#f5f5f7;"></a></td>` : ''}
        <td style="vertical-align:top;">${text(i, 16, 100)}</td>
      </tr></table>
    </td></tr>`).join('');
  return `<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:8px 0 8px;">${hero}${rows}</table>`;
}

const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
/** On a phone a link card is only its picture and title, so the two stay the same height (link-cards.ts). */
const PHONE_CSS = '@media (max-width:480px){td.card-pic{width:108px!important}img.card-pic{width:108px!important;height:57px!important}.card-text{display:none!important}}';
const plain = (s: string) => s.replace(/\*\*/g, '');

/** HTML for every transactional email, in the site's style. Pure, so it can be previewed (/dev/emails) and tested. */
export function consultationEmailHtml(opts: Omit<ConsultationEmail, 'to' | 'subject'>): string {
  const body = opts.lines.map((l, i) => `<p style="margin:0 0 14px;font-size:${i === 0 ? 16 : 15}px;line-height:1.7;color:#424245;">${emphasize(escapeHtml(l))}</p>`).join('');
  const items = opts.items?.length ? emailItemsHtml(opts.items) : '';
  const note = opts.note ? `<div style="margin-top:24px;padding:14px 16px;border-radius:14px;background:#f2f7fe;font-size:13px;line-height:1.6;color:#424245;">${emphasize(escapeHtml(opts.note))}</div>` : '';
  const footer = escapeHtml(opts.footer ?? 'Bạn nhận email này vì có lịch tư vấn trên Lenote.dev.');
  const link = (label: string, url: string) => `<a href="${encodeURI(url)}" style="color:#6e6e73;text-decoration:none;">${escapeHtml(label)}</a>`;
  const links = [link('Trang chủ', `${SITE_URL}/`), opts.footerLink ? link(opts.footerLink.label, opts.footerLink.url) : link('Cài đặt thông báo', `${SITE_URL}/settings?tab=notifications`)].join('<span style="color:#c7c7cc;">&nbsp;&nbsp;·&nbsp;&nbsp;</span>');
  // Shown after the subject in the inbox list.
  const preheader = escapeHtml(plain(opts.preheader || opts.lines[0] || opts.heading).slice(0, 140));
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light"><title>${escapeHtml(opts.heading)}</title><style>${PHONE_CSS}</style></head>
        <body style="margin:0;padding:0;background:#f5f5f7;font-family:${FONT};-webkit-font-smoothing:antialiased;">
          <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f5f5f7;"><tr><td align="center" style="padding:40px 16px 32px;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:520px;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,0.04),0 12px 32px rgba(0,0,0,0.06);">
              <tr><td style="height:5px;line-height:5px;font-size:0;background:#0071e3;background-image:linear-gradient(90deg,#0071e3,#5ac8fa);">&nbsp;</td></tr>
              <tr><td style="padding:28px 32px 22px;border-bottom:1px dashed #d2d2d7;">${brandHeader()}</td></tr>
              <tr><td style="padding:28px 32px 36px;">
                <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-0.02em;color:#1d1d1f;">${escapeHtml(opts.heading)}</h1>
                ${body}${opts.bodyHtml ?? ''}${items}
                ${opts.ctaUrl ? `<table cellpadding="0" cellspacing="0" role="presentation" style="margin-top:20px;"><tr><td style="border-radius:999px;background:#0071e3;box-shadow:0 6px 16px rgba(0,113,227,0.25);">
                  <a href="${encodeURI(opts.ctaUrl)}" style="display:inline-block;padding:13px 26px;border-radius:999px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;line-height:1;">${escapeHtml(opts.ctaLabel || 'Xem chi tiết')}&nbsp;&nbsp;→</a>
                </td></tr></table>` : ''}
                ${note}
              </td></tr>
            </table>
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:520px;"><tr><td align="center" style="padding:24px 24px 0;font-size:12px;line-height:1.7;color:#86868b;">
              <div style="margin-bottom:6px;">${links}</div>
              <div>${footer}</div>
              <div style="margin-top:6px;color:#aeaeb2;">© ${new Date().getFullYear()} Lenote.dev</div>
            </td></tr></table>
          </td></tr></table>
        </body></html>`;
}

/** Simple transactional email for consultation events. Never throws — failures are logged. */
export async function sendConsultationEmail(opts: ConsultationEmail) {
  if (!process.env.RESEND_API_KEY) return;
  try {
    await resend.emails.send({
      from: 'Lenote <no-reply@lenote.dev>',
      to: opts.to,
      subject: opts.subject,
      html: consultationEmailHtml(opts),
    });
  } catch (err) {
    console.error('[sendConsultationEmail] failed', { subject: opts.subject, err });
  }
}

/** Resend takes up to 100 emails a call, and only a few calls a second. */
const BATCH_SIZE = 100;
const BATCH_PAUSE_MS = 600;

/** One of the people a broadcast goes to, with the page and the one-click address that stop these emails for them. */
export type BroadcastRecipient = { address: string; unsubscribeUrl: string; oneClickUrl: string };

/** A broadcast as one person gets it. */
export type BroadcastEmail = Omit<ConsultationEmail, 'to' | 'footerLink'>;

/**
 * An email to many people, one each (nobody sees another's address), written for each by `emailFor`. Never throws:
 * a batch that fails is logged and counted, and the others still go out. `onBatch` hears how each batch went.
 */
export async function sendBroadcast<R extends BroadcastRecipient>(
  to: R[], emailFor: (r: R) => BroadcastEmail, onBatch?: (batch: R[], ok: boolean) => Promise<unknown>,
): Promise<{ sent: number; failed: number }> {
  const report = async (batch: R[], ok: boolean) => {
    try { await onBatch?.(batch, ok); } catch (err) { console.error('[sendBroadcast] result not recorded', { size: batch.length, ok, err }); }
  };
  if (!process.env.RESEND_API_KEY) { await report(to, false); return { sent: 0, failed: to.length }; }
  let sent = 0;
  for (let i = 0; i < to.length; i += BATCH_SIZE) {
    if (i > 0) await new Promise(r => setTimeout(r, BATCH_PAUSE_MS));
    const chunk = to.slice(i, i + BATCH_SIZE);
    let ok = false;
    try {
      const { error } = await resend.batch.send(chunk.map(r => {
        const email = emailFor(r);
        return {
          from: 'Lenote <no-reply@lenote.dev>',
          to: r.address,
          subject: email.subject,
          html: consultationEmailHtml({ ...email, footerLink: { label: 'Hủy nhận email này', url: r.unsubscribeUrl } }),
          // Gmail and others show their own "unsubscribe" beside the sender with these.
          headers: { 'List-Unsubscribe': `<${r.oneClickUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        };
      }));
      if (error) throw new Error(error.message);
      ok = true;
      sent += chunk.length;
    } catch (err) {
      console.error('[sendBroadcast] batch failed', { from: i, size: chunk.length, err });
    }
    await report(chunk, ok);
  }
  return { sent, failed: to.length - sent };
}
