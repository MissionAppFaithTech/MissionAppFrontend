import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { renderWithQuery } from '@/test/query';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import AccountSettingsView from './AccountSettingsView';
import { OwnerProfileProvider } from '@/components/profile/OwnerProfileProvider';
import { ApiError } from '@/lib/api/client';
import { fetchSealedRead } from '@/lib/crypto/sealedClient';
import {
  createFaithCommunity,
  createMissionaryAgency,
  getFaithCommunity,
  updateFaithCommunity,
} from '@/services/catalog.service';
import { emptyProfile, updateAbout, updateHeader } from '@/services/profile.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { createAppTheme } from '@/theme/theme';
import { resolvedStyle } from '@/test/resolvedStyle';

const mockReplace = vi.fn();
const mockRefresh = vi.fn();
vi.mock('next/navigation', async () => {
  const actual = await vi.importActual('next/navigation');
  return {
    ...actual,
    useRouter: () => ({
      push: vi.fn(),
      replace: mockReplace,
      refresh: mockRefresh,
      prefetch: vi.fn(),
    }),
  };
});

vi.mock('@/services/auth.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/auth.service')>()),
  requestPasswordReset: vi.fn(async () => ({
    message: 'Se o e-mail estiver cadastrado, você receberá as instruções.',
  })),
}));

vi.mock('@/services/catalog.service', async () => {
  const { normalizeCatalogTerm } = await import('@/lib/catalog/search');
  const catalogs: Record<string, Array<{ id: string; name: string }>> = {
    faithCommunities: [
      { id: 'fc-1', name: 'Igreja Batista Central' },
      { id: 'fc-2', name: 'Igreja Presbiteriana' },
    ],
    missionaryAgencies: [
      { id: 'ma-1', name: 'JOCUM' },
      { id: 'ma-2', name: 'Missão do Interior' },
    ],
  };
  return {
    // Same matching as the backend: accent and case insensitive, "contains".
    searchCatalog: vi.fn(async (kind: string, term: string) => ({
      items: catalogs[kind].filter((item) => normalizeCatalogTerm(item.name).includes(term)),
      hasMore: false,
    })),
    createFaithCommunity: vi.fn(),
    createMissionaryAgency: vi.fn(),
    getFaithCommunity: vi.fn(),
    updateFaithCommunity: vi.fn(),
  };
});

vi.mock('@/services/profile.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/profile.service')>()),
  changeAccountEmail: vi.fn(async ({ email }: { email: string }) => ({ email })),
  changeAccountPassword: vi.fn(async () => undefined),
  updateAbout: vi.fn(async () => ({})),
  updateHeader: vi.fn(async () => ({})),
}));

vi.mock('@/lib/crypto/sealedClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/crypto/sealedClient')>()),
  fetchSealedRead: vi.fn(),
}));

/** The missionary area provides the owner's profile, with the saved catalog links. */
function renderMissionary() {
  const owner = {
    ...emptyProfile,
    about: {
      ...emptyProfile.about,
      faithCommunity: 'Igreja Batista Central',
      faithCommunityId: 'fc-1',
      missionaryAgency: 'JOCUM',
      missionaryAgencyId: 'ma-1',
    },
  };
  return renderWithQuery(
    <OwnerProfileProvider profile={owner}>
      <AccountSettingsView role="missionary" />
    </OwnerProfileProvider>
  );
}

/** Fills the required location and phone fields of an open create modal. */
async function fillRequired(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  phones: RegExp[]
) {
  await user.type(within(dialog).getByRole('textbox', { name: /^país/i }), 'Brasil');
  await user.type(within(dialog).getByRole('textbox', { name: /^estado/i }), 'RJ');
  await user.type(within(dialog).getByRole('textbox', { name: /^cidade/i }), 'Niterói');
  for (const phone of phones) {
    await user.type(within(dialog).getByRole('textbox', { name: phone }), '21987654321');
  }
}

/** Types `term` in the catalog field and picks `option` from the server results. */
async function choose(label: RegExp, term: string, option: string | RegExp) {
  const user = userEvent.setup();
  const combobox = screen.getByRole('combobox', { name: label });
  await user.clear(combobox);
  await user.type(combobox, term);
  await user.click(
    await within(await screen.findByRole('listbox')).findByRole('option', { name: option })
  );
  return user;
}

