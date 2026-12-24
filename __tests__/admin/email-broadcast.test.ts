import { beforeEach, describe, expect, it, vi } from 'vitest';

const batch = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('resend', () => ({ Resend: class { emails = { send: vi.fn() }; batch = { send: batch }; } }));
vi.mock('@/features/community/server/community', () => ({ readableSpaces: () => ({ kind: 'CHANNEL' }) }));
vi.mock('@/lib/link-preview', async original => ({ ...await original<object>(), fetchLinkCard: vi.fn() }));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { user: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() }, notificationPrefs: { upsert: vi.fn() }, product: { findMany: vi.fn() },
  emailCampaign: { create: vi.fn() }, emailDelivery: { createManyAndReturn: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() }, emailClick: { upsert: vi.fn() } } }));

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { countBroadcastAction, previewBroadcastAction, sendBroadcastAction, testBroadcastAction } from '@/features/admin/actions/email-broadcast';
import { fetchLinkCard } from '@/lib/link-preview';
import { broadcastEmail } from '@/features/notifications/lib/emails';
import { readUnsubscribeToken, unsubscribeToken } from '@/features/notifications/server/unsubscribe';
import { fillText, personalize, unknownVariables } from '@/features/notifications/lib/personalize';
import { clickUrl, readClick } from '@/features/notifications/server/email-clicks';
import { GET as openLink, HEAD as checkLink } from '@/app/api/email/click/route';
import { POST } from '@/app/api/email/unsubscribe/route';

