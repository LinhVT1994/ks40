import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { logger } from '@/lib/logger';
import { sniffImage, storeImage } from '@/lib/image-store';

/* An image a member puts on one of their free boards in Sổ note. Any signed-in member: the board is theirs. */

const log = logger.child({ module: 'api/upload/note-image' });
const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const userId = (await auth())?.user?.id;
  if (!userId) return NextResponse.json({ error: 'Đăng nhập để chèn ảnh.' }, { status: 401 });

  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Không có ảnh.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Ảnh quá lớn (tối đa 10MB).' }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(buffer);
  if (!type) return NextResponse.json({ error: 'Chỉ chấp nhận JPEG, PNG, WebP, GIF.' }, { status: 400 });

  try {
    const url = await storeImage(buffer, type);
    log.info({ userId, fileType: type.mime, fileSize: file.size }, 'Note image stored');
    return NextResponse.json({ url });
  } catch (err) {
    log.error({ err, userId }, 'Note image upload failed');
    return NextResponse.json({ error: 'Không lưu được ảnh.' }, { status: 500 });
  }
}
