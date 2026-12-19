import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CatalogCreateDialog from './CatalogCreateDialog';

const matchMedia = window.matchMedia;

function renderDialog(props: Partial<Parameters<typeof CatalogCreateDialog>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onSubmit: vi.fn((event) => event.preventDefault()) };
  render(
    <CatalogCreateDialog
      open
      title="Cadastrar agência missionária"
      description="Cadastre uma nova agência."
      titleId="agency-title"
      descriptionId="agency-description"
      {...handlers}
      {...props}
    >
      <label htmlFor="agency-name">Nome</label>
      <input id="agency-name" />
    </CatalogCreateDialog>
  );
  return handlers;
}

describe('CatalogCreateDialog', () => {
  afterEach(() => {
    window.matchMedia = matchMedia;
  });

  it('takes the whole screen on a phone', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    renderDialog();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('MuiDialog-paperFullScreen');
  });

  it('is named by its title only and described by its description, with unique ids', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Cadastrar agência missionária');
    expect(dialog).toHaveAccessibleDescription('Cadastre uma nova agência.');
    expect(document.querySelectorAll('#agency-title')).toHaveLength(1);
  });

  it('is a centered dialog on larger screens', () => {
    renderDialog();

    expect(screen.getByRole('dialog')).not.toHaveClass('MuiDialog-paperFullScreen');
  });

  it('shows an error that belongs to no field and a busy save button', () => {
    renderDialog({ errorMessage: 'Servidor indisponível', isSubmitting: true });

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Servidor indisponível');
    expect(within(dialog).getByRole('button', { name: /salvando/i })).toBeInTheDocument();
  });

  it('closes from the close button and from "Cancelar"', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Fechar Cadastrar agência missionária' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('saves the item without submitting the form around the dialog', async () => {
    const user = userEvent.setup();
    const outerSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={outerSubmit}>
        <CatalogCreateDialog
          open
          title="Cadastrar agência missionária"
          description="Cadastre uma nova agência."
          titleId="agency-title"
          descriptionId="agency-description"
          onClose={vi.fn()}
          onSubmit={onSubmit}
        >
          <input aria-label="Nome" />
        </CatalogCreateDialog>
      </form>
    );

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(outerSubmit).not.toHaveBeenCalled();
  });
});
