import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { IMAGE_MAX_BYTES, sniffImage, storeImage } from '@/lib/image-store';
import { bearer, verifyEditorToken } from '@/features/mcp/server/editor-token';
import { verifyUploadToken } from '@/features/mcp/server/upload-token';

const log = logger.child({ module: 'api/upload' });

export async function POST(req: NextRequest) {
  const session  = await auth();
  let userId   = session?.user?.id;
  let role     = (session?.user as { role?: string })?.role;
  let canWrite = (session?.user as { canWrite?: boolean })?.canWrite;

  // No login cookie: the editor embedded in Claude sends its editor token, and an MCP client sends
  // the upload token from create_image_upload_link.
  if (!userId) {
    const token = bearer(req);
    const claim = verifyEditorToken(token) ?? verifyUploadToken(token);
    const u = claim && await db.user.findUnique({ where: { id: claim.userId }, select: { id: true, role: true, canWrite: true, status: true } });
    if (u && u.status === 'ACTIVE') { userId = u.id; role = u.role; canWrite = u.canWrite; }
  }

  // Sellers upload product covers too.
  const canSell = !canWrite && role !== 'ADMIN' && !!userId
    && !!(await db.user.findUnique({ where: { id: userId }, select: { canSell: true } }))?.canSell;
  if (role !== 'ADMIN' && !canWrite && !canSell) {
    log.warn({ userId }, 'Upload bị từ chối: không có quyền');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file' }, { status: 400 });
  if (file.size > IMAGE_MAX_BYTES) {
    log.warn({ userId, fileSize: file.size }, 'Upload thất bại: file quá lớn');
    return NextResponse.json({ error: `File quá lớn (tối đa 50MB). File hiện tại: ${(file.size / 1024 / 1024).toFixed(2)}MB` }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(buffer);
  if (!type) {
    log.warn({ userId, fileType: file.type }, 'Upload thất bại: định dạng không hỗ trợ');
    return NextResponse.json({ error: 'Chỉ chấp nhận JPEG, PNG, WebP, GIF' }, { status: 400 });
  }

  try {
    const url = await storeImage(buffer, type);
    log.info({ userId, fileType: type.mime, fileSize: file.size, url }, 'Upload thành công');
    return NextResponse.json({ url });
  } catch (err) {
    log.error({ err, userId, fileType: type.mime }, 'Upload thất bại');
    return NextResponse.json({ error: 'Lỗi server khi lưu file' }, { status: 500 });
  }
}
