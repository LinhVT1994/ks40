import { revalidatePath } from 'next/cache';
import { isReply, readUploads } from '@/features/brain/server/http';
import { siteJson, siteRoute } from '@/features/brain/server/site';
import { addFiles } from '@/features/brain/server/store';

type P = { project: string };

/** Upload from the Brain site (drag and drop on the project's Files tab). */
export const POST = siteRoute<P>(async (req, userId, { project }) => {
  const read = await readUploads(req);
  if (isReply(read)) {
    const body = await read.json() as { message?: string };
    return siteJson({ error: 'invalid_request', message: body.message ?? 'Không tải lên được' }, read.status);
  }
  const result = await addFiles(userId, project, read.session, read.files, null);
  revalidatePath('/brain', 'layout');
  return siteJson(result, 201);
}, { write: true });
