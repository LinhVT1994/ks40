import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { VIDEO_MAX_BYTES, sniffVideo, storeVideo } from '@/lib/video-store';

const log = logger.child({ module: 'api/upload/video' });

/** A Short's video file, sent as the raw request body. Admins and writers (canWrite) only. */
export async function POST(req: NextRequest) {
  const session = await auth();
  const user = session?.user?.id
    ? await db.user.findUnique({ where: { id: session.user.id }, select: { role: true, canWrite: true } })
    : null;
  if (!user || (user.role !== 'ADMIN' && !user.canWrite)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > VIDEO_MAX_BYTES) return NextResponse.json({ error: 'Video quá lớn (tối đa 200MB).' }, { status: 413 });

  const buffer = Buffer.from(await req.arrayBuffer());
  if (!buffer.length) return NextResponse.json({ error: 'Không có file.' }, { status: 400 });
  if (buffer.length > VIDEO_MAX_BYTES) return NextResponse.json({ error: 'Video quá lớn (tối đa 200MB).' }, { status: 413 });

  const type = sniffVideo(buffer);
  if (!type) return NextResponse.json({ error: 'Chỉ nhận video MP4, MOV hoặc WebM.' }, { status: 400 });

  try {
    const url = await storeVideo(buffer, type);
    log.info({ userId: session?.user?.id, size: buffer.length, mime: type.mime }, 'Video uploaded');
    return NextResponse.json({ url });
  } catch (err) {
    log.error({ err }, 'Video upload failed');
    return NextResponse.json({ error: 'Lỗi server khi lưu video.' }, { status: 500 });
  }
}
