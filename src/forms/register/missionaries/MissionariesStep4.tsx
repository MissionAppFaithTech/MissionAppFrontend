'use client';

import { MissionaryRegistrationDone } from '@/forms/register/shared/RegistrationDone';
import { useMissionaryRegisterWizard } from '@/components/register/missionaries/MissionaryRegisterWizardContext';

export default function MissionariesStep4() {
  const { formData } = useMissionaryRegisterWizard();

  return <MissionaryRegistrationDone email={formData.email} />;
}
