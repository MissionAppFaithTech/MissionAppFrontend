import { screen, waitFor } from '@testing-library/react';
import { renderWithQuery } from '@/test/query';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileSobreEditContent from './ProfileSobreEditContent';
import { emptyProfile } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { OwnerProfileProvider } from '@/components/profile/OwnerProfileProvider';
import { saveProfileAbout } from '@/services/profileSave.service';

const push = vi.fn();
const refresh = vi.fn();
const router = { push, replace: vi.fn(), refresh, prefetch: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/profile/about/edit',
}));

vi.mock('@/services/profileSave.service', () => ({ saveProfileAbout: vi.fn() }));
vi.mock('@/services/catalog.service', () => ({
  searchCatalog: vi.fn(async () => ({ items: [], hasMore: false })),
}));

const saveAbout = vi.mocked(saveProfileAbout);
const profile = {
  ...emptyProfile,
  username: 'samuel',
  about: { ...emptyProfile.about, lifeVerse: 'João 3:16' },
};
const renderContent = () =>
  renderWithQuery(
    <OwnerProfileProvider profile={profile}>
      <ProfileSobreEditContent />
    </OwnerProfileProvider>
  );

describe('ProfileSobreEditContent', () => {
  beforeEach(() => {
    push.mockClear();
    refresh.mockClear();
    saveAbout.mockReset();
    useFeedbackStore.setState({ current: null });
  });

  it('saves once, confirms and returns to Sobre with the new data', async () => {
    const user = userEvent.setup();
    saveAbout.mockResolvedValue(undefined);
    renderContent();

    await user.type(screen.getByLabelText(/versículo para a vida/i), '!');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/profile/about'));
    expect(saveAbout).toHaveBeenCalledTimes(1);
    expect(saveAbout).toHaveBeenCalledWith({
      about: { lifeVerse: 'João 3:16!' },
      workAddress: undefined,
    });
    expect(useFeedbackStore.getState().current?.message).toBe('Sobre atualizado com sucesso.');
    // After leaving: Next discards a refresh that a navigation interrupts.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.invocationCallOrder[0]).toBeGreaterThan(push.mock.invocationCallOrder[0]);
  });

  it('"Voltar" leads to Sobre and, after discarding changes, says so in a blue toast', async () => {
    const user = userEvent.setup();
    renderContent();

    expect(screen.getByRole('link', { name: 'Voltar para o perfil' })).toHaveAttribute(
      'href',
      '/profile/about'
    );

    await user.type(screen.getByLabelText(/versículo para a vida/i), '!');
    await user.click(screen.getByRole('button', { name: 'Voltar para o perfil' }));
    await user.click(screen.getByRole('button', { name: 'Descartar e voltar' }));

    expect(push).toHaveBeenCalledWith('/profile/about');
    expect(saveAbout).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Alterações descartadas.',
      severity: 'info',
    });
    expect(saveAbout).not.toHaveBeenCalled();
  });

  it('says there is nothing to save when the form was not changed', async () => {
    const user = userEvent.setup();
    renderContent();

    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/profile/about'));
    expect(saveAbout).not.toHaveBeenCalled();
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Nenhuma alteração para salvar.',
      severity: 'info',
    });
  });
});
