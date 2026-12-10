import type { Metadata } from 'next';
import { NOTES_DESCRIPTION, NOTES_FAQ, NOTES_KEYWORDS, NOTES_PRICES, NOTES_TITLE } from './content';
import NotesLanding, { type LandingLinks } from './NotesLanding';
import { SITE_NAME, SITE_URL, ogCardUrl } from '@/lib/seo';

/*
 * Sổ note's landing page, shown at two addresses: lenote.dev/ghi-chu (the one search engines are given, on the
 * site's own domain) and the home of notes.lenote.dev to a visitor who is not signed in. Both name the first as canonical.
 */

export const NOTES_LANDING_PATH = '/ghi-chu';
export const notesLandingUrl = () => `${SITE_URL.replace(/\/+$/, '')}${NOTES_LANDING_PATH}`;

export const notesLandingMetadata = (): Metadata => {
  const url = notesLandingUrl();
  return {
    title: { absolute: NOTES_TITLE },
    description: NOTES_DESCRIPTION,
    keywords: NOTES_KEYWORDS,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website', url, siteName: SITE_NAME, locale: 'vi_VN', title: NOTES_TITLE, description: NOTES_DESCRIPTION,
      images: [{ url: ogCardUrl({ title: 'Sổ note: ghi chú & bảng dán note', topic: 'Sổ note', desc: 'Sticky note, Kanban, lịch. Miễn phí.' }), width: 1200, height: 630 }],
    },
    twitter: { card: 'summary_large_image', title: NOTES_TITLE, description: NOTES_DESCRIPTION },
  };
};

export default function WelcomePage({ links }: { links: LandingLinks }) {
  const url = notesLandingUrl();
  const jsonLd = [
    {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Sổ note', url, applicationCategory: 'ProductivityApplication',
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
