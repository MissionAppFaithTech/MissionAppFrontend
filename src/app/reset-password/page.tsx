import type { Metadata } from 'next';
import { Suspense } from 'react';
import PageLoadingFallback from '@/components/common/PageLoadingFallback';
import ResetPasswordPageContent from './ResetPasswordPageContent';

export const metadata: Metadata = {
  title: 'Redefinir senha',
  description: 'Defina uma nova senha para sua conta no Mission App.',
  alternates: { canonical: '/reset-password' },
  robots: { index: false, follow: false },
};

function ResetPasswordFallback() {
  return <PageLoadingFallback label="Carregando redefinição de senha" />;
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordFallback />}>
      <ResetPasswordPageContent />
    </Suspense>
  );
}
