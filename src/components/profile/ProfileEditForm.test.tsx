import { screen, waitFor, within } from '@testing-library/react';
import { renderWithQuery } from '@/test/query';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import ProfileEditForm, { buildPayloads } from '@/components/profile/ProfileEditForm';
import { ApiError } from '@/lib/api/client';
import { emptyProfile } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { changeProfilePicture, removeProfilePicture } from '@/services/profilePicture.service';
import { saveProfileEdits } from '@/services/profileSave.service';
import type { ProfileData } from '@/types/profile';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, prefetch: vi.fn() }),
  usePathname: () => '/profile/edit-profile',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/services/username.service', () => ({
  checkUsernameAvailability: vi.fn(async (username: string) => ({
    available: username !== 'nome_usado',
    username,
    suggestions: [],
  })),
}));

const profile: ProfileData = {
  ...emptyProfile,
  userId: 'user-1',
  missionaryId: 'missionary-1',
  username: 'samuel_missionary',
  displayName: 'Samuel Mendonça',
  roleDescription: 'Missionário na África do Sul',
  contact: {
    publicEmail: '',
    publicPhone: '',
    accountEmail: 'samuel@privado.com',
    accountPhone: '+5521987654321',
  },
};

vi.mock('@/services/profileSave.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/profileSave.service')>()),
  saveProfileEdits: vi.fn(),
}));

vi.mock('@/services/profilePicture.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/profilePicture.service')>()),
  changeProfilePicture: vi.fn(),
  removeProfilePicture: vi.fn(),
}));

const saveHeader = vi.mocked(saveProfileEdits);
const sendPhoto = vi.mocked(changeProfilePicture);
const removePhoto = vi.mocked(removeProfilePicture);
const SAVED = undefined;
const png = () => new File(['photo'], 'foto.png', { type: 'image/png' });
const toast = () => useFeedbackStore.getState().current;

