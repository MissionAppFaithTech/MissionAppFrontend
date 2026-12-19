import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CatalogLinkSection from './CatalogLinkSection';
import { ApiError } from '@/lib/api/client';
import type { CatalogKind } from '@/lib/query/keys';
import { getFaithCommunity, updateFaithCommunity } from '@/services/catalog.service';
import { renderWithQuery } from '@/test/query';

vi.mock('@/services/catalog.service', async () => {
  const { normalizeCatalogTerm } = await import('@/lib/catalog/search');
  const catalogs: Record<string, Array<{ id: string; name: string }>> = {
    faithCommunities: [
      { id: 'fc-1', name: 'Igreja Batista Central' },
      { id: 'fc-2', name: 'Igreja Presbiteriana' },
    ],
    missionaryAgencies: [{ id: 'ma-1', name: 'JOCUM' }],
  };
  return {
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

const community = {
  name: 'Igreja Presbiteriana',
  address1: 'Rua Central, 100',
  address2: '',
  city: 'Niterói',
  state: 'RJ',
  country: 'Brasil',
  zipCode: '24020-000',
  website: '',
  churchPhone: '+552134567890',
  pastorName: 'Pr. Carlos',
  pastorPhone: '+5521987654321',
};

type SectionProps = Partial<Parameters<typeof CatalogLinkSection>[0]>;

function section(props: SectionProps = {}) {
  const kind: CatalogKind = props.kind ?? 'faithCommunities';
  return (
    <CatalogLinkSection
      id="link"
      kind={kind}
      icon={null}
      title={kind === 'faithCommunities' ? 'Comunidade de fé' : 'Agência missionária'}
      subheader="Vínculo do perfil"
      selectLabel={kind === 'faithCommunities' ? 'Comunidade de fé' : 'Agência missionária'}
      saveLabel="Salvar vínculo"
      cancelLabel="Cancelar alteração do vínculo"
      onSave={vi.fn(async (id: string) => id)}
      {...props}
    />
  );
}

/** Types `term` in the catalog field and picks `option` from the server results. */
async function choose(term: string, option: string | RegExp) {
  const user = userEvent.setup();
  const combobox = screen.getByRole('combobox');
  await user.clear(combobox);
  await user.type(combobox, term);
  await user.click(
    await within(await screen.findByRole('listbox')).findByRole('option', { name: option })
  );
  return user;
}

describe('CatalogLinkSection', () => {
  beforeEach(() => {
    vi.mocked(getFaithCommunity).mockReset();
    vi.mocked(updateFaithCommunity).mockReset();
  });

  it('asks for a faith community when it is required and none is chosen', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    renderWithQuery(section({ required: true, onSave }));

    expect(screen.getByRole('combobox', { name: /comunidade de fé/i })).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Salvar vínculo' }));

    const field = screen.getByRole('combobox', { name: /comunidade de fé/i });
    expect(field).toHaveAccessibleDescription(/Selecione a comunidade de fé\./);
    expect(field).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the hint only when one is given', () => {
    const { rerender } = renderWithQuery(section());
    expect(screen.queryByText('Escolha entre as cadastradas.')).not.toBeInTheDocument();

    rerender(section({ hint: 'Escolha entre as cadastradas.' }));
    expect(screen.getByText('Escolha entre as cadastradas.')).toBeInTheDocument();
  });

  it('shows the message of an unexpected save error and a fallback without one', async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(new Error('Sem conexão.'))
      .mockRejectedValueOnce('offline');
    renderWithQuery(section({ savedId: 'fc-1', savedName: 'Igreja Batista Central', onSave }));

    await user.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão.');

    await user.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível salvar.')
    );
  });

  it('shows an API error without a field error of the link in the alert', async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValue(new ApiError('Revise os campos.', 422, { other: 'Outro campo.' }));
    renderWithQuery(section({ savedId: 'fc-1', savedName: 'Igreja Batista Central', onSave }));

    await user.click(screen.getByRole('button', { name: 'Salvar vínculo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Revise os campos.');
    expect(screen.getByRole('combobox')).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('falls back to a generic message when the community details fail to load', async () => {
    const user = userEvent.setup();
    vi.mocked(getFaithCommunity).mockRejectedValueOnce('boom');
    renderWithQuery(section({ savedId: 'fc-1', savedName: 'Igreja Batista Central' }));

    await user.click(screen.getByRole('button', { name: 'Editar dados da comunidade' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar os dados da comunidade de fé.'
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the community modal when cancelled', async () => {
    const user = userEvent.setup();
    vi.mocked(getFaithCommunity).mockResolvedValueOnce(community);
    renderWithQuery(section({ savedId: 'fc-2', savedName: 'Igreja Presbiteriana' }));

    await user.click(screen.getByRole('button', { name: 'Editar dados da comunidade' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateFaithCommunity).not.toHaveBeenCalled();
  });

  it('closes the agency modal when cancelled', async () => {
    renderWithQuery(section({ kind: 'missionaryAgencies' }));

    const user = await choose('Missão Nova', /adicionar agência/i);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the saved link when the edited community is not the saved one', async () => {
    vi.mocked(getFaithCommunity).mockResolvedValueOnce(community);
    vi.mocked(updateFaithCommunity).mockResolvedValueOnce({
      id: 'fc-2',
      name: 'Igreja Presbiteriana Renovada',
    });
    const onCommunityUpdated = vi.fn();
    renderWithQuery(
      section({ savedId: 'fc-1', savedName: 'Igreja Batista Central', onCommunityUpdated })
    );

    const user = await choose('presbiteriana', 'Igreja Presbiteriana');
    await user.click(screen.getByRole('button', { name: 'Editar dados da comunidade' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^salvar$/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateFaithCommunity).toHaveBeenCalledWith('fc-2', expect.any(Object));
    expect(onCommunityUpdated).toHaveBeenCalledWith({
      id: 'fc-2',
      name: 'Igreja Presbiteriana Renovada',
    });
    expect(screen.getByRole('combobox')).toHaveValue('Igreja Presbiteriana Renovada');

    await user.click(screen.getByRole('button', { name: 'Cancelar alteração do vínculo' }));
    expect(screen.getByRole('combobox')).toHaveValue('Igreja Batista Central');
  });

  it('follows a link changed elsewhere even when it comes without a name', () => {
    const { rerender } = renderWithQuery(
      section({ savedId: 'fc-1', savedName: 'Igreja Batista Central' })
    );
    expect(screen.getByRole('combobox')).toHaveValue('Igreja Batista Central');

    rerender(section({ savedId: 'fc-2' }));

    expect(screen.getByRole('combobox')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Cancelar alteração do vínculo' })).toBeDisabled();
  });
  it('drops the shown name when the server sends the same link without one', () => {
    const { rerender } = renderWithQuery(
      section({ savedId: 'fc-1', savedName: 'Igreja Batista Central' })
    );

    rerender(section({ savedId: 'fc-1' }));

    expect(screen.getByRole('combobox')).toHaveValue('');
  });
});
