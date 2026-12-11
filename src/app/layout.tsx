import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Inter, Dancing_Script, Patrick_Hand, Pangolin, Mali, VT323 } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import SessionProvider from "@/components/SessionProvider";
import JsonLd from "@/components/shared/JsonLd";
import MaterialIconsCss from "@/components/MaterialIconsCss";
import { SITE_URL, SITE_NAME, SITE_ALTERNATE_NAME, SITE_DESCRIPTION, SITE_TAGLINE, SITE_KEYWORDS, ogCardUrl } from "@/lib/seo";
import { auth } from "@/auth";
import { BRAND_LOGO_VERSION, FAVICON_VERSION } from '@/lib/brand';
import { NOTE_STYLE_BOOT } from '@/features/notes/styleList';
import { isNotesHost } from '@/features/notes/host';
import { headers } from 'next/headers';
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
});

const dancingScript = Dancing_Script({
  subsets: ["latin"],
  variable: "--font-signature",
  weight: ["400", "500", "600", "700"],
});

// The hand notes are written in: sticky notes, margin notes and the notebook. Fetched only where a note shows.
const handFont = Patrick_Hand({
  subsets: ["latin", "vietnamese"],
  variable: "--font-hand",
  weight: "400",
  preload: false,
});
// Hands for some of the note looks (styleList.ts): a doodle, a round cute one and pixels. Fetched only when a look uses one.
const doodleFont = Pangolin({ subsets: ["latin", "vietnamese"], variable: "--font-doodle", weight: "400", preload: false });
const cuteFont = Mali({ subsets: ["latin", "vietnamese"], variable: "--font-cute", weight: ["400", "600"], preload: false });
const pixelFont = VT323({ subsets: ["latin", "vietnamese"], variable: "--font-pixel", weight: "400", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  appleWebApp: { title: SITE_NAME },
  title: {
    default:  `${SITE_NAME} — ${SITE_TAGLINE}`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords:    SITE_KEYWORDS,
  authors:     [{ name: SITE_NAME }],
  creator:     SITE_NAME,
  publisher:   SITE_NAME,
  openGraph: {
    type:        'website',
    locale:      'vi_VN',
    url:         SITE_URL,
    siteName:    SITE_NAME,
    title:       `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: [{ 
      url: ogCardUrl({ title: SITE_TAGLINE, desc: 'Bài viết, thuật ngữ và công cụ cho kỹ sư.' }), 
      width: 1200, 
      height: 630, 
      alt: SITE_NAME 
    }],
  },
  twitter: {
    card:        'summary_large_image',
    title:       `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images:      [ogCardUrl({ title: SITE_TAGLINE, desc: 'Bài viết, thuật ngữ và công cụ cho kỹ sư.' })],
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  icons: {
    // The favicons (scripts/generate-brand-assets.ts): square, at multiples of 48px as Google Search asks, plus the
    // SVG. favicon.ico (16/32/48) is linked by Next from src/app/favicon.ico. The app icons are in manifest.ts.
    icon: [
      { url: `/icon.svg?v=${FAVICON_VERSION}`, type: 'image/svg+xml' },
      { url: `/favicon-48.png?v=${FAVICON_VERSION}`, sizes: '48x48', type: 'image/png' },
      { url: `/favicon-96.png?v=${FAVICON_VERSION}`, sizes: '96x96', type: 'image/png' },
    ],
    apple:    { url: `/apple-icon.png?v=${BRAND_LOGO_VERSION}`, sizes: '180x180', type: 'image/png' },
  },
  other: {
    "google-adsense-account": "ca-pub-9196783506195067",
  },
};

export const viewport: Viewport = {
  themeColor:   '#f5f5f7',
  width:        'device-width',
  initialScale: 1,
};

import GlobalTimer from "@/components/shared/GlobalTimer";
import ProductivityHub from "@/components/shared/ProductivityHub";
import { NotesProvider } from "@/context/NotesContext";
import GlobalNotesSidebar from "@/components/shared/GlobalNotesSidebar";
import GlobalScratchpad from "@/components/shared/GlobalScratchpad";
import StickyNotes from "@/features/notes/StickyNotes";
import { Suspense } from "react";

import { Toaster } from "sonner";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [session, h] = await Promise.all([auth(), headers()]);
  // notes.lenote.dev is a site of its own to Google: it names itself (WebSite on its landing page), not as Lenote.
  const ownSite = !isNotesHost(h.get('host'));
  return (
    <html lang="vi" suppressHydrationWarning className={`${inter.variable} ${dancingScript.variable} ${handFont.variable} ${doodleFont.variable} ${cuteFont.variable} ${pixelFont.variable}`}>
      <body className={`font-sans antialiased min-h-screen flex flex-col relative bg-background-light dark:bg-background-dark text-zinc-800 dark:text-white transition-colors duration-300 overflow-x-hidden`}>
        {/* The chosen look of notes, on the page before it paints. */}
        <script dangerouslySetInnerHTML={{ __html: NOTE_STYLE_BOOT }} />
        {/* Google tag (gtag.js) */}
        <Script async src="https://www.googletagmanager.com/gtag/js?id=G-5TFV08TJ3B" />
        <Script id="google-analytics">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());

            gtag('config', 'G-5TFV08TJ3B');
          `}
        </Script>

        <MaterialIconsCss />
        {ownSite && <JsonLd data={[
          {
            '@context': 'https://schema.org',
            '@type':    'Organization',
            name:       SITE_NAME,
            alternateName: SITE_ALTERNATE_NAME,
            url:        `${SITE_URL}/`,
            logo:       `${SITE_URL}/logo.png`,
            description: SITE_DESCRIPTION,
            sameAs:     ['https://github.com/lenote.dev', 'https://facebook.com/lenote.dev', 'https://youtube.com/@lenote.dev'],
            contactPoint: {
              '@type':       'ContactPoint',
              contactType:   'customer support',
              email:         'support@lenote.dev',
            }
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            // Google's site name: "Lenote" rather than the domain (developers.google.com/search/docs/appearance/site-names).
            'name': SITE_NAME,
            'alternateName': SITE_ALTERNATE_NAME,
            'url': `${SITE_URL}/`,
            'potentialAction': {
              '@type': 'SearchAction',
              'target': `${SITE_URL}/search?q={search_term_string}`,
              'query-input': 'required name=search_term_string'
            }
          }
        ]} />}
        <SessionProvider session={session}>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem={false}
          >
            <NotesProvider>
              {children}
              <Suspense fallback={null}>
                <GlobalTimer />
                <ProductivityHub />
                <GlobalNotesSidebar />
                <GlobalScratchpad />
                <StickyNotes />
              </Suspense>
            </NotesProvider>
            <Toaster
              position="top-center"
              closeButton={false}
              offset={20}
              gap={8}
              duration={3500}
              visibleToasts={3}
            />
          </ThemeProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
