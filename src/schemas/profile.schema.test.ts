import { describe, expect, it } from 'vitest';
import { phoneDigits, samePhone, supporterEditSchema } from './profile.schema';

describe('samePhone', () => {
  it('ignores formatting', () => {
    expect(samePhone('+55 (21) 98765-4321', '+5521987654321')).toBe(true);
    expect(phoneDigits('+55 (21) 98765-4321')).toBe('5521987654321');
  });

  it('tells different numbers apart', () => {
    expect(samePhone('+5521987654321', '+5521987654320')).toBe(false);
    expect(samePhone('+5521987654321', '')).toBe(false);
    expect(samePhone('', '+5521987654321')).toBe(false);
  });

  it('treats a bare country code (up to 3 digits) as no phone', () => {
    expect(samePhone('+55', '')).toBe(true);
    expect(samePhone('+351', undefined)).toBe(true);
    expect(samePhone(undefined, '+1')).toBe(true);
    expect(samePhone('+3512', '')).toBe(false);
    expect(samePhone('+55', '+351')).toBe(true);
  });
});

describe('supporterEditSchema public contact', () => {
  const supporter = {
    username: 'ana_apoia',
    displayName: 'Ana Souza',
    bio: '',
    currentLocation: 'Niterói, RJ',
    publicEmail: '',
    publicPhone: '',
    showPublicEmail: false,
    showPublicPhone: false,
    allowWhatsappContact: false,
  };

  function issuesOf(data: typeof supporter) {
    const result = supporterEditSchema.safeParse(data);
    if (result.success) return {};
    return Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message]));
  }

  it('accepts empty contact details while nothing is shown', () => {
    expect(issuesOf(supporter)).toEqual({});
  });

  it('asks for a valid e-mail before showing it', () => {
    expect(issuesOf({ ...supporter, showPublicEmail: true })).toEqual({
      publicEmail: 'Informe um e-mail válido',
    });
    expect(
      issuesOf({ ...supporter, showPublicEmail: true, publicEmail: 'ana@missao.org' })
    ).toEqual({});
  });

  it('asks for a full phone before showing it or allowing WhatsApp', () => {
    expect(issuesOf({ ...supporter, showPublicPhone: true, publicPhone: '+55 21' })).toEqual({
      publicPhone: 'Informe um telefone válido',
    });
    expect(issuesOf({ ...supporter, allowWhatsappContact: true, publicPhone: '' })).toEqual({
      publicPhone: 'Informe um telefone válido',
    });
    expect(
      issuesOf({ ...supporter, allowWhatsappContact: true, publicPhone: '+55 21 98765-4321' })
    ).toEqual({});
  });
});
