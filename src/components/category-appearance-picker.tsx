import { Pressable, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { CATEGORY_COLORS, CATEGORY_ICONS, type CategoryAppearance } from '@/constants/category-appearance';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type Props = {
  value: CategoryAppearance;
  onChange: (value: CategoryAppearance) => void;
  disabled?: boolean;
};

export function CategoryAppearancePicker({ value, onChange, disabled = false }: Props) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  return (
    <View style={styles.container}>
      <ThemedText>Ícone</ThemedText>
      <View style={styles.options} accessibilityLabel="Ícones da categoria">
        {CATEGORY_ICONS.map((icon) => (
          <Pressable
            key={icon.id}
            accessibilityRole="radio"
            accessibilityLabel={`Ícone ${icon.label}`}
            accessibilityState={{ selected: value.icon === icon.id, disabled }}
            disabled={disabled}
            onPress={() => onChange({ ...value, icon: icon.id })}
            style={[styles.option, {
              backgroundColor: colors.backgroundElement,
              borderColor: value.icon === icon.id ? colors.text : 'transparent',
            }, disabled && styles.disabled]}
          >
            <CategoryIcon icon={icon.id} color={value.color} />
          </Pressable>
        ))}
      </View>
      <ThemedText>Cor</ThemedText>
      <View style={styles.options} accessibilityLabel="Cores da categoria">
        {CATEGORY_COLORS.map((color) => (
          <Pressable
            key={color.value}
            accessibilityRole="radio"
            accessibilityLabel={`Cor ${color.label}`}
            accessibilityState={{ selected: value.color === color.value, disabled }}
            disabled={disabled}
            onPress={() => onChange({ ...value, color: color.value })}
            style={[styles.option, {
              borderColor: value.color === color.value ? colors.text : 'transparent',
            }, disabled && styles.disabled]}
          >
            <View style={[styles.swatch, { backgroundColor: color.value }]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.two },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  option: { width: 48, height: 48, borderWidth: 2, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 24, height: 24, borderRadius: 12 },
  disabled: { opacity: 0.5 },
});
