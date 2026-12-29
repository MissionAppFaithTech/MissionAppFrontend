'use client';

import { useRouter } from 'next/navigation';
import AccessCredentialsStep from '@/forms/register/shared/AccessCredentialsStep';
import { useSupporterRegisterWizard } from '@/components/register/supporters/SupporterRegisterWizardContext';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import type { AccessCredentialsValues } from '@/forms/register/types';

export default function SupportersStep2() {
  const router = useRouter();
  const { formData, completeStep2, goBack } = useSupporterRegisterWizard();

  const signUp = async (values: AccessCredentialsValues) => {
    await completeStep2(values);
    // The header and the guards were drawn for a visitor (ADR-0005).
    if (useSupporterRegisterStore.getState().step === 3) router.refresh();
  };

  return (
    <AccessCredentialsStep
      defaultValues={formData}
      onSubmit={signUp}
      onBack={goBack}
      submitLabel="Finalizar cadastro"
      progress={{ step: 2, total: 2 }}
      signsIn
    />
  );
}
