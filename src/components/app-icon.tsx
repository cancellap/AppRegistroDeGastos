import { SymbolView, type SymbolViewProps } from 'expo-symbols';

/** Ícone de interface: SF Symbol no iOS, Material Symbol no Android e na web. */
export function AppIcon({
  name,
  color,
  size = 22,
}: {
  name: SymbolViewProps['name'];
  color: string;
  size?: number;
}) {
  return (
    <SymbolView
      name={name}
      tintColor={color}
      size={size}
      type="monochrome"
      weight="medium"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
