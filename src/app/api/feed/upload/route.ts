import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { allowApiRequest } from '@/lib/rate-limit';
import { sniffImage, storeImage } from '@/lib/image-store';

const log = logger.child({ module: 'api/feed/upload' });

/** Images for feed posts: any active member, smaller files than articles, a budget per hour. */
const MAX_BYTES = 10 * 1024 * 1024;
const PER_HOUR = 60;

export async function POST(req: NextRequest) {
  const id = (await auth())?.user?.id;
  const u = id && await db.user.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!u || u.status !== 'ACTIVE') return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401 });
  if (!(await allowApiRequest('feed-upload', u.id, PER_HOUR, 60 * 60_000))) {
    return NextResponse.json({ error: 'Bạn tải ảnh hơi nhiều trong một giờ. Thử lại sau.' }, { status: 429 });
  }

  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Không có file.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Ảnh tối đa 10MB.' }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(buffer);
  if (!type) return NextResponse.json({ error: 'Chỉ nhận ảnh JPEG, PNG, WebP, GIF.' }, { status: 400 });

  try {
    return NextResponse.json({ url: await storeImage(buffer, type) });
  } catch (err) {
    log.error({ err, userId: u.id }, 'Feed upload failed');
    return NextResponse.json({ error: 'Lỗi server khi lưu ảnh.' }, { status: 500 });
  }
}