describe('AccountSettingsView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useFeedbackStore.setState({ current: null });
  });

  it('renders all sections for missionary, including Agência Missionária and Soft Delete', () => {
    renderWithQuery(<AccountSettingsView role="missionary" />);

    // Quick navigation: same-page links in a named landmark
    const nav = screen.getByRole('navigation', { name: /navegação rápida/i });
    for (const name of [
      'Aparência',
      'Credenciais',
      'Dados Eclesiásticos',
      'Agência Missionária',
      'Sessões',
      'Zona de Perigo',
    ]) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('link', { name: 'Credenciais' })).toHaveAttribute(
      'href',
      '#credentials-section'
    );

    // Every section is a labelled region
    for (const name of [
      'Aparência',
      'Credenciais de Acesso',
      'Dados Eclesiásticos',
      'Agência Missionária',
      'Zona de Perigo',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }

    // Section 1: Credenciais
    expect(screen.getByRole('heading', { name: /credenciais de acesso/i })).toBeInTheDocument();
    expect(screen.getByText(/alteração de e-mail de login/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/novo e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/senha atual \(para confirmar\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /atualizar e-mail/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /enviar link de redefinição para meu e-mail/i })
    ).toBeInTheDocument();

    // Section 2: Dados Eclesiásticos
    expect(screen.getByRole('heading', { name: /dados eclesiásticos/i })).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: /comunidade de fé \(igreja\)/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar dados eclesiásticos/i })).toBeInTheDocument();

    // Section 3: Agência Missionária (Only for missionary)
    expect(screen.getByRole('heading', { name: /agência missionária/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /^agência missionária/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar agência missionária/i })).toBeInTheDocument();

    // Section 4: Zona de Perigo (Soft delete for missionary)
    expect(screen.getByRole('heading', { name: /zona de perigo/i })).toBeInTheDocument();
    expect(screen.getByText(/desativação de conta missionária/i)).toBeInTheDocument();
    expect(screen.getAllByText(/soft delete/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: /desativar conta de missionário/i })
    ).toBeInTheDocument();
  });

  it('renders correctly for supporter (common user) without Agência Missionária and with Hard Delete', () => {
    renderWithQuery(<AccountSettingsView role="supporter" />);

    // Quick navigation has no Agência Missionária link
    expect(screen.queryByRole('link', { name: /^agência missionária$/i })).not.toBeInTheDocument();

    // Section 2: Supporter has optional church indication
    expect(screen.getByRole('heading', { name: /dados eclesiásticos/i })).toBeInTheDocument();
    expect(screen.getAllByText(/opcional/i).length).toBeGreaterThan(0);

    // Supporter does NOT have Agência Missionária card
    expect(screen.queryByRole('heading', { name: /agência missionária/i })).not.toBeInTheDocument();

    // Section 4: Supporter has Hard Delete
    expect(screen.getByText(/exclusão definitiva de conta de apoiador/i)).toBeInTheDocument();
    expect(screen.getAllByText(/hard delete/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/desativação de conta missionária/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /excluir conta definitivamente/i })
    ).toBeInTheDocument();
  });

  it('has one h1 for the page, above the h2 of each section', () => {
    renderWithQuery(<AccountSettingsView role="supporter" />);

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Configurações de Conta' })
    ).toBeInTheDocument();
  });

  it('offers the light/dark appearance switch in its own section', () => {
    renderWithQuery(<AccountSettingsView role="missionary" />);

    expect(screen.getByRole('heading', { level: 2, name: 'Aparência' })).toBeInTheDocument();
    const appearance = screen.getByRole('group', { name: 'Aparência' });
    expect(appearance).toContainElement(screen.getByRole('button', { name: 'Escuro' }));
  });

  it('moves focus to the section a quick link points at', async () => {
    const user = userEvent.setup();
    renderWithQuery(<AccountSettingsView role="missionary" />);

    await user.click(screen.getByRole('link', { name: 'Zona de Perigo' }));

    expect(screen.getByRole('heading', { level: 2, name: 'Zona de Perigo' })).toHaveFocus();
  });

  describe('quick navigation', () => {
    const scrollIntoView = vi.fn();
    beforeEach(() => {
      // jsdom does not scroll; the browser API is stubbed to see how it is asked to.
      Element.prototype.scrollIntoView = scrollIntoView;
      scrollIntoView.mockClear();
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('scrolls smoothly to the section, or instantly when the user reduces motion', async () => {
      const user = userEvent.setup();
      renderWithQuery(<AccountSettingsView role="missionary" />);

      await user.click(screen.getByRole('link', { name: 'Sessões' }));
      expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'start' });
      expect(window.location.hash).toBe('#sessions-section');

      vi.mocked(window.matchMedia).mockReturnValueOnce({
        matches: true,
      } as MediaQueryList);
      await user.click(screen.getByRole('link', { name: 'Sessões' }));
      expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'auto', block: 'start' });
      expect(screen.getByRole('heading', { level: 2, name: 'Sessões' })).toHaveFocus();
    });

    it('leaves the link to the browser when its section is not on the page', () => {
      renderWithQuery(<AccountSettingsView role="missionary" />);
      const section = document.getElementById('danger-section')!;
      section.id = 'renamed-section';

      const handled = !fireEvent.click(screen.getByRole('link', { name: 'Zona de Perigo' }));

      section.id = 'danger-section';
      expect(handled).toBe(false);
      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it.each([
      ['light', 'var(--mui-palette-grey-50)'],
      ['dark', 'var(--mui-palette-background-paper)'],
    ] as const)('uses the %s scheme surface behind the links', (mode, background) => {
      renderWithQuery(
        <div className={mode}>
          <ThemeProvider
            theme={createAppTheme()}
            defaultMode={mode}
            storageManager={null}
            colorSchemeNode={null}
            forceThemeRerender
          >
            <AccountSettingsView role="missionary" />
          </ThemeProvider>
        </div>
      );

      const quickNav = screen.getByRole('navigation', { name: 'Navegação rápida' });
      expect(getComputedStyle(quickNav).backgroundColor).toBe(
        resolvedStyle('backgroundColor', background, quickNav)
      );
    });
  });

  it('unlinks the supporter faith community with null', async () => {
    renderWithQuery(
      <OwnerProfileProvider
        profile={{
          ...emptyProfile,
          about: {
            ...emptyProfile.about,
            faithCommunity: 'Igreja Batista Central',
            faithCommunityId: 'fc-1',
          },
        }}
      >
        <AccountSettingsView role="supporter" />
      </OwnerProfileProvider>
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /comunidade de fé/i }));
    await user.click(screen.getByRole('button', { name: 'Limpar' }));
    await user.click(screen.getByRole('button', { name: /salvar dados eclesiásticos/i }));

    await waitFor(() => expect(updateHeader).toHaveBeenCalledWith({ faithCommunityId: null }));
  });

  it('links another faith community through the about endpoint', async () => {
    renderMissionary();

    const user = await choose(/comunidade de fé/i, 'presb', 'Igreja Presbiteriana');
    await user.click(screen.getByRole('button', { name: /salvar dados eclesiásticos/i }));

    await waitFor(() => expect(updateAbout).toHaveBeenCalledWith({ faithCommunityId: 'fc-2' }));
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: expect.stringMatching(/dados eclesiásticos atualizados com sucesso/i),
      severity: 'success',
    });
    expect(
      screen.getByRole('button', { name: 'Cancelar alterações dos dados eclesiásticos' })
    ).toBeDisabled();
  });

  it('unlinks the faith community with null', async () => {
    renderMissionary();

    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /comunidade de fé/i }));
    await user.click(screen.getByRole('button', { name: 'Limpar' }));
    await user.click(screen.getByRole('button', { name: /salvar dados eclesiásticos/i }));

    await waitFor(() => expect(updateAbout).toHaveBeenCalledWith({ faithCommunityId: null }));
  });

  it('switches the missionary agency through the about endpoint', async () => {
    renderMissionary();

    const user = await choose(/^agência missionária/i, 'missao', 'Missão do Interior');
    await user.click(screen.getByRole('button', { name: /salvar agência missionária/i }));

    await waitFor(() => expect(updateAbout).toHaveBeenCalledWith({ missionaryAgencyId: 'ma-2' }));
    expect(useFeedbackStore.getState().current?.message).toMatch(
      /agência missionária atualizada com sucesso/i
    );
  });

  it('shows the API error in an alert and keeps the selection', async () => {
    vi.mocked(updateAbout).mockRejectedValueOnce(new ApiError('Agência inexistente', 422));
    renderMissionary();

    const user = await choose(/^agência missionária/i, 'missao', 'Missão do Interior');
    await user.click(screen.getByRole('button', { name: /salvar agência missionária/i }));

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((alert) => alert.textContent?.includes('Agência inexistente'))).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Cancelar alterações da agência missionária' })
    ).toBeEnabled();
  });

  it('shows a link error of the API on the field', async () => {
    vi.mocked(updateAbout).mockRejectedValueOnce(
      new ApiError('Revise os campos destacados e tente novamente.', 422, {
        missionaryAgencyId: 'Agência missionária informada não existe',
      })
    );
    renderMissionary();

    const user = await choose(/^agência missionária/i, 'missao', 'Missão do Interior');
    await user.click(screen.getByRole('button', { name: /salvar agência missionária/i }));

    const field = screen.getByRole('combobox', { name: /^agência missionária/i });
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
    expect(field).toHaveAccessibleDescription(/Agência missionária informada não existe/);
    expect(field).toHaveFocus();
  });

  it('keeps the agency required', async () => {
    renderMissionary();
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: /^agência missionária/i }));
    await user.click(screen.getByRole('button', { name: 'Limpar' }));
    await user.click(screen.getByRole('button', { name: /salvar agência missionária/i }));

    expect(
      screen.getByRole('combobox', { name: /^agência missionária/i })
    ).toHaveAccessibleDescription(/Selecione a agência missionária\./);
    expect(updateAbout).not.toHaveBeenCalled();
  });

  it('registers a missing community in the modal and links it on save', async () => {
    vi.mocked(createFaithCommunity).mockResolvedValueOnce({ id: 'fc-9', name: 'Igreja Nova' });
    renderMissionary();

    const user = await choose(/comunidade de fé/i, 'Igreja Nova', /adicionar comunidade de fé/i);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('textbox', { name: /^nome$/i })).toHaveValue('Igreja Nova');
    await user.type(within(dialog).getByRole('textbox', { name: /nome do pastor/i }), 'Pr. Ana');
    await fillRequired(user, dialog, [/^telefone da igreja/i, /^telefone do pastor/i]);
    await user.click(within(dialog).getByRole('button', { name: /^salvar$/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createFaithCommunity).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Igreja Nova', pastorName: 'Pr. Ana' })
    );
    expect(screen.getByRole('combobox', { name: /comunidade de fé/i })).toHaveValue('Igreja Nova');

    await user.click(screen.getByRole('button', { name: /salvar dados eclesiásticos/i }));
    await waitFor(() => expect(updateAbout).toHaveBeenCalledWith({ faithCommunityId: 'fc-9' }));
  });

  it('shows the API field errors inside the modal, which stays open', async () => {
    vi.mocked(createMissionaryAgency).mockRejectedValueOnce(
      new ApiError('Revise os campos destacados e tente novamente.', 422, {
        name: 'Já existe uma agência com este nome nesta cidade.',
      })
    );
    renderMissionary();

    const user = await choose(/^agência missionária/i, 'JOCUM Rio', /adicionar agência/i);
    const dialog = await screen.findByRole('dialog');
    await fillRequired(user, dialog, [/^telefone$/i]);
    await user.click(within(dialog).getByRole('button', { name: /^salvar$/i }));

    const name = await within(dialog).findByRole('textbox', { name: /^nome$/i });
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription(/Já existe uma agência com este nome nesta cidade\./);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(updateAbout).not.toHaveBeenCalled();
  });

  it('saves a supporter faith community link through updateHeader', async () => {
    renderWithQuery(<AccountSettingsView role="supporter" />);

    const user = await choose(/comunidade de fé/i, 'presb', 'Igreja Presbiteriana');
    await user.click(screen.getByRole('button', { name: /salvar dados eclesiásticos/i }));

    await waitFor(() => expect(updateHeader).toHaveBeenCalledWith({ faithCommunityId: 'fc-2' }));
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: expect.stringMatching(/dados eclesiásticos atualizados com sucesso/i),
      severity: 'success',
    });
    expect(updateAbout).not.toHaveBeenCalled();
  });

  it('edits the linked faith community details in the modal', async () => {
    vi.mocked(getFaithCommunity).mockResolvedValueOnce({
      name: 'Igreja Batista Central',
      address1: 'Rua Central, 100',
      address2: '',
      city: 'Niterói',
      state: 'RJ',
      country: 'Brasil',
      zipCode: '24020-000',
      website: 'https://ibcentral.org.br',
      churchPhone: '+552134567890',
      pastorName: 'Pr. Carlos',
      pastorPhone: '+5521987654321',
    });
    vi.mocked(updateFaithCommunity).mockResolvedValueOnce({
      id: 'fc-1',
      name: 'Igreja Batista Central Renovada',
    });
    renderMissionary();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /editar dados da comunidade/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: /editar comunidade de fé/i })
    ).toBeInTheDocument();
    const nameInput = within(dialog).getByRole('textbox', { name: /^nome$/i });
    expect(nameInput).toHaveValue('Igreja Batista Central');

    await user.clear(nameInput);
    await user.type(nameInput, 'Igreja Batista Central Renovada');
    await user.click(within(dialog).getByRole('button', { name: /^salvar$/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateFaithCommunity).toHaveBeenCalledWith(
      'fc-1',
      expect.objectContaining({
        name: 'Igreja Batista Central Renovada',
        pastorName: 'Pr. Carlos',
      })
    );
    expect(screen.getByRole('combobox', { name: /comunidade de fé/i })).toHaveValue(
      'Igreja Batista Central Renovada'
    );
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: expect.stringMatching(/dados da comunidade de fé atualizados com sucesso/i),
      severity: 'success',
    });
  });

  it('shows an alert when loading faith community details fails or saving edited community returns 403', async () => {
    vi.mocked(getFaithCommunity)
      .mockRejectedValueOnce(new ApiError('Comunidade não encontrada.', 404))
      .mockResolvedValueOnce({
        name: 'Igreja Batista Central',
        address1: 'Rua Central, 100',
        address2: '',
        city: 'Niterói',
        state: 'RJ',
        country: 'Brasil',
        zipCode: '24020-000',
        website: 'https://ibcentral.org.br',
        churchPhone: '+552134567890',
        pastorName: 'Pr. Carlos',
        pastorPhone: '+5521987654321',
      });
    vi.mocked(updateFaithCommunity).mockRejectedValueOnce(
      new ApiError('Você não tem permissão para editar esta comunidade.', 403)
    );

    renderMissionary();
    const user = userEvent.setup();

    // First click fails on getFaithCommunity
    await user.click(screen.getByRole('button', { name: /editar dados da comunidade/i }));
    const sectionAlerts = await screen.findAllByRole('alert');
    expect(sectionAlerts.some((a) => a.textContent?.includes('Comunidade não encontrada.'))).toBe(
      true
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Second click loads modal, then save fails with 403 inside modal
    await user.click(screen.getByRole('button', { name: /editar dados da comunidade/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^salvar$/i }));

    const modalAlert = await within(dialog).findByRole('alert');
    expect(modalAlert).toHaveTextContent('Você não tem permissão para editar esta comunidade.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  describe('Voltar e Cancelar', () => {
    it.each([
      ['missionary', '/profile/about'],
      ['supporter', '/profile/supporter/missionaries'],
    ] as const)('shows "Voltar" at the top and bottom leading to the %s profile', (role, href) => {
      renderWithQuery(<AccountSettingsView role={role} />);

      const back = screen.getAllByRole('link', { name: 'Voltar para o perfil' });
      expect(back).toHaveLength(2);
      back.forEach((link) => {
        expect(link).toHaveAttribute('href', href);
        expect(link).toHaveTextContent('Voltar');
      });
    });

    it('keeps every "Cancelar" disabled while nothing was changed', () => {
      renderWithQuery(<AccountSettingsView role="missionary" />);

      expect(screen.getByRole('button', { name: 'Cancelar alteração de e-mail' })).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'Cancelar alterações dos dados eclesiásticos' })
      ).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'Cancelar alterações da agência missionária' })
      ).toBeDisabled();
    });

    it('discards the typed e-mail, password and errors', async () => {
      const user = userEvent.setup();
      renderWithQuery(<AccountSettingsView role="missionary" />);

      const email = screen.getByLabelText(/novo e-mail/i);
      await user.type(email, 'invalido');
      await user.click(screen.getByRole('button', { name: /atualizar e-mail/i }));
      expect(email).toHaveAttribute('aria-invalid', 'true');

      await user.click(screen.getByRole('button', { name: 'Cancelar alteração de e-mail' }));

      expect(email).toHaveValue('');
      expect(screen.getByLabelText(/senha atual \(para confirmar\)/i)).toHaveValue('');
      expect(email).toHaveAttribute('aria-invalid', 'false');
      expect(screen.getByRole('button', { name: 'Cancelar alteração de e-mail' })).toBeDisabled();
      expect(useFeedbackStore.getState().current).toBeNull();
    });

    it('restores the last saved selection and stays on the page', async () => {
      renderMissionary();

      const user = await choose(/comunidade de fé/i, 'presb', 'Igreja Presbiteriana');
      const cancel = screen.getByRole('button', {
        name: 'Cancelar alterações dos dados eclesiásticos',
      });
      expect(cancel).toBeEnabled();
      await user.click(cancel);

      expect(screen.getByRole('combobox', { name: /comunidade de fé/i })).toHaveValue(
        'Igreja Batista Central'
      );
      expect(cancel).toBeDisabled();
      expect(updateAbout).not.toHaveBeenCalled();
    });
  });

  describe('server data changes', () => {
    const ownerWith = (email: string, agencyId: string, agency: string) => ({
      ...emptyProfile,
      contact: { publicEmail: '', publicPhone: '', accountEmail: email },
      about: {
        ...emptyProfile.about,
        faithCommunity: 'Igreja Batista Central',
        faithCommunityId: 'fc-1',
        missionaryAgency: agency,
        missionaryAgencyId: agencyId,
      },
    });

    it('shows the e-mail and agency the server sends now, not the previous ones', async () => {
      const { rerender } = renderWithQuery(
        <OwnerProfileProvider profile={ownerWith('ana@example.com', 'ma-1', 'JOCUM')}>
          <AccountSettingsView role="missionary" />
        </OwnerProfileProvider>
      );
      expect(screen.getAllByText('ana@example.com').length).toBeGreaterThan(0);

      // e.g. the agency was changed in "Sobre" and the page refreshed.
      rerender(
        <OwnerProfileProvider
          profile={ownerWith('ana.nova@example.com', 'ma-2', 'Missão do Interior')}
        >
          <AccountSettingsView role="missionary" />
        </OwnerProfileProvider>
      );

      expect(screen.getAllByText('ana.nova@example.com').length).toBeGreaterThan(0);
      expect(screen.queryByText('ana@example.com')).not.toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('combobox', { name: /^agência missionária/i })).toHaveValue(
          'Missão do Interior'
        )
      );
      expect(
        screen.getByRole('button', { name: 'Cancelar alterações da agência missionária' })
      ).toBeDisabled();
    });

    const renderOwner = (profile: ReturnType<typeof ownerWith>) => (
      <OwnerProfileProvider profile={profile}>
        <AccountSettingsView role="missionary" />
      </OwnerProfileProvider>
    );
    const agencyCombobox = () => screen.getByRole('combobox', { name: /^agência missionária/i });

    it('follows a new agency id even when the name is the same', async () => {
      const { rerender } = renderWithQuery(renderOwner(ownerWith('a@x.com', 'ma-1', 'JOCUM')));
      const user = await choose(/^agência missionária/i, 'missao', 'Missão do Interior');

      rerender(renderOwner(ownerWith('a@x.com', 'ma-2', 'JOCUM')));

      // The server's link wins over the unsaved pick, and nothing is left to cancel.
      await waitFor(() => expect(agencyCombobox()).toHaveValue('JOCUM'));
      expect(
        screen.getByRole('button', { name: 'Cancelar alterações da agência missionária' })
      ).toBeDisabled();
      await user.click(screen.getByRole('button', { name: /salvar agência missionária/i }));
      await waitFor(() => expect(updateAbout).toHaveBeenCalledWith({ missionaryAgencyId: 'ma-2' }));
    });

    it('keeps what the user types when the refresh after saving brings the same link', async () => {
      const { rerender } = renderWithQuery(renderOwner(ownerWith('a@x.com', 'ma-1', 'JOCUM')));
      const user = await choose(/^agência missionária/i, 'missao', 'Missão do Interior');
      await user.click(screen.getByRole('button', { name: /salvar agência missionária/i }));
      await waitFor(() => expect(updateAbout).toHaveBeenCalledTimes(1));
      await user.clear(agencyCombobox());
      await user.type(agencyCombobox(), 'jo');
      const before = agencyCombobox();

      rerender(renderOwner(ownerWith('a@x.com', 'ma-2', 'Missão do Interior')));

      expect(agencyCombobox()).toBe(before);
      expect(before).toHaveValue('jo');
      expect(before).toHaveFocus();
    });

    it('follows a new name of an agency that is not in the catalog yet', async () => {
      const { rerender } = renderWithQuery(
        renderOwner(ownerWith('a@x.com', 'ma-9', 'Agência Nova'))
      );
      expect(agencyCombobox()).toHaveValue('Agência Nova');

      rerender(renderOwner(ownerWith('a@x.com', 'ma-9', 'Agência Renomeada')));

      await waitFor(() => expect(agencyCombobox()).toHaveValue('Agência Renomeada'));
    });
  });

  describe('e-mail without a saved account e-mail', () => {
    it("never shows someone else's e-mail and never sends a reset link to one", () => {
      renderWithQuery(<AccountSettingsView role="supporter" />);

      expect(screen.queryByText(/[\w.]+@[\w-]+\.\w+/)).not.toBeInTheDocument();
      expect(screen.getByText(/não foi possível carregar o e-mail atual/i)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /enviar link de redefinição para meu e-mail/i })
      ).toBeDisabled();
    });
  });
});

