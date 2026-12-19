import type { Metadata } from 'next';
import { Suspense } from 'react';
import PageLoadingFallback from '@/components/common/PageLoadingFallback';
import LoginPageContent from './LoginPageContent';

export const metadata: Metadata = {
  title: 'Entrar',
  description: 'Acesse sua conta no Mission App para acompanhar missões, oração e apoio.',
  alternates: { canonical: '/login' },
  robots: { index: true, follow: true },
};

function LoginFallback() {
  return <PageLoadingFallback label="Carregando página de login" />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginPageContent />
    </Suspense>
  );
}
