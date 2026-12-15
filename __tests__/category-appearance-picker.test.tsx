import { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { CategoryAppearancePicker } from '@/components/category-appearance-picker';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  DEFAULT_CATEGORY_APPEARANCE,
  isCategoryAppearance,
  type CategoryAppearance,
} from '@/constants/category-appearance';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('../__mocks__/react-native-reanimated'),
  getUseOfValueInStyleWarning: () => 'Aviso de estilo inline do Reanimated.',
}));

describe('catálogo e seletor de aparência', () => {
  afterEach(async () => {
    await cleanup();
  });

  it('define etiqueta cinza como padrão de categorias novas', () => {
    expect(DEFAULT_CATEGORY_APPEARANCE).toEqual({ icon: 'tag', color: '#6B7280' });
  });

  it.each(CATEGORY_ICONS)('aceita o ícone $id com todas as cores do catálogo', ({ id }) => {
    for (const { value } of CATEGORY_COLORS) {
      expect(isCategoryAppearance({ icon: id, color: value })).toBe(true);
    }
  });

  it.each([
    { icon: 'unknown', color: '#6B7280' },
    { icon: 'tag', color: '#FFFFFF' },
    { icon: '', color: '' },
  ])('rejeita aparência fora do catálogo: %j', (appearance) => {
    expect(isCategoryAppearance(appearance)).toBe(false);
  });

  it('mudar o ícone mantém a cor selecionada', async () => {
    const onChange = jest.fn();
    const screen = await render(
      <CategoryAppearancePicker value={{ icon: 'tag', color: '#9333EA' }} onChange={onChange} />,
    );

    await fireEvent.press(screen.getByLabelText('Ícone Transporte'));

    expect(onChange).toHaveBeenCalledWith({ icon: 'car', color: '#9333EA' });
  });

  it('mudar a cor mantém o ícone selecionado', async () => {
    const onChange = jest.fn();
    const screen = await render(
      <CategoryAppearancePicker value={{ icon: 'heart', color: '#6B7280' }} onChange={onChange} />,
    );

    await fireEvent.press(screen.getByLabelText('Cor Azul'));

    expect(onChange).toHaveBeenCalledWith({ icon: 'heart', color: '#2563EB' });
  });

  it('mantém as duas escolhas consecutivas no estado controlado', async () => {
    function ControlledPicker() {
      const [value, setValue] = useState<CategoryAppearance>(DEFAULT_CATEGORY_APPEARANCE);
      return <CategoryAppearancePicker value={value} onChange={setValue} />;
    }
    const screen = await render(<ControlledPicker />);

    await fireEvent.press(screen.getByLabelText('Ícone Casa'));
    await fireEvent.press(screen.getByLabelText('Cor Verde'));

    expect(screen.getByLabelText('Ícone Casa')).toHaveProp('accessibilityState', {
      selected: true,
      disabled: false,
    });
    expect(screen.getByLabelText('Cor Verde')).toHaveProp('accessibilityState', {
      selected: true,
      disabled: false,
    });
    expect(screen.getByLabelText('Ícone Etiqueta')).toHaveProp('accessibilityState', {
      selected: false,
      disabled: false,
    });
  });

  it('não permite alterar aparência enquanto o seletor está desabilitado', async () => {
    const onChange = jest.fn();
    const screen = await render(
      <CategoryAppearancePicker value={DEFAULT_CATEGORY_APPEARANCE} onChange={onChange} disabled />,
    );

    await fireEvent.press(screen.getByLabelText('Ícone Casa'));
    await fireEvent.press(screen.getByLabelText('Cor Verde'));

    expect(onChange).not.toHaveBeenCalled();
  });
});
