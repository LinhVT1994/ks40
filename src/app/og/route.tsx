import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cardText } from '@/lib/profile-og';
import PageShareCard from '@/components/shared/PageShareCard';

export const runtime = 'nodejs';

let fonts: Promise<Buffer[]> | undefined;
function loadFonts() {
  return fonts ??= Promise.all(['Regular', 'Medium', 'SemiBold'].map(w =>
    readFile(path.join(process.cwd(), `src/assets/fonts/BeVietnamPro-${w}.ttf`)),
  )).catch(error => { fonts = undefined; throw error; });
}

/** Generic share card. Text comes from the query string, so every field is trimmed to a fixed length. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const pick = (key: string, max: number) => { const v = q.get(key); return v ? cardText(v, '', max) || undefined : undefined; };
  const [regular, medium, semibold] = await loadFonts();

  return new ImageResponse(
    <PageShareCard title={pick('title', 90) ?? 'Lenote.dev'} kicker={pick('topic', 40)} description={pick('desc', 82)} author={pick('author', 40)} />,
    {
      width: 1200, height: 630,
      fonts: [
        { name: 'BeVietnam', data: regular, weight: 400, style: 'normal' },
        { name: 'BeVietnam', data: medium, weight: 500, style: 'normal' },
        { name: 'BeVietnam', data: semibold, weight: 600, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400', 'X-Content-Type-Options': 'nosniff' },
    },
  );
}
