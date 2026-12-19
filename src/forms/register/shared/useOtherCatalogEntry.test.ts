import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SELECT_OTHER } from '@/forms/register/options';
import { useOtherCatalogEntry } from './useOtherCatalogEntry';

describe('useOtherCatalogEntry', () => {
  it('keeps a regular catalog choice without opening the editor', () => {
    const { result } = renderHook(() => useOtherCatalogEntry());
    const setValue = vi.fn();

    act(() => result.current.selectValue('agency-1', '', setValue));

    expect(setValue).toHaveBeenCalledWith('agency-1');
    expect(result.current.open).toBe(false);
  });

  it('opens the editor for "other" and restores the previous choice when cancelled incomplete', () => {
    const { result } = renderHook(() => useOtherCatalogEntry());
    const setValue = vi.fn();

    act(() => result.current.selectValue(SELECT_OTHER, 'agency-1', setValue));
    expect(setValue).toHaveBeenLastCalledWith(SELECT_OTHER);
    expect(result.current.open).toBe(true);

    act(() => result.current.cancel(false, setValue));
    expect(result.current.open).toBe(false);
    expect(setValue).toHaveBeenLastCalledWith('agency-1');
  });

  it('remembers the choice before "other" even when "other" is picked again', () => {
    const { result } = renderHook(() => useOtherCatalogEntry());
    const setValue = vi.fn();

    act(() => result.current.selectValue(SELECT_OTHER, 'agency-1', setValue));
    act(() => result.current.selectValue(SELECT_OTHER, SELECT_OTHER, setValue));
    act(() => result.current.cancel(false, setValue));

    expect(setValue).toHaveBeenLastCalledWith('agency-1');
  });

  it('clears the field when there was no choice before "other"', () => {
    const { result } = renderHook(() => useOtherCatalogEntry());
    const setValue = vi.fn();

    act(() => result.current.selectValue(SELECT_OTHER, '', setValue));
    act(() => result.current.cancel(false, setValue));
    expect(setValue).toHaveBeenLastCalledWith('');
  });

  it('keeps the new entry when the editor is cancelled with complete details', () => {
    const { result } = renderHook(() => useOtherCatalogEntry());
    const setValue = vi.fn();

    act(() => result.current.selectValue(SELECT_OTHER, 'agency-1', setValue));
    setValue.mockClear();
    act(() => result.current.cancel(true, setValue));

    expect(setValue).not.toHaveBeenCalled();
    expect(result.current.open).toBe(false);
  });

  it('reopens and closes the editor on demand', () => {
    const { result } = renderHook(() => useOtherCatalogEntry());

    act(() => result.current.openEditor());
    expect(result.current.open).toBe(true);

    act(() => result.current.close());
    expect(result.current.open).toBe(false);
  });
});
