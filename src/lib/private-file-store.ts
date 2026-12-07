import 'server-only';

import { createReadStream } from 'fs';
import { mkdir, rm, stat, writeFile } from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import { BlobServiceClient } from '@azure/storage-blob';

/*
 * Files only some people may read (a group's files on Cộng đồng). Never a public URL: on Azure they go to their own
 * container with no public access (AZURE_STORAGE_PRIVATE_CONTAINER, default "private-files"); on a dev machine to
 * .data/private-files, outside public/. Whoever serves one checks who is asking first, then streams it.
 */

const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
const containerName = process.env.AZURE_STORAGE_PRIVATE_CONTAINER ?? 'private-files';
const localDir = () => path.join(process.cwd(), '.data', 'private-files');

/** A storage key Lenote made: folders and a random name, nothing that climbs out of its folder. */
const SAFE_KEY = /^[a-z0-9][a-z0-9/_-]*\.?[a-z0-9]*$/i;
function checkKey(key: string) {
  if (!SAFE_KEY.test(key) || key.includes('..') || key.includes('//')) throw new Error(`Bad private file key: ${key}`);
}

let container: ReturnType<BlobServiceClient['getContainerClient']> | null = null;
let ensured = false;
async function azure() {
  container ??= BlobServiceClient.fromConnectionString(connectionString!).getContainerClient(containerName);
  // No access level: the container (and every blob in it) stays private.
  if (!ensured) { await container.createIfNotExists(); ensured = true; }
  return container;
}

/** A new key under `folder` (e.g. "feed/<spaceId>"), random, keeping a short extension. */
export function newPrivateKey(folder: string, ext: string): string {
  const e = ext.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  const id = `${Date.now().toString(36)}-${crypto.randomUUID().replace(/-/g, '')}`;
  const key = `${folder.replace(/[^a-z0-9/_-]/gi, '')}/${id}${e ? `.${e}` : ''}`;
  checkKey(key);
  return key;
}

export async function putPrivateFile(key: string, buffer: Buffer, mime: string): Promise<void> {
  checkKey(key);
  if (connectionString) {
    await (await azure()).getBlockBlobClient(key).uploadData(buffer, { blobHTTPHeaders: { blobContentType: mime } });
    return;
  }
  const file = path.join(localDir(), key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buffer);
}

/** The file as a web stream, with its size; null when it is gone. */
export async function getPrivateFile(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null> {
  checkKey(key);
  if (connectionString) {
    const blob = (await azure()).getBlobClient(key);
    try {
      const res = await blob.download();
      if (!res.readableStreamBody) return null;
      return { body: Readable.toWeb(res.readableStreamBody as Readable) as ReadableStream<Uint8Array>, size: res.contentLength ?? 0 };
    } catch (e) {
      if ((e as { statusCode?: number }).statusCode === 404) return null;
      throw e;
    }
  }
  const file = path.join(localDir(), key);
  const st = await stat(file).catch(() => null);
  if (!st?.isFile()) return null;
  return { body: Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>, size: st.size };
}

export async function deletePrivateFile(key: string): Promise<void> {
  checkKey(key);
  if (connectionString) { await (await azure()).getBlobClient(key).deleteIfExists(); return; }
  await rm(path.join(localDir(), key), { force: true });
}
