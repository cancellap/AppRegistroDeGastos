import {
  clearErrorLog,
  errorMessage,
  formatErrorLog,
  reportError,
  useErrorLogStore,
} from '@/../src/feedback/error-log';

describe('registro de erros', () => {
  beforeEach(() => clearErrorLog());

  it('guarda o mais recente primeiro, com onde e o motivo real', () => {
    reportError('Mês: carregar', new Error('no such column: recurrence_id'));
    reportError('Gastos: editar', 'texto solto');
    const [last, first] = useErrorLogStore.getState().entries;
    expect(last).toMatchObject({ where: 'Gastos: editar', message: 'texto solto' });
    expect(first).toMatchObject({
      where: 'Mês: carregar',
      message: 'no such column: recurrence_id',
    });
    expect(first.at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('mantém só os 20 últimos', () => {
    for (let index = 1; index <= 25; index += 1) reportError('Teste', new Error(`erro ${index}`));
    const entries = useErrorLogStore.getState().entries;
    expect(entries).toHaveLength(20);
    expect(entries[0].message).toBe('erro 25');
    expect(entries[19].message).toBe('erro 6');
  });

  it('descreve erros que não são Error', () => {
    expect(errorMessage({ code: 19 })).toBe('{"code":19}');
    expect(errorMessage(undefined)).toBe('undefined');
  });

  it('monta o texto para compartilhar', () => {
    expect(
      formatErrorLog([
        { id: 2, at: '2026-12-15 10:00:00', where: 'B', message: 'segundo' },
        { id: 1, at: '2026-12-15 09:00:00', where: 'A', message: 'primeiro' },
      ]),
    ).toBe('2026-12-15 10:00:00 · B\nsegundo\n\n2026-12-15 09:00:00 · A\nprimeiro');
  });
});
