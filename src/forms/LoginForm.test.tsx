import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { expectWaitThenRetry, limitedFor1s } from '@/test/retryWait';
import { login } from '@/services/auth.service';
import LoginForm from './LoginForm';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
let mockSearchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/services/auth.service', () => ({
  login: vi.fn().mockResolvedValue({
    user: { id: '1', fullName: 'Teste', email: 'teste@missionapp.com', role: 'MISSIONARY' },
  }),
}));

const mockClearUserStores = vi.fn();
vi.mock('@/stores/sessionStore', () => ({
  clearUserStores: () => mockClearUserStores(),
}));

describe('LoginForm component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
  });

  it('renders email and password inputs with submit button', () => {
    render(<LoginForm />);

    expect(screen.getByPlaceholderText('seu@email.com')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Sua senha')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /esqueceu sua senha\?/i })).toBeInTheDocument();
  });

  it('does not show required errors until submit', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByPlaceholderText('seu@email.com'));
    await user.tab();
    await user.click(screen.getByPlaceholderText('Sua senha'));
    await user.tab();

    expect(screen.queryByText(/informe seu e-mail/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/informe sua senha/i)).not.toBeInTheDocument();
  });

  it('shows the @ error while typing an email without it', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'email-sem-arroba');

    expect(await screen.findByText(/inclua um @ no e-mail/i)).toBeInTheDocument();
    expect(screen.queryByText(/informe sua senha/i)).not.toBeInTheDocument();
  });

  it('displays field validation errors when submitting empty fields', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText(/informe seu e-mail/i)).toBeInTheDocument();
    expect(await screen.findByText(/informe sua senha/i)).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('submits form with credentials and triggers redirection', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');

    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/profile');
    });
    expect(mockClearUserStores).toHaveBeenCalled();
  });

  it('sends a supporter to the supporter area', async () => {
    const { login } = await import('@/services/auth.service');
    vi.mocked(login).mockResolvedValueOnce({
      user: { role: 'SUPPORTER' },
    });
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'a@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/profile/supporter'));
  });

  it('returns to a safe ?next= path and ignores external redirects', async () => {
    mockSearchParams = new URLSearchParams('next=/profile/about/edit');
    const user = userEvent.setup();
    const { unmount } = render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/profile/about/edit'));
    unmount();

    mockPush.mockClear();
    mockSearchParams = new URLSearchParams('next=//evil.example.com');
    render(<LoginForm />);
    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/profile'));
  });

  it('tells the user when the session expired', () => {
    mockSearchParams = new URLSearchParams('reason=expired');
    render(<LoginForm />);

    expect(screen.getByRole('status')).toHaveTextContent(/sua sessão expirou/i);
  });

  it('says that another tab is finishing the sign-in', async () => {
    const { login } = await import('@/services/auth.service');
    vi.mocked(login).mockImplementationOnce((_data, waiting) => {
      waiting?.();
      return new Promise(() => {});
    });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText(/^e-mail/i), 'ana@example.com');
    await user.type(screen.getByLabelText(/^senha/i), 'uma-senha-longa');
    await user.click(screen.getByRole('button', { name: /^entrar$/i }));
    expect(await screen.findByText('Finalizando login em outra aba…')).toBeInTheDocument();
  });

  it('tells who left without a confirmation of the server', () => {
    mockSearchParams = new URLSearchParams('reason=unconfirmed');
    render(<LoginForm />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Você saiu deste navegador. Não conseguimos confirmar o encerramento no servidor. Se suspeitar de acesso indevido, entre em um aparelho confiável e use Encerrar todas as sessões.'
    );
  });

  it('says before the password when this browser cannot keep a key', async () => {
    const blocked = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    render(<LoginForm />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este navegador não permite entrar com segurança. Atualize-o ou saia do modo privado e tente de novo.'
    );
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled();
    blocked.mockRestore();
  });

  it('toggles password visibility', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    const toggleButton = screen.getByRole('button', { name: /mostrar senha/i });
    expect(toggleButton).toBeInTheDocument();

    const password = screen.getByPlaceholderText('Sua senha');
    expect(password).toHaveAttribute('type', 'password');
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggleButton);
    expect(screen.getByRole('button', { name: /ocultar senha/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(password).toHaveAttribute('type', 'text');
  });

  it('renders modern, informative Portuguese error alert when login fails with invalid credentials', async () => {
    const { login } = await import('@/services/auth.service');
    vi.mocked(login).mockRejectedValueOnce(new Error('Invalid user credentials'));

    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'usuario@errado.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaErrada123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'E-mail ou senha incorretos. Verifique os dados e tente novamente.'
    );
    expect(screen.queryByText('Invalid user credentials')).not.toBeInTheDocument();
  });

  it.each([
    ['Invalid credentials', 'E-mail ou senha incorretos. Verifique os dados e tente novamente.'],
    ['Credenciais inválidas', 'E-mail ou senha incorretos. Verifique os dados e tente novamente.'],
    ['E_INVALID_CREDENTIALS', 'E-mail ou senha incorretos. Verifique os dados e tente novamente.'],
    ['Senha incorreta', 'E-mail ou senha incorretos. Verifique os dados e tente novamente.'],
    [
      'Account locked',
      'Conta temporariamente bloqueada. Aguarde alguns instantes ou redefina sua senha.',
    ],
    [
      'Conta bloqueada',
      'Conta temporariamente bloqueada. Aguarde alguns instantes ou redefina sua senha.',
    ],
    ['User not found', 'Não encontramos uma conta com esse e-mail.'],
    ['Usuário não encontrado', 'Não encontramos uma conta com esse e-mail.'],
    ['Falha de conexão', 'Não foi possível comunicar com o servidor. Tente novamente.'],
    ['Erro no servidor', 'Não foi possível comunicar com o servidor. Tente novamente.'],
    ['Network error', 'Não foi possível comunicar com o servidor. Tente novamente.'],
    ['Failed to fetch', 'Não foi possível comunicar com o servidor. Tente novamente.'],
    ['Limite de tentativas atingido', 'Limite de tentativas atingido'],
    ['', 'Não foi possível entrar. Verifique seus dados e tente novamente.'],
  ])('translates the login error "%s" into a friendly message', async (message, expected) => {
    const { login } = await import('@/services/auth.service');
    vi.mocked(login).mockRejectedValueOnce(new Error(message));
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows the generic failure when the login rejects with a non-Error value', async () => {
    const { login } = await import('@/services/auth.service');
    vi.mocked(login).mockRejectedValueOnce('boom');
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao autenticar');
  });

  it('replaces the expired-session notice with the error once a login fails', async () => {
    mockSearchParams = new URLSearchParams('reason=expired');
    const { login } = await import('@/services/auth.service');
    vi.mocked(login).mockRejectedValueOnce(new Error('Invalid credentials'));
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/sua sessão expirou/i)).not.toBeInTheDocument();
  });

  it('shows a busy submit button while the login request is pending', async () => {
    const { login } = await import('@/services/auth.service');
    let resolveLogin: (value: Awaited<ReturnType<typeof login>>) => void = () => {};
    vi.mocked(login).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLogin = resolve;
      })
    );
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'teste@missionapp.com');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'SenhaForte123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('button', { name: /entrando/i })).toBeDisabled();
    expect(screen.getByPlaceholderText('Sua senha')).toBeDisabled();

    resolveLogin({
      user: { id: '1', fullName: 'Teste', email: 'teste@missionapp.com', role: 'MISSIONARY' },
    } as Awaited<ReturnType<typeof login>>);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/profile'));
  });

  it('keeps the caret in the password field when toggling its visibility', async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      });
    const user = userEvent.setup();
    render(<LoginForm />);

    const password = screen.getByPlaceholderText<HTMLInputElement>('Sua senha');
    await user.type(password, 'Senha123');
    password.setSelectionRange(2, 4);

    await user.click(screen.getByRole('button', { name: /mostrar senha/i }));
    password.blur();
    password.setSelectionRange(0, 0);
    frames.forEach((frame) => frame(0));

    expect(password).toHaveFocus();
    expect(password.selectionStart).toBe(2);
    expect(password.selectionEnd).toBe(4);
    raf.mockRestore();
  });

  it('does not try to focus the password field after the form unmounts', async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      });
    const user = userEvent.setup();
    const { unmount } = render(<LoginForm />);

    await user.click(screen.getByRole('button', { name: /mostrar senha/i }));
    unmount();

    expect(frames).toHaveLength(1);
    expect(() => frames[0](0)).not.toThrow();
    raf.mockRestore();
  });

  it('shows the wait on the button when the API limits the login, without resending', async () => {
    vi.mocked(login).mockRejectedValueOnce(limitedFor1s());
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByPlaceholderText('seu@email.com'), 'ana@missao.org');
    await user.type(screen.getByPlaceholderText('Sua senha'), 'Senha@123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas');
    await expectWaitThenRetry(/^Entrar$/, vi.mocked(login));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('seu@email.com')).toHaveValue('ana@missao.org');
  });
});
