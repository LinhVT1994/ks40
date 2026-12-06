import { NextResponse } from 'next/server';
import { downloadStoredFile } from '@/lib/private-files';
import { brainRoute } from '@/features/brain/server/route';
import { preflight } from '@/features/brain/server/http';
import { getFile } from '@/features/brain/server/store';

type P = { project: string; id: string };

/** The file's bytes, always as an attachment (application/octet-stream). */
export const GET = brainRoute<P>(async (_req, viewer, { project, id }) => {
  const { file, storageKey } = await getFile(viewer.id, project, id);
  const res = await downloadStoredFile({ url: storageKey, name: file.name });
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Expose-Headers', 'Content-Disposition, X-Content-SHA256');
  headers.set('X-Content-SHA256', file.sha256);
  return new NextResponse(res.body, { status: 200, headers });
});
export const OPTIONS = preflight;
