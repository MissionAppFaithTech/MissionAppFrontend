import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AdminRegistrationsProvider, { useAdminRegistrations } from './AdminRegistrationsProvider';

describe('AdminRegistrationsProvider', () => {
  it('keeps the review of a registration for every reader of the list', () => {
    const { result } = renderHook(() => useAdminRegistrations(), {
      wrapper: AdminRegistrationsProvider,
    });
    const pending = result.current.records.find((record) => record.status === 'pending')!;

    act(() => result.current.review(pending.id, 'rejected', 'Documentos ilegíveis'));

    expect(result.current.records.find((record) => record.id === pending.id)).toMatchObject({
      status: 'rejected',
    });
  });

  it('fails loudly when used outside the admin layout', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAdminRegistrations())).toThrow(
      'AdminRegistrationsProvider is required'
    );
    vi.restoreAllMocks();
  });
});