type Fn = ReturnType<typeof vi.fn>;
const user = db.user as unknown as { findMany: Fn; findUnique: Fn };
const upsert = db.notificationPrefs.upsert as unknown as Fn;
const campaign = db.emailCampaign as unknown as { create: Fn };
const delivery = db.emailDelivery as unknown as { createManyAndReturn: Fn; updateMany: Fn; findUnique: Fn };
const clicked = db.emailClick.upsert as unknown as Fn;
const as = (role: string) => (auth as unknown as Fn).mockResolvedValue({ user: { id: 'me', role, email: 'admin@x' } });
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${i}`, email: `u${i}@x` }));
const mail = { subject: 'Tin <mới>', content: '# Chào\n\nCó **cửa hàng** <script>x</script> [xem](/shop)', ctaUrl: '/shop', ctaLabel: 'Vào' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'test');
  vi.stubEnv('AUTH_SECRET', 'secret');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  batch.mockResolvedValue({ data: {}, error: null });
  campaign.create.mockResolvedValue({ id: 'c1' });
  delivery.createManyAndReturn.mockImplementation(async ({ data }: { data: { userId: string }[] }) => data.map(d => ({ id: `d-${d.userId}`, userId: d.userId })));
  as('ADMIN');
});

describe('email broadcast', () => {
  it('writes to each person apart, with their own way out', async () => {
    user.findMany.mockResolvedValue(people(2));
    expect(await sendBroadcastAction(mail, { all: true })).toEqual({ success: true, sent: 2, failed: 0 });
    const [a, b] = batch.mock.calls[0][0];
    expect([a.to, b.to]).toEqual(['u0@x', 'u1@x']);
    expect(a.html).toContain(encodeURIComponent(unsubscribeToken('u0')));
    expect(a.html).not.toContain(encodeURIComponent(unsubscribeToken('u1')));
    expect(a.headers['List-Unsubscribe']).toMatch(/^<https?:.*\/api\/email\/unsubscribe\?t=u0/);
  });

  it('leaves out locked accounts and people who turned it off', async () => {
    user.findMany.mockResolvedValue(people(1));
    await sendBroadcastAction(mail, { userIds: ['u0'] });
    expect(user.findMany.mock.calls[0][0].where).toEqual({
      status: 'ACTIVE', id: { in: ['u0'] }, OR: [{ notificationPrefs: null }, { notificationPrefs: { emailNews: true } }],
    });
  });

  it('draws Markdown with inline styles and never raw HTML', () => {
    const { bodyHtml, preheader, ctaUrl } = broadcastEmail(mail);
    expect(bodyHtml).toMatch(/<h2 style="[^"]+">Chào<\/h2>/);
    expect(bodyHtml).toMatch(/<a style="[^"]+" href="https?:\/\/[^"]+\/shop">xem<\/a>/);
    expect(bodyHtml).toContain('&lt;script&gt;');
    expect(preheader).toMatch(/^Chào Có cửa hàng/);
    expect(ctaUrl).toMatch(/^https?:.*\/shop$/);
    expect(broadcastEmail({ subject: 'a', content: 'b' }).ctaUrl).toBeUndefined();
  });

  it('shows a link alone on its line as a card, and leaves the others as links', async () => {
    (db.product as unknown as { findMany: Fn }).findMany.mockResolvedValue([{ slug: 'x', title: 'Bộ <X>', summary: 'Tóm tắt', coverImage: null, price: 0, seller: { name: 'An' } }]);
    const read = fetchLinkCard as unknown as Fn;
    read.mockImplementation(async (u: URL) => {
      if (u.hostname === 'closed.com') throw new Error('403');
      return { url: u.href, title: 'Trang ngoài', image: 'https://a.com/i.png?a=1&b=2' };
    });
    const content = 'Xem https://inline.com nhé\n/shop/x\n\n/shop/gone\n\nhttps://a.com/p\n\nhttps://closed.com/\n\n```\nhttps://code.com\n```';
    await testBroadcastAction({ ...mail, content });
    const { html } = batch.mock.calls[0][0][0];
    expect(html).toContain('Bộ &lt;X&gt;</a>');
    expect(html).toMatch(/src="https?:[^"]+\/og\/product\/x"/);
    expect(html).toContain('>An · Miễn phí<');
    expect(html).toContain('Trang ngoài</a>');
    expect(html).toContain('src="https://a.com/i.png?a=1&amp;b=2"');
    expect(html).toContain('>https://closed.com/</a>');
    expect(html).toMatch(/<a [^>]*href="https?:[^"]+\/shop\/gone">\/shop\/gone<\/a>/);
    expect(html).not.toMatch(/\uE000/);
    expect(read.mock.calls.map(c => c[0].hostname).sort()).toEqual(['a.com', 'closed.com']);
    // The email that goes out carries the card the preview showed, without reading the page again.
    await previewBroadcastAction({ ...mail, content });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('previews with pictures from this server, and sends them from lenote.dev', async () => {
    const withImage = { ...mail, content: '![](/uploads/images/a.png)' };
    expect(await previewBroadcastAction(withImage)).toContain('src="/uploads/images/a.png"');
    await testBroadcastAction(withImage);
    expect(batch.mock.calls[0][0][0].html).toMatch(/src="https?:\/\/[^"]+\/uploads\/images\/a\.png"/);
  });

  it('goes on after a batch that fails, and counts it', async () => {
    user.findMany.mockResolvedValue(people(150));
    batch.mockResolvedValueOnce({ data: null, error: { message: 'rate limit' } });
    expect(await sendBroadcastAction(mail, { all: true })).toEqual({ success: true, sent: 50, failed: 100 });
  });

  it('sends the test to the admin alone, and nothing without a subject or text', async () => {
    expect(await testBroadcastAction(mail)).toEqual({ success: true, to: 'admin@x' });
    expect(batch.mock.calls[0][0]).toHaveLength(1);
    expect(user.findMany).not.toHaveBeenCalled();
    expect((await sendBroadcastAction({ ...mail, content: ' ' }, { all: true })).success).toBe(false);
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it('is for admins', async () => {
    as('MEMBER');
    for (const run of [() => previewBroadcastAction(mail), () => testBroadcastAction(mail), () => countBroadcastAction({ all: true }), () => sendBroadcastAction(mail, { all: true })])
      await expect(run()).rejects.toThrow('Unauthorized');
    expect(batch).not.toHaveBeenCalled();
  });
});

