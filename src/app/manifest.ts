import { MetadataRoute } from 'next';
import { BRAND_BLUE, BRAND_LOGO_VERSION } from '@/lib/brand';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lenote',
    short_name: 'Lenote',
    description: 'Lenote — Nền tảng học tập công nghệ tinh tế — System Design, AI/ML, DevOps, Frontend, Backend.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: BRAND_BLUE,
    icons: [
      { src: `/icon-192.png?v=${BRAND_LOGO_VERSION}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `/icon-512.png?v=${BRAND_LOGO_VERSION}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `/icon-maskable-512.png?v=${BRAND_LOGO_VERSION}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
