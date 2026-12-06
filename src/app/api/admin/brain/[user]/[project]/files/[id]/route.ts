import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/authorization';
import { downloadStoredFile } from '@/lib/private-files';
import { BrainError, getFile, getProject } from '@/features/brain/server/store';
import { brainOwner, logBrainAccess } from '@/features/admin/server/brain';

type P = { user: string; project: string; id: string };

/** An admin downloads a user's Brain file (Studio → Brain). ?inline=1 shows an image in the page. Every download is logged. */
export async function GET(req: Request, ctx: { params: Promise<P> }) {
  let admin;
  try { admin = await requireAdmin(); } catch { return NextResponse.json({ error: 'forbidden' }, { status: 403 }); }
  const { user, project, id } = await ctx.params;
  const owner = await brainOwner(user);
  if (!owner) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  try {
    const [{ file, storageKey }, p] = await Promise.all([getFile(user, project, id), getProject(user, project)]);
    const inline = new URL(req.url).searchParams.get('inline') === '1';
    await logBrainAccess({
      admin: { id: admin.id!, name: admin.name }, owner,
      action: inline ? 'view' : 'download', what: `file “${file.name}” của dự án “${p.name}”`,
      link: `/admin/brain/${user}/${project}?tab=files`, detail: { projectId: project, fileId: id },
    });
    const res = await downloadStoredFile({ url: storageKey, name: file.name }, inline ? { inline: file.mime } : {});
    return new NextResponse(res.body, { status: 200, headers: res.headers });
  } catch (e) {
    if (e instanceof BrainError) return NextResponse.json({ error: e.code }, { status: e.status });
    throw e;
  }
}
