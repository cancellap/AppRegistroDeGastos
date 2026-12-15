import { forwardRef, useReducer, type ElementRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { applyMoneyInput, formatMoneyInputDisplay } from '@/../src/domain/money';
import { useTheme } from '@/hooks/use-theme';

type Props = Omit<
  TextInputProps,
  'value' | 'onChangeText' | 'keyboardType' | 'inputMode' | 'selection' | 'maxLength'
> & {
  /** Valor no formato do app ("1234,56"); vazio quando não há valor. */
  value: string;
  onChangeText: (value: string) => void;
};

/**
 * Campo de valor no estilo dos apps de banco: teclado numérico, os dígitos entram
 * pela direita (5, 0, 0, 0 → R$ 0,05 → 0,50 → 5,00 → 50,00), apagar tira o último
 * dígito e o cursor fica sempre no fim, sem vírgula para digitar.
 */
export const MoneyInput = forwardRef<ElementRef<typeof TextInput>, Props>(function MoneyInput(
  {
    value,
    onChangeText,
    onSelectionChange,
    placeholder = 'R$ 0,00',
    placeholderTextColor,
    ...rest
  },
  ref,
) {
  const colors = useTheme();
  // Quando a tecla é ignorada (letra, limite de dígitos), redesenha para o campo voltar ao valor.
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const display = formatMoneyInputDisplay(value);
  const end = display.length;

  return (
    <TextInput
      ref={ref}
      {...rest}
      value={display}
      onChangeText={(text) => {
        const next = applyMoneyInput(value, text);
        if (next === value) refresh();
        else onChangeText(next);
      }}
      keyboardType="number-pad"
      inputMode="numeric"
      selection={{ start: end, end }}
      onSelectionChange={(event) => {
        onSelectionChange?.(event);
        // Um toque no meio do valor move o cursor; ele volta para o fim, como nos apps de banco.
        const { start, end: selectionEnd } = event.nativeEvent.selection;
        if (start !== end || selectionEnd !== end) refresh();
      }}
      contextMenuHidden
      autoCorrect={false}
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor ?? colors.textSecondary}
    />
  );
});
