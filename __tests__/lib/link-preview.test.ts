import { describe, expect, it } from 'vitest';
import { fetchLinkCard, isPublicAddress, parseLinkCard, previewableUrl } from '@/lib/link-preview';

describe('link preview', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::'])('refuses %s', ip => {
    expect(isPublicAddress(ip)).toBe(false);
  });
  it.each(['8.8.8.8', '2606:4700::1111'])('allows %s', ip => expect(isPublicAddress(ip)).toBe(true));

  it.each(['ftp://a.dev', 'http://localhost', 'http://127.1/', 'http://2130706433/', 'http://[::1]/', 'https://a.dev:8080', 'https://u:p@a.dev', 'nope'])('refuses the URL %s', u => {
    expect(previewableUrl(u)).toBeNull();
  });

  it('checks the address a name resolves to', async () => {
    // Resolved by the system without a network: *.localhost is always loopback, or unknown.
    await expect(fetchLinkCard(new URL('http://x.localhost/'))).rejects.toThrow();
  });

  it('reads Open Graph tags in any order', () => {
    expect(parseLinkCard(`<title>x</title><meta content="Tiêu đề &amp; hơn" property="og:title"><meta name='description' content='Mô "tả"'><meta property="og:image" content="/og.png">`, 'https://a.dev/b/c'))
      .toEqual({ url: 'https://a.dev/b/c', title: 'Tiêu đề & hơn', description: 'Mô "tả"', image: 'https://a.dev/og.png' });
  });
  it('falls back to the title tag, then the host, and drops http images', () => {
    expect(parseLinkCard('<title> A\n b </title><meta property="og:image" content="http://a.dev/x.png">', 'https://a.dev/')).toEqual({ url: 'https://a.dev/', title: 'A b' });
    expect(parseLinkCard('', 'https://www.a.dev/').title).toBe('a.dev');
  });
});
