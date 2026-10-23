import { formatDateForDisplay, localDateString } from '@/../src/domain/date';
import { formatCents, isPositiveCents, parseCents } from '@/../src/domain/money';

describe('domínio do lançamento', () => {
  it('converte valor brasileiro sem ponto flutuante', () => {
    expect(parseCents('12,34')).toBe(1234);
    expect(Number.isInteger(parseCents('12,34'))).toBe(true);
    expect(formatCents(1234)).toBe('R$ 12,34');
    expect(parseCents('12,345')).toBeNull();
  });

  it('usa a data local, sem deslocamento UTC', () => {
    expect(localDateString(new Date(2026, 9, 23, 23, 59))).toBe('2026-10-23');
  });

  it('formata a virada de ano e o ano bissexto na data local', () => {
    expect(localDateString(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(localDateString(new Date(2028, 1, 29, 12, 0))).toBe('2028-02-29');
  });

  it('exibe a data persistida em português sem aplicar fuso horário', () => {
    expect(formatDateForDisplay('2026-10-23')).toBe('23/10/2026');
  });

  it('rejeita frações menores que um centavo', () => {
    expect(parseCents('12,345')).toBeNull();
    expect(parseCents('12.345')).toBeNull();
  });

  it('identifica valores que não podem virar gasto', () => {
    expect(parseCents('')).toBeNull();
    expect(parseCents('-1,00')).toBeNull();
    expect(parseCents('abc')).toBeNull();
    expect(isPositiveCents(parseCents('0,00'))).toBe(false);
    expect(isPositiveCents(parseCents('12,345'))).toBe(false);
    expect(parseCents('1 2,00')).toBeNull();
  });
});
