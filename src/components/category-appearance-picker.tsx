import { Pressable, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  type CategoryAppearance,
} from '@/constants/category-appearance';
import { Colors, Radius, Spacing } from '@/constants/theme';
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
      <ThemedText type="smallBold">Ícone</ThemedText>
      <View style={styles.options} accessibilityLabel="Ícones da categoria">
        {CATEGORY_ICONS.map((icon) => (
          <Pressable
            key={icon.id}
            accessibilityRole="radio"
            accessibilityLabel={`Ícone ${icon.label}`}
            accessibilityState={{ selected: value.icon === icon.id, disabled }}
            disabled={disabled}
            onPress={() => onChange({ ...value, icon: icon.id })}
            style={[
              styles.option,
              {
                backgroundColor: value.icon === icon.id ? `${value.color}1F` : colors.background,
                borderColor: value.icon === icon.id ? value.color : 'transparent',
              },
              disabled && styles.disabled,
            ]}
          >
            <CategoryIcon icon={icon.id} color={value.color} />
          </Pressable>
        ))}
      </View>
      <ThemedText type="smallBold">Cor</ThemedText>
      <View style={styles.options} accessibilityLabel="Cores da categoria">
        {CATEGORY_COLORS.map((color) => (
          <Pressable
            key={color.value}
            accessibilityRole="radio"
            accessibilityLabel={`Cor ${color.label}`}
            accessibilityState={{ selected: value.color === color.value, disabled }}
            disabled={disabled}
            onPress={() => onChange({ ...value, color: color.value })}
            style={[
              styles.option,
              styles.colorOption,
              {
                borderColor: value.color === color.value ? colors.text : 'transparent',
              },
              disabled && styles.disabled,
            ]}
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
  option: {
    width: 48,
    height: 48,
    borderWidth: 2,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorOption: { borderRadius: 24 },
  swatch: { width: 30, height: 30, borderRadius: 15 },
  disabled: { opacity: 0.5 },
});
