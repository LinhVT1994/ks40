import type { Metadata } from 'next';
import EmbedEditor from '@/features/mcp/components/EmbedEditor';

/**
 * Lenote's own editor, opened inside Claude (the MCP view's "Sửa ngay tại đây"). The page holds no
 * data: the client reads the short-lived editor token from the URL fragment (#t=…, never sent to the
 * server or kept in logs) and loads and saves the draft through /api/embed/editor/[id].
 */
export const metadata: Metadata = {
  title: 'Trình soạn bài',
  robots: { index: false, follow: false },
};

export default async function EmbedEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EmbedEditor id={id} />;
}
