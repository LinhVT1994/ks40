import type { Metadata } from 'next';
import { NOTES_DESCRIPTION, NOTES_FAQ, NOTES_KEYWORDS, NOTES_PRICES, NOTES_TITLE } from './content';
import NotesLanding, { type LandingLinks } from './NotesLanding';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';

import { notesOrigin } from '../host';

/*
 * Sổ note's landing page, shown at two addresses: the home of notes.lenote.dev to a visitor who is not signed in, and
 * lenote.dev/ghi-chu. Sổ note is a site of its own to search engines: both name the notes host's home as canonical,
 * which its own sitemap lists and its WebSite data names. Without a notes host, lenote.dev/ghi-chu is the page.
 */

export const NOTES_LANDING_PATH = '/ghi-chu';
export const NOTES_SITE_NAME = 'Sổ note';
export const notesLandingUrl = (origin = notesOrigin()) => (origin ? `${origin}/` : `${SITE_URL.replace(/\/+$/, '')}${NOTES_LANDING_PATH}`);

export const notesLandingMetadata = (): Metadata => {
  const url = notesLandingUrl();
  return {
    title: { absolute: NOTES_TITLE },
    applicationName: NOTES_SITE_NAME,
    appleWebApp: { title: NOTES_SITE_NAME },
    description: NOTES_DESCRIPTION,
    keywords: NOTES_KEYWORDS,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website', url, siteName: NOTES_SITE_NAME, locale: 'vi_VN', title: NOTES_TITLE, description: NOTES_DESCRIPTION,
      images: [{ url: ogCardUrl({ title: 'Sổ note: ghi chú & bảng dán note', topic: 'Sổ note', desc: 'Sticky note, Kanban, lịch. Miễn phí.' }), width: 1200, height: 630 }],
    },
    twitter: { card: 'summary_large_image', title: NOTES_TITLE, description: NOTES_DESCRIPTION },
  };
};

export default function WelcomePage({ links }: { links: LandingLinks }) {
  const url = notesLandingUrl();
  const jsonLd = [
    // Google's site name for the notes host: "Sổ note" (only where it is a site of its own).
    ...(notesOrigin() ? [{
      '@context': 'https://schema.org', '@type': 'WebSite', name: NOTES_SITE_NAME, alternateName: ['Sổ note Lenote', new URL(url).host], url, inLanguage: 'vi',
      publisher: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` },
    }] : []),
    {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: NOTES_SITE_NAME, url, applicationCategory: 'ProductivityApplication',
      operatingSystem: 'Web', inLanguage: 'vi', description: NOTES_DESCRIPTION,
      publisher: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` },
      offers: [
        { '@type': 'Offer', name: 'Miễn phí', price: 0, priceCurrency: 'VND' },
        { '@type': 'Offer', name: 'Premium (tháng)', price: NOTES_PRICES.month, priceCurrency: 'VND' },
        { '@type': 'Offer', name: 'Premium (năm)', price: NOTES_PRICES.year, priceCurrency: 'VND' },
      ],
    },
    {
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: NOTES_FAQ.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <NotesLanding links={links} />
    </>
  );
}
