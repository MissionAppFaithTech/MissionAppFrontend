'use client';

import { useRouter } from 'next/navigation';
import ProfileAboutEditSection from '@/components/profile/ProfileAboutEditSection';
import { useOwnerProfile } from '@/components/profile/OwnerProfileProvider';
import { saveProfileAbout } from '@/services/profileSave.service';
import { useFeedbackStore } from '@/stores/feedbackStore';

const ABOUT_HREF = '/profile/about';

export default function ProfileSobreEditContent() {
  const router = useRouter();
  const { about } = useOwnerProfile();
  const notify = useFeedbackStore((state) => state.notify);

  return (
    <ProfileAboutEditSection
      data={about}
      onSave={saveProfileAbout}
      onDone={(saved) => {
        notify(
          saved ? 'Sobre atualizado com sucesso.' : 'Nenhuma alteração para salvar.',
          saved ? 'success' : 'info'
        );
        router.push(ABOUT_HREF);
        // Brings the saved data; after leaving, or the navigation would discard it.
        if (saved) router.refresh();
      }}
      backHref={ABOUT_HREF}
      onDiscard={() => notify('Alterações descartadas.', 'info')}
    />
  );
}
