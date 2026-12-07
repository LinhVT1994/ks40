import 'server-only';

import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { isAzureConfigured, azureContainerUrl, uploadToAzure } from '@/lib/azure-storage';

/* Where uploaded article images go: Azure Blob Storage in production, public/uploads on a dev machine. */

export const IMAGE_MAX_BYTES = 50 * 1024 * 1024;

export type ImageType = { mime: string; ext: string };

const TYPES: Record<string, ImageType> = {
  jpg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  gif: { mime: 'image/gif', ext: 'gif' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

/** The image format from the file's first bytes (JPEG, PNG, GIF, WebP), or null for anything else: the name or declared type is not trusted. */
export function sniffImage(buf: Uint8Array): ImageType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((b, k) => buf[i + k] === b);
  if (buf.length < 12) return null;
  if (at(0, 0xff, 0xd8, 0xff)) return TYPES.jpg;
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return TYPES.png;
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return TYPES.gif;
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return TYPES.webp;
  return null;
}

/** Stores an image and returns the URL to put in an article: absolute on Azure, /uploads/... locally. */
export async function storeImage(buffer: Buffer, type: ImageType): Promise<string> {
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${type.ext}`;
  if (isAzureConfigured()) return uploadToAzure(buffer, `images/${name}`, type.mime);
  const dir = path.join(process.cwd(), 'public', 'uploads', 'images');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buffer);
  return `/uploads/images/${name}`;
}

/** Whether a URL points at an image storeImage saved: /uploads/images/... locally, or under images/ in Lenote's Azure container. */
export function isStoredImageUrl(url: string): boolean {
  if (/^\/uploads\/[\w./-]+$/.test(url)) return !url.includes('..');
  const base = azureContainerUrl();
  return !!base && url.startsWith(`${base}/images/`) && /^[\w./-]+$/.test(url.slice(base.length + 8)) && !url.includes('..');
}
