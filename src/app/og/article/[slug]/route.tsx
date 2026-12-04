import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ArticleAudience, ArticleStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { loadArticleImage, loadProfileAvatar } from '@/lib/profile-og-avatar';
import ArticleShareCard from '@/components/shared/ArticleShareCard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let fonts: Promise<Buffer[]> | undefined;
function loadFonts() {
  return fonts ??= Promise.all(['Regular', 'Medium', 'SemiBold'].map(w =>
    readFile(path.join(process.cwd(), `src/assets/fonts/BeVietnamPro-${w}.ttf`)),
  )).catch(error => { fonts = undefined; throw error; });
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,200}$/i.test(slug)) return new Response(null, { status: 404 });
  // Published, non-private articles only; everything shown comes from the database, never the URL.
  const article = await db.article.findFirst({
    where: { slug, status: ArticleStatus.PUBLISHED, audience: { not: ArticleAudience.PRIVATE } },
    select: {
      title: true, summary: true, thumbnail: true, cover: true, readTime: true,
      topic: { select: { label: true } },
      author: { select: { name: true, image: true } },
    },
  });
  if (!article) return new Response(null, { status: 404 });

  const [[regular, medium, semibold], picture, authorAvatar] = await Promise.all([
    loadFonts(),
    loadArticleImage(article.thumbnail ?? article.cover, 840, 840),
    loadProfileAvatar(article.author.image),
  ]);

  return new ImageResponse(
    <ArticleShareCard
      article={{ title: article.title, summary: article.summary, topic: article.topic.label, readTime: article.readTime, author: article.author }}
      picture={picture} authorAvatar={authorAvatar} />,
    {
      width: 1200, height: 630,
      fonts: [
        { name: 'BeVietnam', data: regular, weight: 400, style: 'normal' },
        { name: 'BeVietnam', data: medium, weight: 500, style: 'normal' },
        { name: 'BeVietnam', data: semibold, weight: 600, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300', 'X-Content-Type-Options': 'nosniff' },
    },
  );
}
