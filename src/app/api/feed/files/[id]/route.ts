import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { openFile } from '@/features/community/server/files';
import { attachmentHeader } from '@/features/community/lib/files';

/** Downloads a group's file, for its members (and admins) only. Always as a download, never shown in the page. */
export async function GET(_req: NextRequest, ctx: RouteContext<'/api/feed/files/[id]'>) {
  const { id } = await ctx.params;
  const uid = (await auth())?.user?.id;
  const u = uid && await db.user.findUnique({ where: { id: uid }, select: { id: true, role: true, status: true } });
  const f = u && u.status === 'ACTIVE' ? await openFile({ id: u.id, role: u.role }, id) : null;
  // Not found, whatever the reason: a file of a group one isn't in doesn't exist for them.
  if (!f) return NextResponse.json({ error: 'Không tìm thấy tệp.' }, { status: 404 });
  return new Response(f.body, {
    headers: {
      'Content-Type': f.mime,
      'Content-Length': String(f.size),
      'Content-Disposition': attachmentHeader(f.name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
