import { describe, expect, it, vi } from 'vitest';
import { muiInput } from './formValidation';

describe('muiInput', () => {
  it('hands the react-hook-form ref to the <input> of an MUI TextField', () => {
    const ref = vi.fn();
    const onChange = vi.fn();
    const onBlur = vi.fn();

    const props = muiInput({ name: 'title', ref, onChange, onBlur });

    expect(props).toEqual({ name: 'title', onChange, onBlur, inputRef: ref });
    expect(props).not.toHaveProperty('ref');
  });
});
