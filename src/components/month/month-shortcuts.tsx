import type { SymbolViewProps } from 'expo-symbols';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Shortcut = {
  label: string;
  accessibilityLabel: string;
  icon: SymbolViewProps['name'];
  href: (month: string) => Href;
};

const SHORTCUTS: Shortcut[] = [
  {
    label: 'Gastos',
    accessibilityLabel: 'Ver e editar gastos',
    icon: { ios: 'list.bullet.rectangle', android: 'receipt_long', web: 'receipt_long' },
    href: () => '/explore',
  },
  {
    label: 'Planejar',
    accessibilityLabel: 'Ajustar renda e planejados do mês',
    icon: { ios: 'target', android: 'track_changes', web: 'track_changes' },
    href: (month) => ({ pathname: '/planejamento', params: { month } }) as Href,
  },
  {
    label: 'Mensais',
    accessibilityLabel: 'Ver mensalidades',
    icon: { ios: 'arrow.triangle.2.circlepath', android: 'autorenew', web: 'autorenew' },
    href: () => '/mensalidades' as Href,
  },
  {
    label: 'Parcelas',
    accessibilityLabel: 'Ver parcelamentos',
    icon: { ios: 'creditcard', android: 'credit_card', web: 'credit_card' },
    href: () => '/parcelamentos' as Href,
  },
  {
    label: 'Categorias',
    accessibilityLabel: 'Gerenciar categorias',
    icon: { ios: 'tag', android: 'sell', web: 'sell' },
    href: () => '/categorias',
  },
];

/** Fileira de atalhos da aba Mês. */
export function MonthShortcuts({ month }: { month: string }) {
  const colors = useTheme();
  const router = useRouter();

  return (
    <View style={styles.shortcuts}>
      {SHORTCUTS.map((shortcut) => (
        <Pressable
          key={shortcut.label}
          onPress={() => router.push(shortcut.href(month))}
          accessibilityRole="button"
          accessibilityLabel={shortcut.accessibilityLabel}
          style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
        >
          <View style={[styles.icon, { backgroundColor: colors.backgroundElement }]}>
            <AppIcon name={shortcut.icon} color={colors.text} size={22} />
          </View>
          <ThemedText type="caption" numberOfLines={1} style={styles.label}>
            {shortcut.label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  shortcuts: { flexDirection: 'row', justifyContent: 'space-between' },
  shortcut: { flex: 1, maxWidth: 76, alignItems: 'center', gap: Spacing.two - 2 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: Radius.medium + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 12 },
  pressed: { opacity: 0.7 },
});
