import { describe, expect, it, vi } from 'vitest';
import type { ChangeEvent } from 'react';
import { muiInput, withLiveEmailFormat } from './formValidation';

function typed(value: string) {
  return { target: { value } } as ChangeEvent<HTMLInputElement>;
}

function liveEmail(invalid = false) {
  const handlers = {
    trigger: vi.fn(),
    clearErrors: vi.fn(),
    getFieldState: vi.fn(() => ({ invalid, isDirty: true, isTouched: true, isValidating: false })),
  };
  const field = { name: 'email' as const, ref: vi.fn(), onChange: vi.fn(), onBlur: vi.fn() };
  const props = withLiveEmailFormat(field, handlers as never);
  return { props, field, handlers };
}

describe('withLiveEmailFormat', () => {
  it('clears the e-mail error once the field is emptied, without validating it', () => {
    const { props, field, handlers } = liveEmail(true);

    props.onChange(typed('   '));

    expect(field.onChange).toHaveBeenCalled();
    expect(handlers.clearErrors).toHaveBeenCalledWith('email');
    expect(handlers.trigger).not.toHaveBeenCalled();
  });

  it('validates while the address still has no @', () => {
    const { props, handlers } = liveEmail();

    props.onChange(typed('ana'));

    expect(handlers.trigger).toHaveBeenCalledWith('email');
  });

  it('keeps re-validating an address that is currently invalid', () => {
    const { props, handlers } = liveEmail(true);

    props.onChange(typed('ana@'));

    expect(handlers.trigger).toHaveBeenCalledWith('email');
  });

  it('stays quiet while a well-formed address is typed', () => {
    const { props, handlers } = liveEmail(false);

    props.onChange(typed('ana@missao.org'));

    expect(handlers.trigger).not.toHaveBeenCalled();
    expect(handlers.clearErrors).not.toHaveBeenCalled();
  });
});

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
