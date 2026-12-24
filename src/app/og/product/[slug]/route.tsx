import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '@/lib/db';
import { loadArticleImage, loadProfileAvatar } from '@/lib/profile-og-avatar';
import { getCategoryLookup } from '@/features/shop/server/categories';
import { cardPrice } from '@/features/shop/components/ProductCard';
import ProductShareCard from '@/components/shared/ProductShareCard';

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
  // Products on sale only; everything shown comes from the database, never the URL.
  const product = await db.product.findFirst({
    where: { slug, status: 'PUBLISHED', seller: { status: 'ACTIVE', canSell: true } },
    select: { title: true, summary: true, category: true, price: true, fullPrice: true, trialDays: true, coverImage: true, seller: { select: { name: true, image: true } } },
  });
  if (!product) return new Response(null, { status: 404 });

  const [[regular, medium, semibold], picture, sellerAvatar, category] = await Promise.all([
    loadFonts(),
    loadArticleImage(product.coverImage, 1088, 680),
    loadProfileAvatar(product.seller.image),
    getCategoryLookup(),
  ]);

  return new ImageResponse(
    <ProductShareCard
      product={{ title: product.title, summary: product.summary, category: category(product.category).label, price: cardPrice(product), trialDays: product.trialDays, seller: product.seller }}
      picture={picture} sellerAvatar={sellerAvatar} />,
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
