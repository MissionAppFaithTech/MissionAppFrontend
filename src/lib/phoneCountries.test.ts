import { describe, expect, it } from 'vitest';
import {
  formatPhoneDisplay,
  getCountryFlag,
  getPhoneCountry,
  isValidPhoneNumber,
  maskPhoneNumber,
  phoneCountries,
  type PhoneCountryCode,
} from './phoneCountries';

describe('getCountryFlag', () => {
  it('builds the regional indicator flag from a two-letter ISO code', () => {
    expect(getCountryFlag('br')).toBe('🇧🇷');
    expect(getCountryFlag('US')).toBe('🇺🇸');
  });

  it('falls back to the globe for "other" and for malformed codes', () => {
    expect(getCountryFlag('OTHER')).toBe('🌐');
    expect(getCountryFlag('BRA')).toBe('🌐');
    expect(getCountryFlag('')).toBe('🌐');
  });
});

describe('getPhoneCountry', () => {
  it('returns the matching country configuration', () => {
    expect(getPhoneCountry('PT')).toMatchObject({ name: 'Portugal', dialCode: '+351' });
  });

  it('falls back to Brazil for an unknown code', () => {
    expect(getPhoneCountry('XX' as PhoneCountryCode)).toBe(phoneCountries[0]);
    expect(phoneCountries[0].code).toBe('BR');
  });
});

describe('maskPhoneNumber', () => {
  const cases: Array<[PhoneCountryCode, string, string]> = [
    ['BR', '', ''],
    ['BR', '1', '(1'],
    ['BR', '11', '(11'],
    ['BR', '119876', '(11) 9876'],
    ['BR', '1198765', '(11) 9876-5'],
    ['BR', '1132165432', '(11) 3216-5432'],
    ['BR', '(11) 98765-4321', '(11) 98765-4321'],
    ['BR', '119876543210', '(11) 98765-4321'],
    ['US', '', ''],
    ['US', '555', '(555'],
    ['US', '555123', '(555) 123'],
    ['US', '55512345679', '(555) 123-4567'],
    ['MX', '5512345678', '(551) 234-5678'],
    ['CO', '3001234567', '(300) 123-4567'],
    ['PT', '912', '912'],
    ['PT', '9123', '912 3'],
    ['PT', '9123456789', '912 345 678'],
    ['AR', '', ''],
    ['AR', '11', '(11'],
    ['AR', '111234', '(11) 1234'],
    ['AR', '1112345678', '(11) 1234-5678'],
    ['PY', '', ''],
    ['PY', '981', '(981'],
    ['PY', '981123', '(981) 123'],
    ['PY', '981123456', '(981) 123-456'],
    ['ES', '612', '612'],
    ['ES', '61234', '612 34'],
    ['ES', '6123456', '612 34 56'],
    ['ES', '6123456789', '612 34 56 78'],
    ['GB', '07123', '07123'],
    ['GB', '07123456789', '07123 456789'],
    ['DE', '1512', '1512'],
    ['DE', '15123456789', '1512 3456789'],
    ['FR', '06', '06'],
    ['FR', '061', '06 1'],
    ['FR', '06123456789', '06 12 34 56 78'],
    ['OTHER', '1234567', '123 456 7'],
    ['OTHER', '1234567890123456', '123 456 789 012 345'],
  ];

  it.each(cases)('masks %s "%s" as "%s"', (country, input, expected) => {
    expect(maskPhoneNumber(input, country)).toBe(expected);
  });
});

describe('isValidPhoneNumber', () => {
  it('accepts Brazilian landlines (10) and mobiles (11) only', () => {
    expect(isValidPhoneNumber('(11) 3216-5432', 'BR')).toBe(true);
    expect(isValidPhoneNumber('(11) 98765-4321', 'BR')).toBe(true);
    expect(isValidPhoneNumber('119876543', 'BR')).toBe(false);
  });

  it('requires at least 8 digits for other countries', () => {
    expect(isValidPhoneNumber('1234 5678', 'OTHER')).toBe(true);
    expect(isValidPhoneNumber('1234567', 'OTHER')).toBe(false);
  });

  it('requires the exact digit count of the selected country', () => {
    expect(isValidPhoneNumber('(555) 123-4567', 'US')).toBe(true);
    expect(isValidPhoneNumber('555123456', 'US')).toBe(false);
  });
});

describe('formatPhoneDisplay', () => {
  it('prefixes the dial code to the masked number', () => {
    expect(formatPhoneDisplay({ country: 'BR', number: '11987654321' })).toBe(
      '+55 (11) 98765-4321'
    );
    expect(formatPhoneDisplay({ country: 'PT', number: '912 345 678' })).toBe('+351 912 345 678');
  });

  it('shows nothing when there are no digits', () => {
    expect(formatPhoneDisplay({ country: 'BR', number: '' })).toBe('');
    expect(formatPhoneDisplay({ country: 'US', number: '()-' })).toBe('');
  });
});
