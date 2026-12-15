import type { SymbolViewProps } from 'expo-symbols';

export const CATEGORY_ICONS = [
  { id: 'tag', label: 'Etiqueta', symbol: { ios: 'tag', android: 'sell', web: 'sell' } },
  {
    id: 'fork.knife',
    label: 'Alimentação',
    symbol: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  },
  {
    id: 'car',
    label: 'Transporte',
    symbol: { ios: 'car', android: 'directions_car', web: 'directions_car' },
  },
  { id: 'house', label: 'Casa', symbol: { ios: 'house', android: 'home', web: 'home' } },
  {
    id: 'cart',
    label: 'Compras',
    symbol: { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' },
  },
  { id: 'heart', label: 'Saúde', symbol: { ios: 'heart', android: 'favorite', web: 'favorite' } },
  {
    id: 'book',
    label: 'Educação',
    symbol: { ios: 'book', android: 'menu_book', web: 'menu_book' },
  },
  { id: 'gift', label: 'Presentes', symbol: { ios: 'gift', android: 'redeem', web: 'redeem' } },
] as const satisfies readonly { id: string; label: string; symbol: SymbolViewProps['name'] }[];

export const CATEGORY_COLORS = [
  { value: '#6B7280', label: 'Cinza' },
  { value: '#EA580C', label: 'Laranja' },
  { value: '#2563EB', label: 'Azul' },
  { value: '#16A34A', label: 'Verde' },
  { value: '#DC2626', label: 'Vermelho' },
  { value: '#9333EA', label: 'Roxo' },
  { value: '#DB2777', label: 'Rosa' },
  { value: '#CA8A04', label: 'Amarelo' },
] as const;

export type CategoryIcon = (typeof CATEGORY_ICONS)[number]['id'];
export type CategoryColor = (typeof CATEGORY_COLORS)[number]['value'];
export type CategoryAppearance = { icon: CategoryIcon; color: CategoryColor };

export const DEFAULT_CATEGORY_APPEARANCE: CategoryAppearance = { icon: 'tag', color: '#6B7280' };

export function isCategoryAppearance(value: {
  icon: string;
  color: string;
}): value is CategoryAppearance {
  return (
    CATEGORY_ICONS.some((item) => item.id === value.icon) &&
    CATEGORY_COLORS.some((item) => item.value === value.color)
  );
}
