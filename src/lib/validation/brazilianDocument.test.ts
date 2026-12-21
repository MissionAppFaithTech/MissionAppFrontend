import { describe, expect, it } from 'vitest';
import { isValidCnpj, isValidCpf, isValidCpfOrCnpj } from './brazilianDocument';

describe('brazilianDocument', () => {
  it('validates CPF length, repeated digits, and both check digits', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('12345678909')).toBe(true);
    expect(isValidCpf('123')).toBe(false);
    expect(isValidCpf('11111111111')).toBe(false);
    expect(isValidCpf('52998224705')).toBe(false);
    expect(isValidCpf('52998224720')).toBe(false);
  });

  it('validates CNPJ length, repeated digits, remainder < 2 and >= 2, and check digits', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('04.252.011/0001-10')).toBe(true);
    expect(isValidCnpj('123')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
    expect(isValidCnpj('11222333000191')).toBe(false);
    expect(isValidCnpj('11222333000180')).toBe(false);
  });

  it('dispatches CPF and CNPJ in isValidCpfOrCnpj', () => {
    expect(isValidCpfOrCnpj('529.982.247-25')).toBe(true);
    expect(isValidCpfOrCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCpfOrCnpj('12345')).toBe(false);
  });
});