describe('unsubscribe link', () => {
  const post = (body: BodyInit, query = '') => POST(new Request(`https://x/api/email/unsubscribe${query}`, { method: 'POST', body }));

  it('only accepts its own signature', () => {
    const t = unsubscribeToken('u1');
    expect(readUnsubscribeToken(t)).toBe('u1');
    expect(readUnsubscribeToken(t.replace('u1', 'u2'))).toBeNull();
    expect(readUnsubscribeToken('u1')).toBeNull();
    expect(readUnsubscribeToken(undefined)).toBeNull();
  });

  it('turns the emails off from the page and from the mail app', async () => {
    user.findUnique.mockResolvedValue({ id: 'u1' });
    const page = await post(new URLSearchParams({ t: unsubscribeToken('u1') }));
    expect([page.status, page.headers.get('Location')]).toEqual([303, '/unsubscribe?done=1']);
    const app = await post(new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }), `?t=${encodeURIComponent(unsubscribeToken('u1'))}`);
    expect(app.status).toBe(200);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith({ where: { userId: 'u1' }, create: { userId: 'u1', emailNews: false }, update: { emailNews: false } });
    expect((await post(new URLSearchParams({ t: 'u1.bad' }))).status).toBe(400);
    expect(upsert).toHaveBeenCalledTimes(2);
  });
});

/** Where the links of a sent email lead, footer aside. */
const tracked = (html: string) => [...html.matchAll(/href="([^"]+\/api\/email\/click\?[^"]+)"/g)].map(m => readClick(new URL(m[1].replace(/&amp;/g, '&')).searchParams));

describe('a letter to each person', () => {
  const an = { id: 'u1', email: 'an@x', name: 'An <b>$&</b>', username: 'an' }, bo = { id: 'u2', email: 'bo@x', name: 'Bo', username: null };

  it('fills in who it is for, and never their name as markup', async () => {
    user.findMany.mockResolvedValue([an, bo]);
    await sendBroadcastAction({ subject: 'Chào {Name}', content: 'Xin chào **{name}** ({ Username }, {Email}), {Khac}', ctaUrl: '/shop', ctaLabel: '{Name} ơi' }, { all: true });
    const [a, b] = batch.mock.calls[0][0];
    expect([a.subject, b.subject]).toEqual(['Chào An <b>$&</b>', 'Chào Bo']);
    expect(a.html).toContain('>An &lt;b&gt;$&amp;&lt;/b&gt;</strong> (an, an@x), {Khac}');
    expect(a.html).not.toContain('<b>');
    expect(b.html).toContain('>Bo</strong> (Bo, bo@x)');
    expect(b.html).toContain('Bo ơi');
    expect(a.html).not.toContain('bo@x');
  });

  it('shows the preview with the name of the admin', async () => {
    (auth as unknown as Fn).mockResolvedValue({ user: { id: 'me', role: 'ADMIN', name: 'Rin', email: 'admin@x' } });
    expect(await previewBroadcastAction({ subject: 'Chào {Name}', content: 'x' })).toContain('Chào Rin</h1>');
  });

  it('knows its variables', () => {
    expect(fillText('{Name}', { name: ' \n ' })).toBe('bạn');
    expect(fillText('{NAME}{x} {1} { }', { name: 'A\nB' })).toBe('A B{x} {1} { }');
    expect(unknownVariables('{Nmae} {name}', 'a `{id}`\n```\n{ma}\n```\n{Tên}', undefined)).toEqual(['{Nmae}', '{Tên}']);
    const { bodyHtml } = personalize({ ...broadcastEmail({ subject: 's', content: '[x](https://a.com/{Name})' }) }, { name: '"><i>' });
    expect(bodyHtml).toContain('href="https://a.com/{Name}"');
  });
});

