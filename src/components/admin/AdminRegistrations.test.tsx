import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { approveMissionary, listPendingMissionaries } from '@/services/admin.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { renderWithQuery } from '@/test/query';
import AdminRegistrations from './AdminRegistrations';

vi.mock('@/services/admin.service', () => ({
  listPendingMissionaries: vi.fn(),
  approveMissionary: vi.fn(),
}));

const person = (id: string, fullName: string) => ({
  id,
  fullName,
  username: fullName.toLowerCase().replace(' ', '.'),
  agency: { id: 'agency', name: 'Agência Esperança' },
  createdAt: '2026-12-30T01:30:00.000Z',
});
const [ana, bruno] = [person('1', 'Ana Silva'), person('2', 'Bruno Costa')];
const page = (missionaries: (typeof ana)[], nextCursor: string | null = null) => ({
  data: { missionaries },
  meta: { nextCursor, hasMore: nextCursor !== null },
});
const found = (...pages: ReturnType<typeof page>[]) => {
  for (const each of pages) vi.mocked(listPendingMissionaries).mockResolvedValueOnce(each);
};
const items = () => screen.getAllByRole('listitem');
const names = () => items().map((item) => within(item).getByRole('heading').textContent);

/** Opens the confirmation for one person and types a password. */
async function confirm(name: string, password: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `Aprovar cadastro de ${name}` }));
  const dialog = await screen.findByRole('dialog', { name: 'Aprovar cadastro' });
  if (password) await user.type(within(dialog).getByLabelText(/^Senha atual/), password);
  await user.click(within(dialog).getByRole('button', { name: 'Aprovar cadastro' }));
  return { user, dialog };
}

beforeEach(() => {
  vi.mocked(listPendingMissionaries).mockReset();
  vi.mocked(approveMissionary).mockReset().mockResolvedValue({ id: '1' });
  useFeedbackStore.setState(useFeedbackStore.getInitialState());
});

describe('AdminRegistrations', () => {
  it('shows who waits, with what identifies each one', async () => {
    found(page([ana, bruno]));
    renderWithQuery(<AdminRegistrations />);
    await screen.findByText('Ana Silva');
    expect(names()).toEqual(['Ana Silva', 'Bruno Costa']);
    expect(items()[0]).toHaveTextContent('@ana.silva');
    expect(items()[0]).toHaveTextContent('Agência Esperança');
    // 01:30 in UTC is still the day before in Brasília.
    expect(items()[0]).toHaveTextContent('29/12/2026 às 22:30');
  });

  it('says so when nobody waits', async () => {
    found(page([]));
    renderWithQuery(<AdminRegistrations />);
    expect(await screen.findByText('Nenhum cadastro aguarda aprovação')).toBeInTheDocument();
  });

  it('loads more on request, while there is more', async () => {
    found(page([ana], 'next'), page([bruno]));
    renderWithQuery(<AdminRegistrations />);
    await userEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => expect(names()).toEqual(['Ana Silva', 'Bruno Costa']));
    expect(vi.mocked(listPendingMissionaries).mock.calls).toEqual([[undefined], ['next']]);
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('offers another try when the list cannot be read', async () => {
    vi.mocked(listPendingMissionaries).mockRejectedValueOnce(new ApiError('Fora do ar', 503));
    found(page([ana]));
    renderWithQuery(<AdminRegistrations />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Fora do ar');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Ana Silva')).toBeInTheDocument();
  });
});

