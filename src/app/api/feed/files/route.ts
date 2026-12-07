import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { allowApiRequest } from '@/lib/rate-limit';
import { addFile } from '@/features/community/server/files';
import { FILE_LIMITS, formatBytes } from '@/features/community/lib/files';

const log = logger.child({ module: 'api/feed/files' });

/** Uploads a file to a group's workspace (tab Tệp): form fields `space` (id or slug) and `file`. Members only. */
export async function POST(req: NextRequest) {
  const id = (await auth())?.user?.id;
  const u = id && await db.user.findUnique({ where: { id }, select: { id: true, role: true, status: true } });
  if (!u || u.status !== 'ACTIVE') return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401 });
  // Refuse a too-big body before reading it, when the client says how big it is.
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > FILE_LIMITS.maxBytes + 1024 * 1024) return NextResponse.json({ error: `Tệp tối đa ${formatBytes(FILE_LIMITS.maxBytes)}.` }, { status: 413 });
  if (!(await allowApiRequest('feed-files', u.id, FILE_LIMITS.perHour, 60 * 60_000))) {
    return NextResponse.json({ error: 'Bạn tải tệp hơi nhiều trong một giờ. Thử lại sau.' }, { status: 429 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const space = form?.get('space');
  if (!(file instanceof File) || typeof space !== 'string' || !space) return NextResponse.json({ error: 'Thiếu tệp hoặc nhóm.' }, { status: 400 });
  if (file.size > FILE_LIMITS.maxBytes) return NextResponse.json({ error: `Tệp tối đa ${formatBytes(FILE_LIMITS.maxBytes)}.` }, { status: 413 });
  try {
    const r = await addFile({ id: u.id, role: u.role }, space, { name: file.name, buffer: Buffer.from(await file.arrayBuffer()) });
    return r.ok ? NextResponse.json({ file: r.file }) : NextResponse.json({ error: r.error }, { status: 400 });
  } catch (err) {
    log.error({ err, userId: u.id }, 'Group file upload failed');
    return NextResponse.json({ error: 'Lỗi server khi lưu tệp.' }, { status: 500 });
  }
}
