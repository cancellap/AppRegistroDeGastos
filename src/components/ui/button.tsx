import type { SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { MinTouch, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: ReactNode;
  variant?: ButtonVariant;
  icon?: SymbolViewProps['name'];
  loading?: boolean;
  /** Botão de largura total, 56px de altura (ações principais da tela). */
  large?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Botão padrão do app. Toda área de toque tem pelo menos 44px. */
export function Button({
  label,
  variant = 'secondary',
  icon,
  loading,
  large,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const colors = useTheme();
  const palette = {
    primary: { bg: colors.primary, fg: colors.onPrimary },
    accent: { bg: colors.accent, fg: colors.onAccent },
    secondary: { bg: colors.backgroundElement, fg: colors.text },
    ghost: { bg: 'transparent', fg: colors.text },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
  }[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      style={({ pressed }) => [
        styles.base,
        large && styles.large,
        { backgroundColor: palette.bg },
        variant === 'ghost' && styles.ghost,
        pressed && styles.pressed,
        inactive && styles.disabled,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <View style={styles.content}>
          {icon ? <AppIcon name={icon} color={palette.fg} size={18} /> : null}
          {typeof label === 'string' ? (
            <ThemedText
              type={large ? 'defaultSemiBold' : 'smallBold'}
              style={{ color: palette.fg }}
            >
              {label}
            </ThemedText>
          ) : (
            label
          )}
        </View>
      )}
    </Pressable>
  );
}

/** Botão redondo só com ícone (setas, fechar). Exige accessibilityLabel. */
export function IconButton({
  icon,
  accessibilityLabel,
  style,
  color,
  ...rest
}: Omit<PressableProps, 'children' | 'style'> & {
  icon: SymbolViewProps['name'];
  accessibilityLabel: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={({ pressed }) => [
        styles.icon,
        { backgroundColor: colors.backgroundElement },
        pressed && styles.pressed,
        style,
      ]}
      {...rest}
    >
      <AppIcon name={icon} color={color ?? colors.text} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MinTouch,
    paddingHorizontal: Spacing.three + 2,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  large: { minHeight: 56, paddingHorizontal: Spacing.four },
  ghost: { paddingHorizontal: Spacing.two },
  content: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.45 },
  icon: {
    width: MinTouch,
    height: MinTouch,
    borderRadius: MinTouch / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