describe('approving', () => {
  it('approves one person with the password, tells it and takes them off the list', async () => {
    found(page([ana, bruno]), page([bruno]));
    const { queryClient } = renderWithQuery(<AdminRegistrations />);
    queryClient.setQueryData(['something else'], 'kept');
    await confirm('Ana Silva', 'my password');

    await waitFor(() => expect(names()).toEqual(['Bruno Costa']));
    // Only this list is read again.
    expect(queryClient.getQueryState(['something else'])?.isInvalidated).toBe(false);
    expect(approveMissionary).toHaveBeenCalledExactlyOnceWith('1', 'my password');
    expect(useFeedbackStore.getState().current?.message).toBe(
      'Cadastro aprovado. Avisaremos Ana Silva por e-mail.'
    );
    // The button that opened the dialog is gone: the focus goes to the list's title.
    const title = screen.getByRole('heading', { name: 'Cadastros pendentes' });
    await waitFor(() => expect(title).toHaveFocus());
    expect(title).toHaveAttribute('tabindex', '-1');
  });

  it('asks for the password before sending anything', async () => {
    found(page([ana]));
    renderWithQuery(<AdminRegistrations />);
    const { dialog } = await confirm('Ana Silva', '');
    const field = within(dialog).getByLabelText(/^Senha atual/);
    expect(field).toHaveAccessibleDescription('Informe a sua senha atual');
    expect(field).toHaveFocus();
    expect(approveMissionary).not.toHaveBeenCalled();
  });

  it('keeps the dialog and points at the field when the password is wrong', async () => {
    found(page([ana]));
    vi.mocked(approveMissionary).mockRejectedValueOnce(
      new ApiError('x', 422, { currentPassword: 'A senha atual está incorreta.' })
    );
    renderWithQuery(<AdminRegistrations />);
    const { dialog } = await confirm('Ana Silva', 'wrong');
    const field = within(dialog).getByLabelText(/^Senha atual/);
    await waitFor(() => expect(field).toHaveAccessibleDescription('A senha atual está incorreta.'));
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
    // Read once: the list was not asked again, so the person still waits behind the dialog.
    expect(listPendingMissionaries).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Aprovar cadastro' })).toBeInTheDocument();
  });

  it('waits when there were too many wrong passwords', async () => {
    found(page([ana]));
    vi.mocked(approveMissionary).mockRejectedValueOnce(
      new ApiError('Muitas tentativas.', 429, {}, 'E_TOO_MANY_REQUESTS', 90)
    );
    renderWithQuery(<AdminRegistrations />);
    const { dialog } = await confirm('Ana Silva', 'right');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Muitas tentativas.');
    expect(within(dialog).getByRole('button', { name: 'Aguarde 2 min' })).toBeDisabled();
  });

  it('forgets the password when the person gives up', async () => {
    found(page([ana]));
    vi.mocked(approveMissionary).mockRejectedValueOnce(new ApiError('Fora do ar', 503));
    renderWithQuery(<AdminRegistrations />);
    const { user, dialog } = await confirm('Ana Silva', 'typed');
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Aprovar cadastro de Ana Silva' }));
    expect(await screen.findByLabelText(/^Senha atual/)).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends once, and stays open until there is an answer', async () => {
    found(page([ana]));
    let answer = () => {};
    vi.mocked(approveMissionary).mockReturnValue(
      new Promise((resolve) => (answer = () => resolve({ id: '1' })))
    );
    renderWithQuery(<AdminRegistrations />);
    const { user, dialog } = await confirm('Ana Silva', 'right');
    await user.keyboard('{Escape}');
    await user.type(within(dialog).getByLabelText(/^Senha atual/), '{Enter}');

    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector('form')).toHaveAttribute('aria-busy', 'true');
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(approveMissionary).toHaveBeenCalledOnce();
    found(page([]));
    answer();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the password when the server fails, and drops the old message on a new try', async () => {
    found(page([ana]));
    vi.mocked(approveMissionary)
      .mockRejectedValueOnce(new ApiError('Fora do ar', 500))
      .mockReturnValueOnce(new Promise(() => {}));
    renderWithQuery(<AdminRegistrations />);
    const { user, dialog } = await confirm('Ana Silva', 'right');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Fora do ar');
    expect(within(dialog).getByLabelText(/^Senha atual/)).toHaveValue('right');
    expect(dialog.querySelector('form')).not.toHaveAttribute('aria-busy');

    await user.click(within(dialog).getByRole('button', { name: 'Aprovar cadastro' }));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(vi.mocked(approveMissionary).mock.calls).toEqual([
      ['1', 'right'],
      ['1', 'right'],
    ]);
  });

  it('says something even when the failure has no message', async () => {
    found(page([ana]));
    vi.mocked(approveMissionary).mockRejectedValueOnce(new Error(''));
    renderWithQuery(<AdminRegistrations />);
    const { dialog } = await confirm('Ana Silva', 'right');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Não foi possível aprovar o cadastro.'
    );
  });

  it('gives the focus back to the button of whoever was not approved', async () => {
    found(page([ana, bruno]), page([bruno]));
    renderWithQuery(<AdminRegistrations />);
    const { user } = await confirm('Ana Silva', 'right');
    const title = screen.getByRole('heading', { name: 'Cadastros pendentes', hidden: true });
    await waitFor(() => expect(title).toHaveFocus());

    // The approval before this one must not decide where the focus goes now.
    const button = screen.getByRole('button', { name: 'Aprovar cadastro de Bruno Costa' });
    await user.click(button);
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('takes the message away when the wait is over', async () => {
    found(page([ana]));
    vi.mocked(approveMissionary).mockRejectedValueOnce(
      new ApiError('Muitas tentativas.', 429, {}, 'E_TOO_MANY_REQUESTS', 1)
    );
    renderWithQuery(<AdminRegistrations />);
    const { dialog } = await confirm('Ana Silva', 'right');
    expect(await within(dialog).findByText('Muitas tentativas.')).toBeInTheDocument();
    await waitFor(
      () => expect(within(dialog).queryByText('Muitas tentativas.')).not.toBeInTheDocument(),
      { timeout: 4000 }
    );
    expect(within(dialog).getByRole('button', { name: 'Aprovar cadastro' })).toBeEnabled();
  });

  it('never lets the browser send the form by itself', async () => {
    found(page([ana]));
    renderWithQuery(<AdminRegistrations />);
    const { dialog } = await confirm('Ana Silva', '');
    expect(fireEvent.submit(dialog.querySelector('form')!)).toBe(false);
  });
});
