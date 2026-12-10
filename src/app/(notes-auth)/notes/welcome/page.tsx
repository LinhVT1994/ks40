import type { Metadata } from 'next';
import { auth } from '@/auth';
import { notesHref, notesOrigin } from '@/features/notes/host';
import { notesLinks, signinHref } from '@/features/notes/links';
import NotesLanding from '@/features/notes/landing/NotesLanding';
import { NOTES_DESCRIPTION, NOTES_FAQ, NOTES_KEYWORDS, NOTES_PRICES, NOTES_TITLE } from '@/features/notes/landing/content';
import { SITE_URL, ogCardUrl } from '@/lib/seo';

/*
 * Sổ note's landing page. On notes.lenote.dev it is the home page of a visitor who is not signed in (next.config's
 * notesHostRewrites send "/" here without a session cookie), and the one page of the notes host search engines see.
 */

/** Where the landing page lives for search engines: the notes host's home, or /notes/welcome on the site without one. */
const home = () => (notesOrigin() ? `${notesOrigin()}/` : `${SITE_URL}/notes/welcome`);

export const metadata: Metadata = {
  title: { absolute: NOTES_TITLE },
  description: NOTES_DESCRIPTION,
  keywords: NOTES_KEYWORDS,
  alternates: { canonical: home() },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website', url: home(), siteName: 'Sổ note · Lenote', locale: 'vi_VN', title: NOTES_TITLE, description: NOTES_DESCRIPTION,
    images: [{ url: ogCardUrl({ title: 'Sổ note: ghi chú & bảng dán note', topic: 'Sổ note', desc: 'Sticky note, Kanban, lịch. Miễn phí.' }), width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', title: NOTES_TITLE, description: NOTES_DESCRIPTION },
};

export default async function NotesWelcome() {
  const [session, links, login] = await Promise.all([auth(), notesLinks(), signinHref('/')]);
  const signedIn = !!session?.user?.id;
  const url = home();
  const jsonLd = [
    {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Sổ note', url, applicationCategory: 'ProductivityApplication',
      operatingSystem: 'Web', inLanguage: 'vi', description: NOTES_DESCRIPTION,
      publisher: { '@type': 'Organization', name: 'Lenote', url: SITE_URL },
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
      <NotesLanding links={{
        signedIn, login, site: links.site,
        start: notesHref(links.base, signedIn ? '/' : '/welcome'),
        board: notesHref(links.base, '/board'),
        premium: notesHref(links.base, '/premium'),
      }} />
    </>
  );
}
