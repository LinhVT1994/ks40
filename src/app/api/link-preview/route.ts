import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { fetchLinkCard, previewableUrl } from '@/lib/link-preview';
import { logger } from '@/lib/logger';
import { allowApiRequest } from '@/lib/rate-limit';

const log = logger.child({ module: 'api/link-preview' });

/** A link card's title, description and image, for the article editors. Admins and writers (canWrite) only. */
export async function POST(req: NextRequest) {
  const session = await auth();
  const user = session?.user?.id
    ? await db.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, canWrite: true } })
    : null;
  if (!user || (user.role !== 'ADMIN' && !user.canWrite)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null) as { url?: unknown } | null;
  const url = typeof body?.url === 'string' && body.url.length <= 2000 ? previewableUrl(body.url.trim()) : null;
  if (!url) return NextResponse.json({ error: 'Link không hợp lệ.' }, { status: 400 });
  if (!await allowApiRequest('link-preview', user.id, 40, 10 * 60_000)) {
    return NextResponse.json({ error: 'Bạn thêm link hơi nhanh, chờ vài phút nhé.' }, { status: 429 });
  }

  try {
    return NextResponse.json({ card: await fetchLinkCard(url), found: true });
  } catch (err) {
    // Many sites refuse robots: the writer still gets a card, and fills in the rest.
    log.info({ host: url.hostname, reason: err instanceof Error ? err.message : String(err) }, 'Link preview unavailable');
    return NextResponse.json({ card: { url: url.href, title: url.hostname.replace(/^www\./, '') }, found: false });
  }
}
