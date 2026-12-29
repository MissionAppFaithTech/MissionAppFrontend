import type { Metadata } from 'next';
import LandingPage from '@/components/landing/LandingPage';
import VisitorBottomNav from '@/components/layout/VisitorBottomNav';
import JsonLd from '@/components/seo/JsonLd';
import { getSiteUrl, siteConfig } from '@/lib/site';

export const metadata: Metadata = {
  title: {
    absolute: `${siteConfig.name} — Campanhas missionárias recorrentes para sua igreja`,
  },
  description: siteConfig.description,
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: `${siteConfig.name} — Campanhas missionárias recorrentes para sua igreja`,
    description: siteConfig.description,
    url: '/',
  },
};

function LandingJsonLd() {
  const siteUrl = getSiteUrl();
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: siteConfig.name,
        url: siteUrl,
        description: siteConfig.description,
        inLanguage: 'pt-BR',
      },
      {
        '@type': 'Organization',
        name: siteConfig.name,
        url: siteUrl,
        logo: `${siteUrl}/logos/logo_light.PNG`,
        description: siteConfig.description,
      },
    ],
  };

  return <JsonLd data={data} />;
}

export default function Home() {
  return (
    <>
      <LandingJsonLd />
      <LandingPage />
      <VisitorBottomNav />
    </>
  );
}
