import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@/app/globals.css';
import { Atkinson_Hyperlegible, DM_Sans } from 'next/font/google';
import { Providers } from '@/app/providers';
import JsonLd, { generateOrganizationAndWebsiteSchema } from '@/components/seo/JsonLd';
import SkipToContent from '@/components/common/SkipToContent';
import { getSiteUrl, siteConfig } from '@/lib/site';
import type { SessionSnapshot } from '@/lib/auth/session';
import { EARLY_INPUT_SCRIPT } from '@/lib/earlyInput';
import { EARLY_PRESS_SCRIPT } from '@/lib/earlyPress';
import { A11Y_PRE_PAINT_SCRIPT } from '@/stores/a11yPreferencesStore';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
});

/** Opt-in readable font (accessibility preferences); only downloaded when used. */
const atkinson = Atkinson_Hyperlegible({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-readable',
  preload: false,
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${siteConfig.name} — Campanhas Missionárias Recorrentes`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: [
    'missão',
    'missionários',
    'apoiadores',
    'sustento missionário',
    'oração',
    'pedidos de oração',
    'projetos sociais',
    'missões transculturais',
    'FaithTech',
    'Mission App',
    'doação para missões',
    'igreja',
  ],
  authors: [{ name: 'FaithTech', url: 'https://github.com/MissionAppFaithTech' }],
  creator: 'FaithTech',
  publisher: siteConfig.name,
  category: 'Community & Faith',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  icons: {
    icon: '/logos/favicon_mission.png',
    shortcut: '/logos/favicon_mission.png',
    apple: '/logos/favicon_mission.png',
  },
  openGraph: {
    type: 'website',
    locale: siteConfig.locale,
    url: siteUrl,
    siteName: siteConfig.name,
    title: `${siteConfig.name} — Campanhas Missionárias Recorrentes`,
    description: siteConfig.description,
    images: [
      {
        url: siteConfig.ogImage,
        width: 1200,
        height: 630,
        alt: `${siteConfig.name} — campanhas missionárias recorrentes`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteConfig.name} — Campanhas Missionárias Recorrentes`,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
  },
  alternates: {
    canonical: '/',
    languages: {
      'pt-BR': '/',
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F9FC' },
    { media: '(prefers-color-scheme: dark)', color: '#081C3A' },
  ],
  width: 'device-width',
  initialScale: 1,
};

type RootDocumentProps = {
  children: ReactNode;
  session: Promise<SessionSnapshot>;
  /** This visit's one-time code; a page built in advance has none (ADR-0011). */
  nonce?: string;
};

/** The document shared by the two root layouts, `(live)` and `(prepared)`. */
export default function RootDocument({ children, session, nonce }: RootDocumentProps) {
  const orgWebsiteSchema = generateOrganizationAndWebsiteSchema();

  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${dmSans.variable} ${atkinson.variable}`}
    >
      <head>
        {/* Applies saved accessibility preferences before first paint (no flash). The browser
            hides the code from the page, so hydration always finds it different. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          // eslint-disable-next-line react/no-danger -- a constant of ours, nothing is added to it
          dangerouslySetInnerHTML={{ __html: A11Y_PRE_PAINT_SCRIPT }}
        />
        {/* Keeps what is typed in a form before the page finishes loading. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          // eslint-disable-next-line react/no-danger -- a constant of ours, nothing is added to it
          dangerouslySetInnerHTML={{ __html: EARLY_INPUT_SCRIPT }}
        />
        {/* Keeps a press on a button made before the page finishes loading. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          // eslint-disable-next-line react/no-danger -- a constant of ours, nothing is added to it
          dangerouslySetInnerHTML={{ __html: EARLY_PRESS_SCRIPT }}
        />
        <JsonLd data={orgWebsiteSchema} />
      </head>
      <body className={dmSans.className}>
        {/* The session promise is never awaited here: each consumer reads it inside its own
            <Suspense> boundary (ADR-0005). */}
        <Providers session={session} nonce={nonce}>
          <SkipToContent />
          {children}
        </Providers>
      </body>
    </html>
  );
}
