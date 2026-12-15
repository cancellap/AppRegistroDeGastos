import { SymbolView } from 'expo-symbols';

import { CATEGORY_ICONS, DEFAULT_CATEGORY_APPEARANCE } from '@/constants/category-appearance';

export function CategoryIcon({
  icon,
  color,
  size = 22,
}: {
  icon: string;
  color: string;
  size?: number;
}) {
  const entry = CATEGORY_ICONS.find((item) => item.id === icon) ?? CATEGORY_ICONS[0];
  return (
    <SymbolView
      name={entry.symbol}
      tintColor={color || DEFAULT_CATEGORY_APPEARANCE.color}
      size={size}
      type="monochrome"
      weight="regular"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
