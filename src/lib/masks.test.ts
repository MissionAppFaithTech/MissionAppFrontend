import { describe, it, expect } from 'vitest';
import {
  maskBirthDate,
  maskCep,
  cepDigits,
  isCompleteBrazilianCep,
  maskCpfOrPassport,
  normalizeEmail,
  isValidEmail,
  isValidBirthDate,
  toIdentityPayload,
} from './masks';

describe('masks and validations utility', () => {
  describe('maskCep', () => {
    it('keeps only eight digits and inserts a hyphen', () => {
      expect(cepDigits('01310-100')).toBe('01310100');
      expect(maskCep('0131')).toBe('0131');
      expect(maskCep('01310100')).toBe('01310-100');
      expect(maskCep('01310100999')).toBe('01310-100');
      expect(isCompleteBrazilianCep('01310-100')).toBe(true);
      expect(isCompleteBrazilianCep('01310')).toBe(false);
    });
  });

  describe('maskBirthDate', () => {
    it('turns an autofilled ISO date into DD/MM/AAAA', () => {
      expect(maskBirthDate('1990-05-20')).toBe('20/05/1990');
    });

    it('formats short inputs correctly', () => {
      expect(maskBirthDate('')).toBe('');
      expect(maskBirthDate('1')).toBe('1');
      expect(maskBirthDate('12')).toBe('12');
    });

    it('formats partial date with day and month', () => {
      expect(maskBirthDate('120')).toBe('12/0');
      expect(maskBirthDate('1205')).toBe('12/05');
    });

    it('formats full date and limits to 8 digits', () => {
      expect(maskBirthDate('12051995')).toBe('12/05/1995');
      expect(maskBirthDate('12051995999')).toBe('12/05/1995');
      expect(maskBirthDate('12a05b1995')).toBe('12/05/1995');
    });
  });

  describe('maskCpfOrPassport', () => {
    it('masks CPF numbers as 000.000.000-00', () => {
      expect(maskCpfOrPassport('123')).toBe('123');
      expect(maskCpfOrPassport('1234')).toBe('123.4');
      expect(maskCpfOrPassport('123456')).toBe('123.456');
      expect(maskCpfOrPassport('1234567')).toBe('123.456.7');
      expect(maskCpfOrPassport('123456789')).toBe('123.456.789');
      expect(maskCpfOrPassport('12345678901')).toBe('123.456.789-01');
      expect(maskCpfOrPassport('1234567890199')).toBe('123.456.789-01');
    });

    it('handles passport alphanumeric inputs uppercase without special chars and limits to 20 chars', () => {
      expect(maskCpfOrPassport('ab123456')).toBe('AB123456');
      expect(maskCpfOrPassport('pass-1234')).toBe('PASS1234');
      expect(maskCpfOrPassport('abcdef12345678901234567890')).toBe('ABCDEF12345678901234');
    });
  });

  describe('normalizeEmail', () => {
    it('removes spaces and converts to lowercase', () => {
      expect(normalizeEmail(' User@Domain.COM ')).toBe('user@domain.com');
      expect(normalizeEmail('te st@ex ample.com')).toBe('test@example.com');
    });
  });

  describe('isValidEmail', () => {
    it('validates proper email formats', () => {
      expect(isValidEmail('test@example.com')).toBe(true);
      expect(isValidEmail('user.name+tag@domain.co.uk')).toBe(true);
      expect(isValidEmail('invalid-email')).toBe(false);
      expect(isValidEmail('test@')).toBe(false);
      expect(isValidEmail('@example.com')).toBe(false);
      expect(isValidEmail('test@domain')).toBe(false);
      expect(isValidEmail('a test@example.com')).toBe(false);
      expect(isValidEmail('test@example.com b')).toBe(false);
    });

    it('needs exactly one "@" and a dot inside the domain, not at its edges', () => {
      expect(isValidEmail('a@b@c.com')).toBe(false);
      expect(isValidEmail('a@.com')).toBe(false);
      expect(isValidEmail('a@com.')).toBe(false);
      expect(isValidEmail('a@b.c')).toBe(true);
    });

    it('answers fast on long hostile input (no backtracking)', () => {
      const hostile = `${'a'.repeat(50000)}@${'b.'.repeat(50000)}`;
      const started = performance.now();
      isValidEmail(`${hostile} `);
      expect(performance.now() - started).toBeLessThan(200);
    });
  });

  describe('isValidBirthDate', () => {
    it('validates real dates in DD/MM/YYYY format', () => {
      expect(isValidBirthDate('15/08/1990')).toBe(true);
      expect(isValidBirthDate('29/02/2024')).toBe(true); // leap year
    });

    it('rejects invalid or malformed dates', () => {
      expect(isValidBirthDate('31/02/2023')).toBe(false);
      expect(isValidBirthDate('29/02/2023')).toBe(false);
      expect(isValidBirthDate('31/04/2023')).toBe(false);
      expect(isValidBirthDate('31/06/2023')).toBe(false);
      expect(isValidBirthDate('31/09/2023')).toBe(false);
      expect(isValidBirthDate('31/11/2023')).toBe(false);
      expect(isValidBirthDate('32/01/2020')).toBe(false);
      expect(isValidBirthDate('15/13/2020')).toBe(false);
      expect(isValidBirthDate('15/00/2020')).toBe(false);
      expect(isValidBirthDate('00/01/2020')).toBe(false);
      expect(isValidBirthDate('15-08-1990')).toBe(false);
      expect(isValidBirthDate('x15/08/1990')).toBe(false);
      expect(isValidBirthDate('15/08/1990x')).toBe(false);
      expect(isValidBirthDate('invalid')).toBe(false);
    });
  });
});

describe('toIdentityPayload', () => {
  it('treats 11 digits as CPF and strips punctuation', () => {
    expect(toIdentityPayload('123.456.789-09')).toEqual({
      identityType: 'CPF',
      identityDocument: '12345678909',
    });
  });

  it('treats letters or other digit counts as passport, uppercased and compacted', () => {
    expect(toIdentityPayload(' fx-123456 ')).toEqual({
      identityType: 'PASSPORT',
      identityDocument: 'FX123456',
    });
    expect(toIdentityPayload('123456789')).toEqual({
      identityType: 'PASSPORT',
      identityDocument: '123456789',
    });
  });
});