describe('history', () => {
  it('writes down the email and its people before sending, then how it went', async () => {
    user.findMany.mockResolvedValue(people(150));
    batch.mockImplementationOnce(async () => {
      expect(delivery.createManyAndReturn.mock.calls[0][0].data).toHaveLength(150);
      return { data: null, error: { message: 'no' } };
    });
    await sendBroadcastAction({ ...mail, subject: ' Chào {Name} ' }, { userIds: ['u0'] });
    expect(campaign.create.mock.calls[0][0].data).toEqual({ subject: 'Chào {Name}', content: mail.content, ctaUrl: '/shop', ctaLabel: 'Vào', everyone: false, sentById: 'me' });
    expect(delivery.updateMany.mock.calls.map(([q]) => [q.where.id.in.length, q.data.status])).toEqual([[100, 'FAILED'], [50, 'SENT']]);
  });

  it('sends nothing when it cannot be written down, and counts as sent what was sent when only the result is lost', async () => {
    user.findMany.mockResolvedValue(people(1));
    delivery.updateMany.mockRejectedValueOnce(new Error('db'));
    expect(await sendBroadcastAction(mail, { all: true })).toEqual({ success: true, sent: 1, failed: 0 });
    campaign.create.mockRejectedValueOnce(new Error('db'));
    await expect(sendBroadcastAction(mail, { all: true })).rejects.toThrow('db');
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it('counts the links of the text and the button, not the footer, and not those of a test', async () => {
    user.findMany.mockResolvedValue(people(1));
    const m = { ...mail, content: '[a](https://a.com/?x=1&y=2)' };
    await sendBroadcastAction(m, { all: true });
    const { html } = batch.mock.calls[0][0][0];
    expect(tracked(html)).toEqual([{ deliveryId: 'd-u0', url: 'https://a.com/?x=1&y=2' }, { deliveryId: 'd-u0', url: expect.stringMatching(/^https?:.*\/shop$/) }]);
    expect(html).toMatch(/href="https?:\/\/[^"]+\/unsubscribe\?t=/);
    await testBroadcastAction(m);
    expect(tracked(batch.mock.calls[1][0][0].html)).toEqual([]);
    expect(campaign.create).toHaveBeenCalledTimes(1);
  });
});

describe('click link', () => {
  const ask = (url: string, agent = 'Mozilla/5.0') => new Request(url, { headers: { 'user-agent': agent } });

  it('counts a click and goes on to the page', async () => {
    delivery.findUnique.mockResolvedValue({ id: 'd1' });
    const res = await openLink(ask(clickUrl('d1', 'https://a.com/é?x=1')));
    expect([res.status, res.headers.get('Location')]).toEqual([302, 'https://a.com/%C3%A9?x=1']);
    expect(clicked.mock.calls[0][0].where).toEqual({ deliveryId_url: { deliveryId: 'd1', url: 'https://a.com/é?x=1' } });
  });

  it('leads nowhere but home when altered', async () => {
    const bad = clickUrl('d1', 'https://a.com/').replace(/u=[^&]+/, `u=${Buffer.from('https://evil.com/').toString('base64url')}`);
    for (const url of [bad, clickUrl('d1', 'https://a.com/').replace('d=d1', 'd=d2'), 'https://x/api/email/click'])
      expect((await openLink(ask(url))).headers.get('Location')).not.toMatch(/evil|a\.com/);
    expect(readClick(new URL(clickUrl('d1', 'javascript:alert(1)')).searchParams)).toBeNull();
    expect(clicked).not.toHaveBeenCalled();
  });

  it('does not count link checkers, and still leads on when it cannot count', async () => {
    delivery.findUnique.mockResolvedValue({ id: 'd1' });
    const url = clickUrl('d1', 'https://a.com/');
    expect(checkLink(ask(url)).headers.get('Location')).toBe('https://a.com/');
    await openLink(ask(url, 'Googlebot'));
    expect(clicked).not.toHaveBeenCalled();
    delivery.findUnique.mockRejectedValue(new Error('db'));
    expect((await openLink(ask(url))).headers.get('Location')).toBe('https://a.com/');
  });
});
