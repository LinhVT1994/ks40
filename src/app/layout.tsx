import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Inter, Dancing_Script, Newsreader, Literata } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import SessionProvider from "@/components/SessionProvider";
import JsonLd from "@/components/shared/JsonLd";
import MaterialIconsCss from "@/components/MaterialIconsCss";
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION, SITE_KEYWORDS } from "@/lib/seo";
import { auth } from "@/auth";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
});

// Editorial type: Newsreader for headlines, Literata for long reading. Both cover Vietnamese.
const newsreader = Newsreader({
  subsets: ["latin", "vietnamese"],
  variable: "--font-newsreader",
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const literata = Literata({
  subsets: ["latin", "vietnamese"],
  variable: "--font-literata",
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const dancingScript = Dancing_Script({
  subsets: ["latin"],
  variable: "--font-signature",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default:  `${SITE_NAME} — Nền tảng học tập công nghệ tinh tế`,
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
    title:       `${SITE_NAME} — Lan tỏa tri thức và giá trị mỗi ngày`,
    description: SITE_DESCRIPTION,
    images: [{ 
      url: `/og?title=${encodeURIComponent(SITE_NAME)}&topic=${encodeURIComponent('Knowledge Platform')}&color=${encodeURIComponent('#6366f1')}`, 
      width: 1200, 
      height: 630, 
      alt: SITE_NAME 
    }],
  },
  twitter: {
    card:        'summary_large_image',
    title:       `${SITE_NAME} — Lan tỏa tri thức và giá trị mỗi ngày`,
    description: SITE_DESCRIPTION,
    images:      [`/og?title=${encodeURIComponent(SITE_NAME)}&topic=${encodeURIComponent('Knowledge Platform')}&color=${encodeURIComponent('#6366f1')}`],
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple:    { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
  },
  other: {
    "google-adsense-account": "ca-pub-9196783506195067",
  },
};

export const viewport: Viewport = {
  themeColor:   '#faf9f5',
  width:        'device-width',
  initialScale: 1,
};

import GlobalTimer from "@/components/shared/GlobalTimer";
import ProductivityHub from "@/components/shared/ProductivityHub";
import { NotesProvider } from "@/context/NotesContext";
import GlobalNotesSidebar from "@/components/shared/GlobalNotesSidebar";
import GlobalScratchpad from "@/components/shared/GlobalScratchpad";
import { Suspense } from "react";

import { Toaster } from "sonner";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  return (
    <html lang="vi" suppressHydrationWarning className={`${inter.variable} ${newsreader.variable} ${literata.variable} ${dancingScript.variable}`}>
      <body className={`font-sans antialiased min-h-screen flex flex-col relative bg-background-light dark:bg-background-dark text-zinc-800 dark:text-white transition-colors duration-300 overflow-x-hidden`}>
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
        <JsonLd data={[
          {
            '@context': 'https://schema.org',
            '@type':    'Organization',
            name:       SITE_NAME,
            url:        SITE_URL,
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
            'url': SITE_URL,
            'name': SITE_NAME,
            'potentialAction': {
              '@type': 'SearchAction',
              'target': `${SITE_URL}/search?q={search_term_string}`,
              'query-input': 'required name=search_term_string'
            }
          }
        ]} />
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
