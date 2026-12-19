import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import RejectRegistrationDialog from './RejectRegistrationDialog';

function Harness({
  onConfirm = vi.fn(),
  onExited = vi.fn(),
}: {
  onConfirm?: (reason: string) => void;
  onExited?: () => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Reabrir
      </button>
      <RejectRegistrationDialog
        open={open}
        name="Ana Carolina Silva"
        onClose={() => setOpen(false)}
        onConfirm={onConfirm}
        onExited={onExited}
      />
    </>
  );
}

describe('RejectRegistrationDialog', () => {
  it('names the registration and explains what to write', () => {
    render(<Harness />);

    const dialog = screen.getByRole('dialog', { name: 'Reprovar cadastro' });
    expect(dialog).toHaveAccessibleDescription(/descreva o que precisa ser corrigido/i);
    expect(within(dialog).getByText('Ana Carolina Silva')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });

  it('requires a reason, then sends it trimmed', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);

    const submit = screen.getByRole('button', { name: 'Reprovar cadastro' });
    await user.click(submit);

    const reason = screen.getByRole('textbox', { name: /motivo da reprovação/i });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'O cadastro não foi reprovado. Preencha o motivo.'
    );
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(/informe o motivo da reprovação/i);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.type(reason, '   ');
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.type(reason, '  Documento ilegível  ');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(submit);

    expect(onConfirm).toHaveBeenCalledWith('Documento ilegível');
  });

  it('starts empty again after it is closed', async () => {
    const user = userEvent.setup();
    const onExited = vi.fn();
    render(<Harness onExited={onExited} />);

    await user.click(screen.getByRole('button', { name: 'Reprovar cadastro' }));
    await user.type(screen.getByRole('textbox', { name: /motivo da reprovação/i }), 'Rascunho');
    await user.click(screen.getByRole('button', { name: 'Fechar reprovação de cadastro' }));

    await waitFor(() => expect(onExited).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole('button', { name: 'Reabrir' }));

    expect(await screen.findByRole('textbox', { name: /motivo da reprovação/i })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes from "Cancelar"', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
