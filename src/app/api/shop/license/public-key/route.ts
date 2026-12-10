import { NextResponse } from 'next/server';
import { licensePublicKey } from '@/features/shop/server/license';

export const runtime = 'nodejs';

/** Lenote's license public key (PEM). Products should ship it built in, not fetch it at run time. */
export function GET() {
  const pem = licensePublicKey();
  if (!pem) return NextResponse.json({ error: 'Máy chủ chưa cấu hình khoá ký bản quyền' }, { status: 404 });
  return new NextResponse(pem, { headers: { 'Content-Type': 'application/x-pem-file', 'Cache-Control': 'public, max-age=3600' } });
}
