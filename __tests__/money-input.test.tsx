import { fireEvent, render } from '@testing-library/react-native';
import { useState } from 'react';

import {
  applyMoneyInput,
  formatMoneyInputDisplay,
  MONEY_INPUT_MAX_DIGITS,
} from '@/../src/domain/money';
import { MoneyInput } from '@/components/ui/money-input';

/** Simula o teclado: cada tecla acrescenta ao texto exibido, como o campo faz com o cursor no fim. */
function typeKeys(keys: string[], start = ''): string[] {
  const shown: string[] = [];
  let value = start;
  for (const key of keys) {
    const display = formatMoneyInputDisplay(value);
    const text = key === 'Backspace' ? display.slice(0, -1) : display + key;
    value = applyMoneyInput(value, text);
    shown.push(formatMoneyInputDisplay(value));
  }
  return shown;
}

describe('máscara de valor (centavos pela direita)', () => {
  it('preenche da direita para a esquerda: 5, 0, 0, 0 vira R$ 50,00', () => {
    expect(typeKeys(['5', '0', '0', '0'])).toEqual(['R$ 0,05', 'R$ 0,50', 'R$ 5,00', 'R$ 50,00']);
  });

  it('apagar remove o último dígito até ficar vazio', () => {
    expect(typeKeys(['Backspace', 'Backspace', 'Backspace', 'Backspace'], '50,00')).toEqual([
      'R$ 5,00',
      'R$ 0,50',
      'R$ 0,05',
      '',
    ]);
  });

  it('usa separador de milhar e guarda no formato do app', () => {
    expect(applyMoneyInput('', '123456')).toBe('1234,56');
    expect(formatMoneyInputDisplay('1234,56')).toBe('R$ 1.234,56');
    expect(applyMoneyInput('1234,56', 'R$ 1.234,567')).toBe('12345,67');
  });

  it('ignora vírgula, ponto, sinal, letras e zeros à esquerda', () => {
    expect(applyMoneyInput('', '0,50,0000')).toBe('5000,00');
    expect(applyMoneyInput('', '-1,00')).toBe('1,00');
    expect(applyMoneyInput('', 'abc')).toBe('');
    expect(applyMoneyInput('', '000')).toBe('');
    expect(applyMoneyInput('', '0007')).toBe('0,07');
  });

  it('não passa do limite de dígitos', () => {
    const max = '9'.repeat(MONEY_INPUT_MAX_DIGITS);
    const full = applyMoneyInput('', max);
    expect(full).toBe('9999999999,99');
    expect(applyMoneyInput(full, `${formatMoneyInputDisplay(full)}1`)).toBe(full);
  });

  it('com o cursor no meio, o dígito ainda entra pela direita', () => {
    // "R$ 50|,00" + 7: não vira 507,00 nem 0,50,0000.
    expect(applyMoneyInput('50,00', 'R$ 507,00')).toBe('500,07');
    // Apagar a vírgula ("R$ 50|,00") tira o último dígito.
    expect(applyMoneyInput('50,00', 'R$ 5000')).toBe('5,00');
    // Apagar um dígito do meio também tira o último.
    expect(applyMoneyInput('50,00', 'R$ 0,00')).toBe('5,00');
  });

  it('no Planejamento, partindo de R$ 0,00 com o cursor no meio, 6 e 8 viram R$ 0,68', () => {
    // O caso do print: antes virava "0,0680".
    const six = applyMoneyInput('0,00', 'R$ 0,060');
    expect(six).toBe('0,06');
    expect(applyMoneyInput(six, 'R$ 0,086')).toBe('0,68');
    // Vírgula ou ponto do teclado não mudam nada.
    expect(applyMoneyInput('0,68', 'R$ 0,6,8')).toBe('0,68');
    expect(applyMoneyInput('0,68', 'R$ 0,68.')).toBe('0,68');
  });

  it('trocar o texto todo vale como novo valor', () => {
    expect(applyMoneyInput('12,34', '12,34')).toBe('12,34');
    expect(applyMoneyInput('25,00', '30,00')).toBe('30,00');
    expect(applyMoneyInput('25,00', '')).toBe('');
  });

  it('mostra vazio quando não há valor', () => {
    expect(formatMoneyInputDisplay('')).toBe('');
    expect(formatMoneyInputDisplay('0,00')).toBe('R$ 0,00');
  });
});

describe('MoneyInput', () => {
  function Harness({ onValue }: { onValue: (value: string) => void }) {
    const [value, setValue] = useState('');
    return (
      <MoneyInput
        value={value}
        onChangeText={(next) => {
          setValue(next);
          onValue(next);
        }}
        accessibilityLabel="Valor"
      />
    );
  }

  it('usa teclado numérico, placeholder R$ 0,00 e cursor sempre no fim', async () => {
    const onValue = jest.fn();
    const screen = await render(<Harness onValue={onValue} />);
    const input = screen.getByLabelText('Valor');
    expect(input).toHaveProp('keyboardType', 'number-pad');
    expect(input).toHaveProp('placeholder', 'R$ 0,00');

    await fireEvent.changeText(input, '5');
    await fireEvent.changeText(screen.getByLabelText('Valor'), 'R$ 0,050');
    expect(onValue).toHaveBeenLastCalledWith('0,50');
    const updated = screen.getByLabelText('Valor');
    expect(updated.props.value).toBe('R$ 0,50');
    expect(updated.props.selection).toEqual({ start: 7, end: 7 });
  });

  it('não chama onChangeText quando a tecla é ignorada', async () => {
    const onValue = jest.fn();
    const screen = await render(<Harness onValue={onValue} />);
    await fireEvent.changeText(screen.getByLabelText('Valor'), 'x');
    expect(onValue).not.toHaveBeenCalled();
  });
});
