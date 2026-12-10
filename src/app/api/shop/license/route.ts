import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { logger } from '@/lib/logger';
import { allowApiRequest } from '@/lib/rate-limit';
import { viewerFromToken } from '@/features/mcp/server/auth';
import { checkLicense } from '@/features/shop/server/license';
import { parseDevice } from '@/features/shop/lib/license';
import { SITE_URL } from '@/lib/seo';

export const runtime = 'nodejs';

const log = logger.child({ module: 'api/shop/license' });
const NO_STORE = { 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });

/**
 * Does the caller own a product? For products that run outside Lenote (AutoCAD MCP...).
 * GET /api/shop/license?product=<slug>[&device=<machine id>]
 * Authorization: Bearer <Lenote API key or OAuth token> (a signed-in browser session also works).
 * Owners, and members trying a product that offers a trial (started on their first call), get a signed
 * license that works offline until expiresAt; see src/features/shop/lib/license.ts and public/docs/product-license.md.
 */
export async function GET(req: NextRequest) {
  const bearer = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const userId = bearer ? (await viewerFromToken(bearer))?.id : (await auth())?.user?.id;
  if (!userId) {
    return json({ error: 'Chưa đăng nhập hoặc token không hợp lệ' }, 401, { 'WWW-Authenticate': 'Bearer realm="lenote"' });
  }
  if (!(await allowApiRequest('license', userId, 120, 15 * 60_000))) {
    return json({ error: 'Quá nhiều yêu cầu, thử lại sau ít phút' }, 429, { 'Retry-After': '900' });
  }

  const slug = req.nextUrl.searchParams.get('product')?.trim().toLowerCase();
  if (!slug || slug.length > 200) return json({ error: 'Thiếu tham số product (slug sản phẩm)' }, 400);
  const device = parseDevice(req.nextUrl.searchParams.get('device'));
  if (device === null) return json({ error: 'device không hợp lệ (tối đa 128 ký tự: chữ, số, . _ : -)' }, 400);

  try {
    const r = await checkLicense(userId, slug, device);
    if (!r.found) return json({ error: 'Không tìm thấy sản phẩm' }, 404);
    return json({ ...r, buyUrl: `${SITE_URL}${r.buyUrl}` });
  } catch (err) {
    log.error({ err, userId, slug }, 'License check failed');
    return json({ error: 'Lỗi server khi kiểm tra bản quyền' }, 500);
  }
}
