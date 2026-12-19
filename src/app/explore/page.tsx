import type { Metadata } from 'next';
import { Suspense } from 'react';
import PageLoadingFallback from '@/components/common/PageLoadingFallback';
import NavigationPageContent from './NavigationPageContent';

export const metadata: Metadata = {
  title: 'Navegação e Descoberta | Mission App',
  description:
    'Explore o trabalho missionário pelo mundo. Encontre missionários, conheça projetos de impacto e participe de campanhas oficiais.',
  alternates: { canonical: '/explore' },
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Navegação e Descoberta | Mission App',
    description:
      'Explore causas, conheça missionários em campo e acompanhe projetos de impacto com transparência.',
    url: '/explore',
  },
};

function NavigationFallback() {
  return <PageLoadingFallback label="Carregando página de navegação" />;
}

export default function NavigationPage() {
  return (
    <Suspense fallback={<NavigationFallback />}>
      <NavigationPageContent />
    </Suspense>
  );
}
