import { render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import AdminRegistrations from './AdminRegistrations';
import AdminRegistrationsProvider, { useAdminRegistrations } from './AdminRegistrationsProvider';

const renderList = () =>
  render(
    <AdminRegistrationsProvider>
      <AdminRegistrations />
    </AdminRegistrationsProvider>
  );

describe('AdminRegistrations', () => {
  it('starts with pending reviews and opens details through named links', () => {
    renderList();
    expect(
      screen.getByRole('heading', { name: 'Missionários cadastrados', level: 1 })
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pendentes 12', selected: true })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('link', { name: 'Ver cadastro de Ana Carolina Silva' })
    ).toHaveAttribute('href', '/admin/missionaries/1');
    expect(within(table).getAllByRole('row')).toHaveLength(9);
    expect(screen.getByText('Exibindo 1–8 de 12 missionários')).toBeInTheDocument();
  });
  it('paginates, searches and resets the page when filters change', async () => {
    const user = userEvent.setup();
    renderList();
    // jsdom exposes both responsive variants; exercise the stacked mobile controls.
    const mobilePagination = screen
      .getAllByRole('navigation', { name: 'Páginas de cadastros' })
      .at(-1)!;
    await user.click(within(mobilePagination).getByRole('button', { name: 'Próxima página' }));
    expect(screen.getByText('Exibindo 9–12 de 12 missionários')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Todos 128' }));
    expect(screen.getByText('Exibindo 1–8 de 128 missionários')).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: 'Buscar por nome ou e-mail' }),
      'ana.carolina@example.com'
    );
    expect(screen.getByText('Exibindo 1–1 de 1 missionários')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Reprovados 8' }));
    expect(screen.getByRole('heading', { name: 'Nenhum cadastro encontrado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByRole('textbox', { name: 'Buscar por nome ou e-mail' })).toHaveValue('');
    expect(screen.getByRole('tab', { name: 'Todos 128', selected: true })).toBeInTheDocument();
  });
  it('orders registrations by oldest date', async () => {
    const user = userEvent.setup();
    renderList();
    await user.click(screen.getByRole('combobox', { name: 'Ordenar cadastros' }));
    await user.click(screen.getByRole('option', { name: 'Mais antigos' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Julia Souza');
    // The order is exposed to screen readers, not only drawn as an arrow (WCAG 1.3.1).
    expect(screen.getByRole('columnheader', { name: 'Cadastro' })).toHaveAttribute(
      'aria-sort',
      'ascending'
    );
  });

  it('announces the default newest-first order on the date column', () => {
    renderList();
    expect(screen.getByRole('columnheader', { name: 'Cadastro' })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
  });

  it('pages with the numbered pagination and steps back with "Página anterior"', async () => {
    const user = userEvent.setup();
    renderList();
    // The phone pagination is `display: none` from `sm` up (jsdom's screen is 1024px wide), so
    // it has no accessible name: both are found by their label, its buttons with `hidden: true`.
    const [desktopPagination, mobilePagination] = screen.getAllByLabelText('Páginas de cadastros', {
      selector: 'nav',
    });

    await user.click(within(desktopPagination).getByRole('button', { name: 'Ir para a página 2' }));
    expect(screen.getByText('Exibindo 9–12 de 12 missionários')).toBeInTheDocument();
    expect(
      within(desktopPagination).getByRole('button', { name: 'Página atual, 2' })
    ).toHaveAttribute('aria-current', 'page');

    await user.click(
      within(mobilePagination).getByRole('button', { hidden: true, name: 'Página anterior' })
    );
    expect(screen.getByText('Exibindo 1–8 de 12 missionários')).toBeInTheDocument();
    expect(
      within(mobilePagination).getByRole('button', { hidden: true, name: 'Página anterior' })
    ).toBeDisabled();
  });

  it('uses the singular when a single registration is pending', () => {
    /** Approves every pending registration but the first one. */
    function ApproveAllButOne() {
      const { records, review } = useAdminRegistrations();
      useEffect(() => {
        records
          .filter((record) => record.status === 'pending')
          .slice(1)
          .forEach((record) => review(record.id, 'approved'));
      }, [records, review]);
      return null;
    }
    render(
      <AdminRegistrationsProvider>
        <ApproveAllButOne />
        <AdminRegistrations />
      </AdminRegistrationsProvider>
    );

    expect(screen.getByText('1 cadastro aguarda sua análise')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pendentes 1', selected: true })).toBeInTheDocument();
  });
});
