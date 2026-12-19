import type { ChangeEvent } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { changeProfilePicture, removeProfilePicture } from '@/services/profilePicture.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { SLOW_SEND_AFTER_MS, useProfilePictureChange } from './useProfilePictureChange';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

vi.mock('@/services/profilePicture.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/profilePicture.service')>()),
  changeProfilePicture: vi.fn(),
  removeProfilePicture: vi.fn(),
}));

const mockedChange = vi.mocked(changeProfilePicture);
const mockedRemove = vi.mocked(removeProfilePicture);

const photo = new File(['png'], 'foto.png', { type: 'image/png' });

/** The `change` event of the hidden file input. */
function fileEvent(file?: File) {
  const target = { files: file ? [file] : [], value: 'C:\\fakepath\\foto.png' };
  return { event: { target } as unknown as ChangeEvent<HTMLInputElement>, target };
}

function lastToast() {
  return useFeedbackStore.getState().current;
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useProfilePictureChange', () => {
  let previewCount = 0;

  beforeEach(() => {
    previewCount = 0;
    refresh.mockReset();
    mockedChange.mockReset();
    mockedRemove.mockReset();
    useFeedbackStore.setState({ current: null });
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => `blob:preview-${++previewCount}`),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows the saved photo and starts with everything closed', () => {
    const { result } = renderHook(() => useProfilePictureChange('https://cdn/foto.webp', 'acc-1'));

    expect(result.current).toMatchObject({
      photoUrl: 'https://cdn/foto.webp',
      hadPicture: true,
      previewUrl: undefined,
      dialog: { view: 'closed' },
      removal: 'closed',
      busy: false,
    });
  });

  it('ignores an empty file selection', () => {
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    const { event, target } = fileEvent();

    act(() => result.current.select(event));

    expect(target.value).toBe('');
    expect(result.current.dialog).toEqual({ view: 'closed' });
  });

  it('opens the error screen for a file that is not an image', () => {
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));

    act(() =>
      result.current.select(
        fileEvent(new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' })).event
      )
    );

    expect(result.current.dialog).toMatchObject({
      view: 'error',
      screen: { kind: 'invalid-file' },
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('asks to confirm a chosen photo with its preview, and frees the old preview', () => {
    const { result, unmount } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));

    act(() => result.current.select(fileEvent(photo).event));
    expect(result.current.dialog).toEqual({ view: 'confirm' });
    expect(result.current.previewUrl).toBe('blob:preview-1');

    act(() => result.current.select(fileEvent(photo).event));
    expect(result.current.previewUrl).toBe('blob:preview-2');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-2');
  });

  it('does nothing when asked to send before a photo is chosen', async () => {
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));

    await act(() => result.current.send());

    expect(mockedChange).not.toHaveBeenCalled();
  });

  it('sends a first photo, follows the stages and announces it was added', async () => {
    const pending = deferred<{ url: string | null }>();
    let reportStage: ((stage: 'preparing' | 'uploading' | 'finishing') => void) | undefined;
    mockedChange.mockImplementation(({ onStage }) => {
      reportStage = onStage;
      return pending.promise;
    });
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send();
    });
    expect(result.current.dialog).toEqual({ view: 'sending', stage: 'preparing', slow: false });
    expect(result.current.busy).toBe(true);

    act(() => reportStage?.('uploading'));
    expect(result.current.dialog).toMatchObject({ view: 'sending', stage: 'uploading' });

    await act(async () => {
      pending.resolve({ url: 'https://cdn/nova.webp' });
      await sending;
    });

    expect(result.current.dialog).toEqual({ view: 'closed' });
    expect(result.current.photoUrl).toBe('https://cdn/nova.webp');
    expect(lastToast()).toMatchObject({
      message: 'Foto de perfil adicionada com sucesso.',
      severity: 'success',
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('announces a replaced photo as updated', async () => {
    mockedChange.mockResolvedValue({ url: 'https://cdn/nova.webp' });
    const { result } = renderHook(() =>
      useProfilePictureChange('https://cdn/antiga.webp', 'acc-1')
    );
    act(() => result.current.select(fileEvent(photo).event));

    await act(() => result.current.send());

    expect(lastToast()?.message).toBe('Foto de perfil atualizada com sucesso.');
  });

  it('shows the preview while the server still processes the photo', async () => {
    mockedChange.mockResolvedValue({ url: null });
    const { result, rerender } = renderHook(({ url }) => useProfilePictureChange(url, 'acc-1'), {
      initialProps: { url: undefined as string | undefined },
    });
    act(() => result.current.select(fileEvent(photo).event));

    await act(() => result.current.send());

    expect(result.current.photoUrl).toBe('blob:preview-1');
    expect(lastToast()).toMatchObject({
      message: 'Foto enviada. Ela aparece em instantes.',
      severity: 'info',
    });

    // A refresh that still has no URL keeps the preview on screen…
    rerender({ url: '' });
    expect(result.current.photoUrl).toBe('blob:preview-1');

    // …and the processed photo replaces it once the server has it.
    rerender({ url: 'https://cdn/processada.webp' });
    expect(result.current.photoUrl).toBe('https://cdn/processada.webp');
  });

  it('tells the user a send is slow but still running', async () => {
    vi.useFakeTimers();
    const pending = deferred<{ url: string | null }>();
    mockedChange.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send();
    });
    act(() => vi.advanceTimersByTime(SLOW_SEND_AFTER_MS));
    expect(result.current.dialog).toMatchObject({ view: 'sending', slow: true });

    await act(async () => {
      pending.resolve({ url: 'https://cdn/nova.webp' });
      await sending;
    });
    expect(result.current.dialog).toEqual({ view: 'closed' });
  });

  it('drops the slow notice once a failed send ends', async () => {
    vi.useFakeTimers();
    const pending = deferred<{ url: string | null }>();
    mockedChange.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send();
    });
    await act(async () => {
      pending.reject(new ApiError('Erro', 500));
      await sending;
    });
    act(() => vi.advanceTimersByTime(SLOW_SEND_AFTER_MS));

    expect(result.current.dialog).toMatchObject({ view: 'error' });
  });

  it('blocks closing, choosing another file and a second send while sending', async () => {
    const pending = deferred<{ url: string | null }>();
    mockedChange.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send();
    });

    act(() => result.current.close());
    act(() => result.current.select(fileEvent(photo).event));
    act(() => result.current.askRemoval());
    await act(() => result.current.send());

    expect(result.current.dialog).toMatchObject({ view: 'sending' });
    expect(result.current.previewUrl).toBe('blob:preview-1');
    expect(result.current.removal).toBe('closed');
    expect(mockedChange).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ url: 'https://cdn/nova.webp' });
      await sending;
    });
  });

  it('asks before the tab is closed while a send is running', async () => {
    const pending = deferred<{ url: string | null }>();
    mockedChange.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send();
    });

    const during = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);

    await act(async () => {
      pending.resolve({ url: 'https://cdn/nova.webp' });
      await sending;
    });

    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('shows the error screen when the send fails and closes on request', async () => {
    mockedChange.mockRejectedValue(new ApiError('Muitas tentativas', 429));
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    await act(() => result.current.send());

    expect(result.current.dialog).toMatchObject({
      view: 'error',
      screen: { kind: 'rate-limited' },
    });
    expect(refresh).not.toHaveBeenCalled();

    act(() => result.current.close());
    expect(result.current.dialog).toEqual({ view: 'closed' });
  });

  it('closes quietly when the session ended during the send', async () => {
    mockedChange.mockRejectedValue(new ApiError('Sessão expirada', 401));
    const { result } = renderHook(() => useProfilePictureChange(undefined, 'acc-1'));
    act(() => result.current.select(fileEvent(photo).event));

    await act(() => result.current.send());

    expect(result.current.dialog).toEqual({ view: 'closed' });
  });

  it('removes the photo after confirmation', async () => {
    mockedRemove.mockResolvedValue();
    const { result, rerender } = renderHook(({ url }) => useProfilePictureChange(url, 'acc-1'), {
      initialProps: { url: 'https://cdn/foto.webp' as string | undefined },
    });

    act(() => result.current.askRemoval());
    expect(result.current.removal).toBe('confirm');

    await act(() => result.current.confirmRemoval());

    expect(result.current.removal).toBe('closed');
    expect(result.current.photoUrl).toBeUndefined();
    expect(result.current.hadPicture).toBe(false);
    expect(lastToast()?.message).toBe('Foto de perfil removida com sucesso.');
    expect(refresh).toHaveBeenCalledTimes(1);

    // The refreshed server data (no photo) takes over from the local state.
    rerender({ url: undefined });
    expect(result.current.photoUrl).toBeUndefined();
  });

  it('cancels the removal, unless it is already running', async () => {
    const pending = deferred<void>();
    mockedRemove.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useProfilePictureChange('https://cdn/foto.webp', 'acc-1'));

    act(() => result.current.askRemoval());
    act(() => result.current.cancelRemoval());
    expect(result.current.removal).toBe('closed');

    act(() => result.current.askRemoval());
    let removing: Promise<void> = Promise.resolve();
    act(() => {
      removing = result.current.confirmRemoval();
    });
    expect(result.current.removal).toBe('removing');
    expect(result.current.busy).toBe(true);

    act(() => result.current.cancelRemoval());
    await act(() => result.current.confirmRemoval());
    expect(result.current.removal).toBe('removing');
    expect(mockedRemove).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve();
      await removing;
    });
    expect(result.current.removal).toBe('closed');
  });

  it('reports a failed removal, or closes it when the session ended', async () => {
    mockedRemove.mockRejectedValueOnce(new ApiError('Falhou', 500));
    mockedRemove.mockRejectedValueOnce(new ApiError('Sessão expirada', 401));
    const { result } = renderHook(() => useProfilePictureChange('https://cdn/foto.webp', 'acc-1'));

    await act(() => result.current.confirmRemoval());
    expect(result.current.removal).toBe('failed');
    expect(result.current.photoUrl).toBe('https://cdn/foto.webp');

    await act(() => result.current.confirmRemoval());
    expect(result.current.removal).toBe('closed');
  });

  it('forgets the chosen photo and open dialogs when another account takes over', () => {
    const { result, rerender } = renderHook(
      ({ url, account }) => useProfilePictureChange(url, account),
      { initialProps: { url: 'https://cdn/a.webp', account: 'acc-1' } }
    );
    act(() => result.current.select(fileEvent(photo).event));
    act(() => result.current.askRemoval());

    rerender({ url: 'https://cdn/b.webp', account: 'acc-2' });

    expect(result.current).toMatchObject({
      photoUrl: 'https://cdn/b.webp',
      previewUrl: undefined,
      dialog: { view: 'closed' },
      removal: 'closed',
    });
  });
});
