import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { useSupporterRegisterStore } from './supporterRegisterStore';
import * as accountService from '@/services/account.service';
import * as catalogService from '@/services/catalog.service';
import { EMPTY_FAITH_COMMUNITY, SELECT_OTHER } from '@/forms/register/options';
import { ApiError } from '@/lib/api/client';

vi.mock('@/services/account.service', () => ({
  registerAccount: vi.fn().mockResolvedValue({ id: 'acc-2' }),
  toApiGender: vi.fn((g) => (g === 'feminino' ? 'FEMALE' : 'MALE')),
  toE164Phone: vi.fn((p) => p.replace(/\D/g, '')),
}));

vi.mock('@/services/catalog.service', () => ({
  createFaithCommunity: vi.fn().mockResolvedValue({ id: 'fc-2' }),
}));

describe('supporterRegisterStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSupporterRegisterStore.getState().reset();
  });

  it('starts on step 1 with empty formData', () => {
    const state = useSupporterRegisterStore.getState();
    expect(state.step).toBe(1);
    expect(state.formData).toEqual({});
  });

  it('progresses to step 2 on completeStep1', () => {
    const { completeStep1 } = useSupporterRegisterStore.getState();

    completeStep1({
      fullName: 'Maria Apoiadora',
      birthDate: '1995-05-10',
      gender: 'feminino',
      phone: '11988888888',
      email: 'maria@example.com',
      faithCommunity: 'comunidade-1',
      communityDetails: EMPTY_FAITH_COMMUNITY,
    });

    const state = useSupporterRegisterStore.getState();
    expect(state.step).toBe(2);
    expect(state.formData.fullName).toBe('Maria Apoiadora');
    expect(state.formData.email).toBe('maria@example.com');
  });

  it('navigates back using goBack', () => {
    useSupporterRegisterStore.setState({ step: 2 });
    useSupporterRegisterStore.getState().goBack();
    expect(useSupporterRegisterStore.getState().step).toBe(1);

    useSupporterRegisterStore.getState().goBack();
    expect(useSupporterRegisterStore.getState().step).toBe(1);
  });

  it('calls registerAccount and advances to step 3 on completeStep2', async () => {
    useSupporterRegisterStore.setState({
      formData: {
        fullName: 'Maria Apoiadora',
        birthDate: '1995-05-10',
        gender: 'feminino',
        phone: '11988888888',
        email: 'maria@example.com',
        faithCommunity: 'comunidade-1',
        communityDetails: EMPTY_FAITH_COMMUNITY,
      },
      step: 2,
    });

    await useSupporterRegisterStore.getState().completeStep2({
      username: 'mariaapoiadora',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
    });

    expect(accountService.registerAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'Maria Apoiadora',
        username: 'mariaapoiadora',
        email: 'maria@example.com',
      })
    );
    expect(useSupporterRegisterStore.getState().step).toBe(3);
  });

  describe('API rejections on completeStep2', () => {
    const personalData = {
      fullName: 'Maria Apoiadora',
      birthDate: '10/05/1995',
      gender: 'feminino' as const,
      phone: '11988888888',
      email: 'maria@example.com',
      faithCommunity: '',
      communityDetails: EMPTY_FAITH_COMMUNITY,
    };
    const credentials = {
      username: 'mariaapoiadora',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
    };

    it('goes back to step 1 with the error of a personal field', async () => {
      useSupporterRegisterStore.setState({ formData: personalData, step: 2 });
      vi.mocked(accountService.registerAccount).mockRejectedValueOnce(
        new ApiError('Validation failure', 422, {
          email: 'Este e-mail já está em uso',
          fullName: 'Nome inválido',
        })
      );

      await expect(
        useSupporterRegisterStore.getState().completeStep2(credentials)
      ).resolves.toBeUndefined();

      expect(useSupporterRegisterStore.getState()).toMatchObject({
        step: 1,
        stepErrors: { email: 'Este e-mail já está em uso', fullName: 'Nome inválido' },
      });
      expect(catalogService.createFaithCommunity).not.toHaveBeenCalled();
    });

    it('rethrows credential errors and stays on step 2', async () => {
      useSupporterRegisterStore.setState({ formData: personalData, step: 2 });
      const error = new ApiError('Validation failure', 422, { password: 'Senha fraca' });
      vi.mocked(accountService.registerAccount).mockRejectedValueOnce(error);

      await expect(useSupporterRegisterStore.getState().completeStep2(credentials)).rejects.toBe(
        error
      );
      expect(useSupporterRegisterStore.getState().step).toBe(2);
    });

    it('rethrows errors that are not about a field', async () => {
      useSupporterRegisterStore.setState({ formData: personalData, step: 2 });
      vi.mocked(accountService.registerAccount).mockRejectedValueOnce(new Error('Rede'));

      await expect(useSupporterRegisterStore.getState().completeStep2(credentials)).rejects.toThrow(
        'Rede'
      );
      expect(useSupporterRegisterStore.getState().step).toBe(2);
    });
  });

  it('creates custom community when SELECT_OTHER is chosen', async () => {
    useSupporterRegisterStore.setState({
      formData: {
        fullName: 'Maria Apoiadora',
        birthDate: '1995-05-10',
        gender: 'feminino',
        phone: '11988888888',
        email: 'maria@example.com',
        faithCommunity: SELECT_OTHER,
        communityDetails: { ...EMPTY_FAITH_COMMUNITY, name: 'Igreja Local' },
      },
      step: 2,
    });

    await useSupporterRegisterStore.getState().completeStep2({
      username: 'mariaapoiadora',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
    });

    expect(catalogService.createFaithCommunity).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Igreja Local' })
    );

    // Verify password is stripped from store formData for security
    const currentFormData = useSupporterRegisterStore.getState().formData as Record<
      string,
      unknown
    >;
    expect(currentFormData.password).toBeUndefined();
    expect(currentFormData.confirmPassword).toBeUndefined();
  });

  it('throws error if personal data is missing on completeStep2', async () => {
    useSupporterRegisterStore.setState({ formData: {}, step: 2 });

    await expect(
      useSupporterRegisterStore.getState().completeStep2({
        username: 'test',
        password: 'Pass',
        confirmPassword: 'Pass',
      })
    ).rejects.toThrow('Complete os dados pessoais antes de finalizar o cadastro');
  });

  it('persists the draft to sessionStorage (not localStorage) without confidential PII or passwords', () => {
    window.localStorage.clear();
    useSupporterRegisterStore.setState({
      step: 2,
      formData: {
        fullName: 'Maria Apoiadora',
        email: 'maria@example.com',
        phone: '+5511988888888',
        birthDate: '10/05/1995',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
      },
    });

    const raw = window.sessionStorage.getItem('missionapp_supporter_register_v1');
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).state).toEqual({ step: 2, formData: { fullName: 'Maria Apoiadora' } });
    expect(raw).not.toContain('maria@example.com');
    expect(raw).not.toContain('988888888');
    expect(raw).not.toContain('10/05/1995');
    expect(raw).not.toContain('StrongPassword123!');
    expect(window.localStorage.getItem('missionapp_supporter_register_v1')).toBeNull();

    useSupporterRegisterStore.getState().reset();
    expect(window.sessionStorage.getItem('missionapp_supporter_register_v1')).toBeNull();
  });

  it('does not persist step 3 in storage so returning to register starts fresh', () => {
    useSupporterRegisterStore.setState({ step: 3, formData: { fullName: 'Maria' } });
    useSupporterRegisterStore.getState().reset();
    expect(useSupporterRegisterStore.getState().step).toBe(1);
    expect(useSupporterRegisterStore.getState().formData).toEqual({});
  });
});

describe('supporterRegisterStore draft edits', () => {
  beforeEach(() => {
    useSupporterRegisterStore.getState().reset();
    window.sessionStorage.clear();
  });

  it('merges partial form data and jumps to a step', () => {
    const { updateFormData, setStep } = useSupporterRegisterStore.getState();

    updateFormData({ fullName: 'Ana Apoiadora' });
    updateFormData({ email: 'ana@missao.org' });
    setStep(2);

    expect(useSupporterRegisterStore.getState()).toMatchObject({
      step: 2,
      formData: { fullName: 'Ana Apoiadora', email: 'ana@missao.org' },
    });
  });
});

describe('supporterRegisterStore without a browser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('keeps the draft in memory only during server rendering', async () => {
    window.sessionStorage.clear();
    vi.resetModules();
    vi.stubGlobal('window', undefined);
    const { useSupporterRegisterStore: serverStore } = await import('./supporterRegisterStore');

    serverStore.getState().updateFormData({ fullName: 'Ana Servidor' });

    expect(serverStore.getState().formData).toMatchObject({ fullName: 'Ana Servidor' });
    vi.unstubAllGlobals();
    expect(window.sessionStorage.getItem('missionapp_supporter_register_v1')).toBeNull();
  });
});