describe('ProfileEditForm', () => {
  beforeEach(() => {
    push.mockClear();
    refresh.mockClear();
    saveHeader.mockReset();
    sendPhoto.mockReset();
    sendPhoto.mockResolvedValue({ url: 'https://cdn.test/new.webp' });
    removePhoto.mockReset();
    removePhoto.mockResolvedValue(undefined);
    useFeedbackStore.setState({ current: null });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it('renders the header fields with the current values and no private contact data', () => {
    renderWithQuery(<ProfileEditForm profile={profile} />);

    expect(screen.getByRole('heading', { name: /editar perfil/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/nome completo/i)).toHaveValue('Samuel Mendonça');
    expect(screen.getByLabelText(/nome de usuário/i)).toHaveValue('samuel_missionary');
    expect(screen.getByLabelText(/minibiografia/i)).toHaveValue('Missionário na África do Sul');
    expect(screen.getByText('28/70 caracteres')).toBeInTheDocument();
    // The private login e-mail is never prefilled as a public contact.
    expect(screen.getByLabelText(/^e-mail:$/i)).toHaveValue('');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      screen
        .getByRole('button', { name: /adicionar foto de perfil/i })
        .querySelector('input[type="file"]') as HTMLInputElement
    ).toBeInTheDocument();
    expect(screen.getByText(/a foto é salva assim que você confirma/i)).toBeInTheDocument();
    // One "Voltar" next to Salvar; there is no "Cancelar".
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para o perfil' })).toHaveAttribute(
      'href',
      '/profile/about'
    );
  });

  it('limits the mini-bio to 70 characters', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const bio = screen.getByLabelText(/minibiografia/i);
    await user.clear(bio);
    await user.type(bio, 'a'.repeat(80));

    expect((bio as HTMLTextAreaElement).value).toHaveLength(70);
    expect(screen.getByText('70/70 caracteres')).toBeInTheDocument();
  });

  it('fills the public e-mail from the sign-up e-mail only on explicit request', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.click(screen.getByRole('button', { name: /usar meu e-mail de cadastro/i }));

    expect(screen.getByLabelText(/^e-mail:$/i)).toHaveValue('samuel@privado.com');
  });

  it('sends only changed fields, clears an emptied bio with null and stays after success', async () => {
    const user = userEvent.setup();
    saveHeader.mockResolvedValue(SAVED);
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.clear(screen.getByLabelText(/nome completo/i));
    await user.type(screen.getByLabelText(/nome completo/i), 'Samuel M.');
    await user.clear(screen.getByLabelText(/minibiografia/i));
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(saveHeader).toHaveBeenCalledTimes(1));
    expect(saveHeader).toHaveBeenCalledWith(
      expect.objectContaining({
        header: { fullName: 'Samuel M.', biography: null },
        contacts: {},
      })
    );
    await waitFor(() =>
      expect(toast()).toMatchObject({
        message: 'Perfil atualizado com sucesso.',
        severity: 'success',
      })
    );
    // Stays on the page, with the saved values and no pending changes.
    expect(push).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/nome completo/i)).toHaveValue('Samuel M.');
    expect(screen.getAllByRole('link', { name: 'Voltar para o perfil' })).toHaveLength(1);
  });

  it('does not report success before the save resolves', async () => {
    const user = userEvent.setup();
    let resolveSave: () => void = () => {};
    saveHeader.mockReturnValue(new Promise((resolve) => (resolveSave = () => resolve(SAVED))));
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(saveHeader).toHaveBeenCalled());
    expect(toast()).toBeNull();
    expect(screen.getByRole('button', { name: 'Voltar para o perfil' })).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(toast()?.severity).toBe('success'));
    expect(push).not.toHaveBeenCalled();
  });

  it('shows a backend field error on the matching input and stays on the page', async () => {
    const user = userEvent.setup();
    saveHeader.mockRejectedValue(
      new ApiError('Revise os campos', 422, { username: 'Nome de usuário já está em uso' })
    );
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const username = screen.getByLabelText(/nome de usuário/i);
    await user.clear(username);
    await user.type(username, 'samuel_novo');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    expect(await screen.findByText('Nome de usuário já está em uso')).toBeInTheDocument();
    expect(username).toHaveAttribute('aria-invalid', 'true');
    expect(push).not.toHaveBeenCalled();
    expect(useFeedbackStore.getState().current).toBeNull();
  });

  it('shows a form-level alert when the save fails without field errors', async () => {
    const user = userEvent.setup();
    saveHeader.mockRejectedValue(new ApiError('Não foi possível salvar o perfil', 502));
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    const message = await screen.findByText('Não foi possível salvar o perfil');
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(toast()).toMatchObject({
      message: 'Não foi possível salvar o perfil',
      severity: 'error',
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('does not touch an unchanged phone even though the phone input emits the country code', async () => {
    const user = userEvent.setup();
    saveHeader.mockResolvedValue(SAVED);
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(saveHeader).toHaveBeenCalled());
    expect(saveHeader.mock.calls[0][0]!.contacts).toEqual({});
  });

  it('validates the username format like the backend', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const username = screen.getByLabelText(/nome de usuário/i);
    await user.clear(username);
    await user.type(username, 'nome com espaço');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    expect(await screen.findByText(/use apenas letras minúsculas/i)).toBeInTheDocument();
    expect(saveHeader).not.toHaveBeenCalled();
  });

  it('rejects an invalid public e-mail', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/^e-mail:$/i), 'sem-arroba');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    expect(await screen.findByText(/informe um e-mail válido/i)).toBeInTheDocument();
    expect(saveHeader).not.toHaveBeenCalled();
  });

  it('blocks save when the typed username is already taken', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const username = screen.getByLabelText(/nome de usuário/i);
    await user.clear(username);
    await user.type(username, 'nome_usado');
    // Under the field and announced by the status region (WCAG 4.1.3).
    expect(await screen.findAllByText(/este nome de usuário já está em uso/i)).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: /salvar/i }));
    expect(saveHeader).not.toHaveBeenCalled();
  });

  it('asks whether the public phone is WhatsApp only after a phone is typed', async () => {
    const user = userEvent.setup();
    saveHeader.mockResolvedValue(SAVED);
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const whatsappName = /este número é um número de whatsapp/i;
    expect(screen.queryByRole('checkbox', { name: whatsappName })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /usar meu telefone de cadastro/i }));
    const whatsapp = screen.getByRole('checkbox', { name: whatsappName });
    expect(whatsapp).not.toBeChecked();
    expect(whatsapp).toHaveAccessibleDescription(/o botão de whatsapp não aparece no seu perfil/i);

    await user.click(whatsapp);
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(saveHeader).toHaveBeenCalledTimes(1));
    expect(saveHeader).toHaveBeenCalledWith(
      expect.objectContaining({
        header: {},
        contacts: { publicPhone: '+5521987654321', publicPhoneIsWhatsapp: true },
      })
    );
  });
  it('starts with empty public contacts when the profile has none', () => {
    renderWithQuery(<ProfileEditForm profile={{ ...profile, contact: undefined }} />);

    expect(screen.getByLabelText(/^e-mail:$/i)).toHaveValue('');
  });

  it('links a missing name error to the name field', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const name = screen.getByLabelText(/nome completo/i);
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAttribute('aria-describedby', 'displayName-helper-text');
    expect(saveHeader).not.toHaveBeenCalled();
  });

  it('saves a new username once it is confirmed available', async () => {
    const user = userEvent.setup();
    saveHeader.mockResolvedValue(SAVED);
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const username = screen.getByLabelText(/nome de usuário/i);
    await user.clear(username);
    await user.type(username, 'samuel_livre');
    await waitFor(() =>
      expect(screen.queryByText('Verificando disponibilidade…')).not.toBeInTheDocument()
    );
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() =>
      expect(saveHeader).toHaveBeenCalledWith(
        expect.objectContaining({ header: { username: 'samuel_livre' } })
      )
    );
  });

  it('shows the API message when its field errors match no input', async () => {
    const user = userEvent.setup();
    saveHeader.mockRejectedValue(
      new ApiError('Algo deu errado no servidor', 422, { unknownField: 'Campo desconhecido.' })
    );
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    const message = await screen.findByText('Algo deu errado no servidor');
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByText('Campo desconhecido.')).not.toBeInTheDocument();
  });

  it('falls back to a generic message when the save fails without an error', async () => {
    const user = userEvent.setup();
    saveHeader.mockRejectedValue('offline');
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    const message = await screen.findByText('Não foi possível salvar o perfil.');
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(toast()).toMatchObject({
      message: 'Não foi possível salvar o perfil.',
      severity: 'error',
    });
  });
});

