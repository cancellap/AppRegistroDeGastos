import { formatDateForDisplay, localDateString, shiftDateString } from '@/../src/domain/date';
import { formatCents, isPositiveCents, parseCents } from '@/../src/domain/money';
import { calculateMonthSummary } from '@/../src/domain/month';
import { useLaunchDateStore } from '@/../src/stores/launch-date';

describe('domínio do lançamento', () => {
  it('soma entradas monetárias sem arredondamento binário de reais', () => {
    expect(parseCents('0,10')! + parseCents('0,20')!).toBe(30);
  });

  it('arredonda somente a exibição monetária para duas casas decimais', () => {
    expect(formatCents(1234.5)).toBe('R$ 12,35');
  });

  it.each([
    [new Date(2026, 0, 31, 23, 59), '2026-01-31'],
    [new Date(2026, 1, 1, 0, 0), '2026-02-01'],
    [new Date(2026, 11, 31, 23, 59), '2026-12-31'],
    [new Date(2027, 0, 1, 0, 0), '2027-01-01'],
    [new Date(2028, 1, 29, 23, 59), '2028-02-29'],
    [new Date(2028, 2, 1, 0, 0), '2028-03-01'],
  ])('gera a chave local AAAA-MM-DD para %s como %s', (date, expected) => {
    expect(localDateString(date)).toBe(expected);
  });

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

  it('desloca dias civis em virada de mês e ano sem converter a data para UTC', () => {
    expect(shiftDateString('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDateString('2028-03-01', -1)).toBe('2028-02-29');
    expect(shiftDateString('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('mantém a data escolhida no mesmo dia e redefine para hoje ao observar outro dia', () => {
    useLaunchDateStore.setState({ date: '2026-10-22', observedToday: '2026-10-23' });

    useLaunchDateStore.getState().refreshToday('2026-10-23');
    expect(useLaunchDateStore.getState().date).toBe('2026-10-22');

    useLaunchDateStore.getState().refreshToday('2026-10-24');
    expect(useLaunchDateStore.getState().date).toBe('2026-10-24');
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

describe('resumo do mês', () => {
  it('calcula livre para gastar e coloca categoria estourada primeiro', () => {
    const summary = calculateMonthSummary(320000, [
      { categoryId: 1, categoryName: 'Lazer', plannedCents: 35000, spentCents: 40000 },
      { categoryId: 2, categoryName: 'Transporte', plannedCents: 35000, spentCents: 10000 },
      { categoryId: 3, categoryName: 'Poupança', plannedCents: 150000, spentCents: 0 },
    ]);

    expect(summary.freeToSpendCents).toBe(20000);
    expect(summary.categories[0]).toMatchObject({
      categoryName: 'Lazer',
      differenceCents: -5000,
    });
  });

  it('recolhe categoria sem planejado e sem gasto', () => {
    const summary = calculateMonthSummary(100000, [
      { categoryId: 1, categoryName: 'Celular', plannedCents: 0, spentCents: 0 },
      { categoryId: 2, categoryName: 'Casa', plannedCents: 10000, spentCents: 1000 },
    ]);

    expect(
      summary.categories.find((category) => category.categoryName === 'Celular')?.collapsed,
    ).toBe(true);
  });

  it('não trata poupança acima da meta como categoria estourada', () => {
    const summary = calculateMonthSummary(300000, [
      { categoryId: 1, categoryName: 'Casa', plannedCents: 10000, spentCents: 5000 },
      {
        categoryId: 2,
        categoryName: 'Reserva',
        plannedCents: 50000,
        spentCents: 80000,
        savings: true,
      },
      { categoryId: 3, categoryName: 'Lazer', plannedCents: 10000, spentCents: 12000 },
    ]);

    expect(summary.categories.map((category) => category.categoryName)).toEqual([
      'Lazer',
      'Casa',
      'Reserva',
    ]);
    // Reserva é poupança marcada explicitamente: fica fora do livre para gastar.
    expect(summary.freeToSpendCents).toBe(3000);
  });
});
