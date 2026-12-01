import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { storePrivateFile } from '@/lib/private-files';
import { FILE_MAX_BYTES, MAX_FILES } from '@/features/shop/lib/product';

export const runtime = 'nodejs';

const log = logger.child({ module: 'api/shop/files' });

/** Archives, documents and plain sources a product may ship as. Extension is taken from the name. */
const EXTENSIONS = new Set(['zip', 'tar', 'gz', 'tgz', '7z', 'rar', 'pdf', 'md', 'txt', 'json', 'yaml', 'yml', 'py', 'js', 'ts', 'dll', 'rvt', 'rfa', 'dyn', 'lsp', 'dwg', 'xlsx', 'docx']);

/** Upload one file to a product the current user sells (multipart: productId, file). */
export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const form = await req.formData();
  const productId = String(form.get('productId') ?? '');
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Không có file' }, { status: 400 });

  const [user, product] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { canSell: true, status: true } }),
    db.product.findUnique({ where: { id: productId }, select: { sellerId: true, slug: true, _count: { select: { files: { where: { removedAt: null } } } } } }),
  ]);
  if (!user?.canSell || user.status !== 'ACTIVE') return NextResponse.json({ error: 'Tài khoản chưa được cấp quyền bán sản phẩm' }, { status: 403 });
  if (!product || product.sellerId !== userId) return NextResponse.json({ error: 'Không tìm thấy sản phẩm' }, { status: 404 });
  if (product._count.files >= MAX_FILES) return NextResponse.json({ error: `Tối đa ${MAX_FILES} file mỗi sản phẩm` }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: 'File rỗng' }, { status: 400 });
  if (file.size > FILE_MAX_BYTES) return NextResponse.json({ error: `File quá lớn (tối đa ${FILE_MAX_BYTES / 1024 / 1024}MB)` }, { status: 400 });

  const name = file.name.replace(/[\r\n/\\]/g, '').slice(0, 150) || 'file';
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if (!EXTENSIONS.has(ext)) return NextResponse.json({ error: `Định dạng .${ext || '?'} chưa được hỗ trợ` }, { status: 400 });

  try {
    // Stored with a generic type: downloads are always served as attachments.
    const url = await storePrivateFile(Buffer.from(await file.arrayBuffer()), 'products', ext, 'application/octet-stream');
    const created = await db.productFile.create({ data: { productId, name, url, size: file.size }, select: { id: true, name: true, size: true } });
    log.info({ userId, productId, size: file.size }, 'Product file uploaded');
    revalidatePath(`/shop/${product.slug}`);
    return NextResponse.json(created);
  } catch (err) {
    log.error({ err, userId, productId }, 'Product file upload failed');
    return NextResponse.json({ error: 'Lỗi server khi lưu file' }, { status: 500 });
  }
}