describe('the e-mail of the account, which only this browser can open', () => {
  const resetLink = () => screen.getByRole('button', { name: /enviar link de redefinição/i });
  const failures = () => screen.queryAllByText(/não foi possível carregar o (seu )?e-mail/i);
  const open = () =>
    renderWithQuery(
      <OwnerProfileProvider profile={{ ...emptyProfile, username: 'samuel' }}>
        <AccountSettingsView role="missionary" />
      </OwnerProfileProvider>
    );

  it('is said to be on its way, never to have failed, until the answer comes', async () => {
    const answer = Promise.withResolvers<never>();
    vi.mocked(fetchSealedRead).mockReturnValue(answer.promise);
    open();

    expect(failures()).toEqual([]);
    expect(screen.getAllByText('Carregando…')).toHaveLength(2);
    expect(resetLink()).toBeDisabled();

    answer.resolve({ confidential: { email: 'samuel@missao.org' } } as never);
    expect(await screen.findAllByText('samuel@missao.org')).toHaveLength(2);
    expect(screen.queryByText('Carregando…')).not.toBeInTheDocument();
    expect(resetLink()).toBeEnabled();
  });

  it('says so when it really could not be loaded', async () => {
    vi.mocked(fetchSealedRead).mockRejectedValue(new Error('offline'));
    open();

    await waitFor(() => expect(failures()).toHaveLength(2));
    expect(screen.queryByText('Carregando…')).not.toBeInTheDocument();
    expect(resetLink()).toBeDisabled();
  });
});