describe('ProfileEditForm – photo and Voltar', () => {
  beforeEach(() => {
    push.mockClear();
    refresh.mockClear();
    saveHeader.mockReset();
    sendPhoto.mockReset();
    sendPhoto.mockResolvedValue({ url: 'https://cdn.test/new.webp' });
    removePhoto.mockReset();
    removePhoto.mockResolvedValue(undefined);
    useFeedbackStore.setState({ current: null });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  const withPhoto = { ...profile, avatarUrl: 'https://cdn.test/old.webp' };
  const avatar = () => screen.queryByRole('img', { name: /foto de perfil de/i });

  it('saves a confirmed photo right away, without "Salvar", and stays', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    const file = png();
    await user.upload(
      screen
        .getByRole('button', { name: /adicionar foto de perfil/i })
        .querySelector('input[type="file"]') as HTMLInputElement,
      file
    );
    expect(sendPhoto).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Usar esta foto' }));

    await waitFor(() =>
      expect(toast()).toMatchObject({
        message: 'Foto de perfil adicionada com sucesso.',
        severity: 'success',
      })
    );
    expect(sendPhoto).toHaveBeenCalledWith(expect.objectContaining({ file }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(avatar()).toHaveAttribute('src', 'https://cdn.test/new.webp');
    expect(saveHeader).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('removes the photo right away once confirmed, without "Salvar"', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={withPhoto} />);

    await user.click(screen.getByRole('button', { name: 'Remover foto' }));
    expect(removePhoto).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover foto' })
    );

    await waitFor(() =>
      expect(toast()).toMatchObject({
        message: 'Foto de perfil removida com sucesso.',
        severity: 'success',
      })
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(avatar()).not.toBeInTheDocument();
    expect(saveHeader).not.toHaveBeenCalled();
  });

  it('keeps the photo out of "Salvar": only the fields are sent', async () => {
    const user = userEvent.setup();
    saveHeader.mockResolvedValue(SAVED);
    renderWithQuery(<ProfileEditForm profile={withPhoto} />);

    await user.upload(
      screen
        .getByRole('button', { name: /editar foto de perfil/i })
        .querySelector('input[type="file"]') as HTMLInputElement,
      png()
    );
    await user.click(screen.getByRole('button', { name: 'Usar esta foto' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() =>
      expect(toast()).toMatchObject({
        message: 'Perfil atualizado com sucesso.',
        severity: 'success',
      })
    );
    expect(saveHeader).toHaveBeenCalledWith({
      header: { fullName: 'Samuel Mendonça!' },
      contacts: {},
    });
  });

  it('shows a failed send in the dialog and leaves the form untouched', async () => {
    const user = userEvent.setup();
    sendPhoto.mockRejectedValueOnce(new ApiError('fora do ar', 502));
    renderWithQuery(<ProfileEditForm profile={withPhoto} />);

    await user.upload(
      screen
        .getByRole('button', { name: /editar foto de perfil/i })
        .querySelector('input[type="file"]') as HTMLInputElement,
      png()
    );
    await user.click(screen.getByRole('button', { name: 'Usar esta foto' }));

    expect(
      await screen.findByRole('dialog', { name: 'Não foi possível enviar a foto' })
    ).toBeInTheDocument();
    expect(toast()).toBeNull();
    expect(saveHeader).not.toHaveBeenCalled();
  });

  it('"Salvar" without changes says so in a blue toast and stays', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() =>
      expect(toast()).toMatchObject({ message: 'Nenhuma alteração para salvar.', severity: 'info' })
    );
    expect(saveHeader).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('"Voltar" with unsaved changes asks first and keeps editing on request', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: 'Voltar para o perfil' }));

    const dialog = screen.getByRole('dialog', { name: 'Descartar alterações não salvas?' });
    expect(dialog).toHaveAccessibleDescription(/se voltar agora, elas serão perdidas/i);
    expect(within(dialog).getByRole('button', { name: 'Continuar editando' })).toHaveFocus();

    await user.click(within(dialog).getByRole('button', { name: 'Continuar editando' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText(/nome completo/i)).toHaveValue('Samuel Mendonça!');
    expect(push).not.toHaveBeenCalled();
  });

  it('a saved photo is not an unsaved change: "Voltar" stays a link', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.upload(
      screen
        .getByRole('button', { name: /adicionar foto de perfil/i })
        .querySelector('input[type="file"]') as HTMLInputElement,
      png()
    );
    await user.click(screen.getByRole('button', { name: 'Usar esta foto' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(screen.getByRole('link', { name: 'Voltar para o perfil' })).toBeInTheDocument();
    expect(avatar()).toHaveAttribute('src', 'https://cdn.test/new.webp');
  });

  it('"Descartar e voltar" drops the changes and goes to the profile', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ProfileEditForm profile={profile} />);

    await user.type(screen.getByLabelText(/nome completo/i), '!');
    await user.click(screen.getByRole('button', { name: 'Voltar para o perfil' }));
    await user.click(screen.getByRole('button', { name: 'Descartar e voltar' }));

    expect(push).toHaveBeenCalledWith('/profile/about');
    expect(toast()).toMatchObject({ message: 'Alterações descartadas.', severity: 'info' });
    expect(saveHeader).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('buildPayloads – WhatsApp', () => {
  const base = {
    displayName: 'Samuel',
    username: 'samuel',
    bio: '',
    publicEmail: '',
    publicPhone: '+5521987654321',
    allowWhatsappContact: true,
  };

  it('sends nothing when the WhatsApp answer did not change', () => {
    expect(buildPayloads(base, base, {}).contacts).toEqual({});
  });

  it('turns WhatsApp off when the answer changes to no', () => {
    const { contacts } = buildPayloads({ ...base, allowWhatsappContact: false }, base, {});
    expect(contacts).toEqual({ publicPhoneIsWhatsapp: false });
  });

  it('turns WhatsApp off when the phone is removed, even if still checked', () => {
    const { contacts } = buildPayloads({ ...base, publicPhone: '+55' }, base, {});
    expect(contacts).toEqual({ publicPhone: null, publicPhoneIsWhatsapp: false });
  });

  it('ignores a checked answer without a phone', () => {
    const empty = { ...base, publicPhone: '', allowWhatsappContact: false };
    const { contacts } = buildPayloads({ ...empty, allowWhatsappContact: true }, empty, {});
    expect(contacts).toEqual({});
  });
  it('clears an emptied public e-mail with null', () => {
    const withEmail = { ...base, publicEmail: 'samuel@missao.org' };
    const { contacts } = buildPayloads({ ...withEmail, publicEmail: '' }, withEmail, {
      publicEmail: true,
    });
    expect(contacts).toEqual({ publicEmail: null });
  });
});
