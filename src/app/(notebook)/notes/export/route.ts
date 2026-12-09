import { auth } from '@/auth';
import { SITE_URL } from '@/lib/seo';
import { getNotebook } from '@/features/notes/server';
import { notebookMarkdown } from '@/features/notes/markdown';

/** The member's whole notebook as a Markdown file to keep. */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return new Response('Đăng nhập để tải sổ note.', { status: 401 });
  const items = await getNotebook(userId);
  const md = notebookMarkdown(items, { site: SITE_URL, owner: session.user?.name });
  const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  return new Response(md, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="so-note-${day}.md"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
