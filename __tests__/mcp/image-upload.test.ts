import { describe, expect, it, vi, beforeAll } from 'vitest';
vi.mock('server-only', () => ({}));

import { sniffImage } from '@/lib/image-store';
import { isPrivateAddress, fetchRemoteImage } from '@/features/mcp/server/remote-image';
import { signUploadToken, verifyUploadToken } from '@/features/mcp/server/upload-token';
import { signEditorToken } from '@/features/mcp/server/editor-token';

beforeAll(() => { process.env.AUTH_SECRET = 'test-secret'; });

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);

describe('sniffImage', () => {
  it('recognises JPEG, PNG, GIF and WebP by their first bytes', () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.ext).toBe('jpg');
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.ext).toBe('png');
    expect(sniffImage(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))?.ext).toBe('gif');
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))?.ext).toBe('webp');
  });

  it('rejects anything else, whatever it is named', () => {
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20))).toBeNull(); // RIFF AVI
    expect(sniffImage(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});

describe('isPrivateAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.60', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1'])(
    'blocks %s', ip => expect(isPrivateAddress(ip)).toBe(true));

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '20.10.5.1', '2606:4700::1111', '::ffff:8.8.8.8'])(
    'allows %s', ip => expect(isPrivateAddress(ip)).toBe(false));
});

describe('fetchRemoteImage', () => {
  it('refuses internal addresses and non-http links before fetching', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    await expect(fetchRemoteImage('http://127.0.0.1/a.png', 1024)).rejects.toThrow(/nội bộ/);
    await expect(fetchRemoteImage('http://169.254.169.254/latest/meta-data', 1024)).rejects.toThrow(/nội bộ/);
    await expect(fetchRemoteImage('http://[::1]/a.png', 1024)).rejects.toThrow(/nội bộ/);
    await expect(fetchRemoteImage('file:///etc/passwd', 1024)).rejects.toThrow(/http/);
    await expect(fetchRemoteImage('https://user:pw@example.com/a.png', 1024)).rejects.toThrow(/đăng nhập/);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('checks every redirect target', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'http://10.0.0.5/secret.png' } }),
    );
    await expect(fetchRemoteImage('https://93.184.216.34/a.png', 1024)).rejects.toThrow(/nội bộ/);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('stops reading past the size limit', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(new Uint8Array(2048)));
    await expect(fetchRemoteImage('https://93.184.216.34/big.png', 1024)).rejects.toThrow(/lớn hơn/);
    spy.mockRestore();
  });
});

describe('upload token', () => {
  it('round-trips the user id', () => {
    const { token } = signUploadToken('user-1');
    expect(verifyUploadToken(token)).toEqual({ userId: 'user-1' });
  });

  it('rejects tampered, expired and editor tokens', () => {
    const { token } = signUploadToken('user-1');
    const [p, body, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ u: 'admin', e: Date.now() + 60_000 })).toString('base64url');
    expect(verifyUploadToken(`${p}.${forged}.${mac}`)).toBeNull();
    expect(verifyUploadToken(`${p}.${body}.x${mac.slice(1)}`)).toBeNull();
    expect(verifyUploadToken(signEditorToken('user-1', 'art-1').token)).toBeNull();
    expect(verifyUploadToken(null)).toBeNull();

    vi.useFakeTimers();
    const old = signUploadToken('user-1').token;
    vi.advanceTimersByTime(16 * 60_000);
    expect(verifyUploadToken(old)).toBeNull();
    vi.useRealTimers();
  });
});
