import { NextResponse } from 'next/server';
import { downloadStoredFile } from '@/lib/private-files';
import { siteRoute } from '@/features/brain/server/site';
import { getFile } from '@/features/brain/server/store';

type P = { project: string; id: string };

/** Download a file; ?inline=1 shows a raster image in the page (previews), anything else still downloads. */
export const GET = siteRoute<P>(async (req, userId, { project, id }) => {
  const { file, storageKey } = await getFile(userId, project, id);
  const inline = new URL(req.url).searchParams.get('inline') === '1';
  const res = await downloadStoredFile({ url: storageKey, name: file.name }, inline ? { inline: file.mime } : {});
  return new NextResponse(res.body, { status: 200, headers: res.headers });
});
