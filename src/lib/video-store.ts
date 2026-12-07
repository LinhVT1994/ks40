import 'server-only';

import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { isAzureConfigured, uploadToAzure } from '@/lib/azure-storage';

/* Where uploaded Short videos go: Azure Blob Storage in production, public/uploads/videos on a dev machine. */

export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;

export type VideoType = { mime: string; ext: string };

/** The format from the file's first bytes: MP4 (and QuickTime with an MP4-family brand) or WebM; null otherwise. */
export function sniffVideo(buf: Uint8Array): VideoType | null {
  if (buf.length < 12) return null;
  const ascii = (i: number, n: number) => String.fromCharCode(...buf.subarray(i, i + n));
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    return brand === 'qt  ' ? { mime: 'video/quicktime', ext: 'mov' } : { mime: 'video/mp4', ext: 'mp4' };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { mime: 'video/webm', ext: 'webm' };
  return null;
}

/** Stores a video and returns its URL: absolute on Azure, /uploads/videos/... locally. */
export async function storeVideo(buffer: Buffer, type: VideoType): Promise<string> {
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${type.ext}`;
  if (isAzureConfigured()) return uploadToAzure(buffer, `videos/${name}`, type.mime);
  const dir = path.join(process.cwd(), 'public', 'uploads', 'videos');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buffer);
  return `/uploads/videos/${name}`;
}
