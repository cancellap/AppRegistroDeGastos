import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { CountUpCents } from '@/components/ui/count-up';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { formatCents } from '@/domain/money';
import type { MonthSummary } from '@/domain/month';
import { usedPercent as calculateUsedPercent } from '@/domain/insights';
import { useTheme } from '@/hooks/use-theme';

/** Cartão verde-limão com o "Livre para gastar"; tocar mostra o detalhe. */
export function MonthHero({ summary }: { summary: MonthSummary }) {
  const colors = useTheme();
  const [showDetails, setShowDetails] = useState(false);
  const usedPercent = calculateUsedPercent(summary.spentCents, summary.plannedCents);
  const details: [string, number][] = [
    ['Planejado', summary.plannedCents],
    ['Diferença', summary.differenceCents],
    ['Não planejado', summary.unplannedCents],
  ];

  return (
    <Pressable
      onPress={() => setShowDetails((current) => !current)}
      accessibilityRole="button"
      accessibilityLabel={showDetails ? 'Ocultar detalhe do mês' : 'Ver detalhe do mês'}
      accessibilityState={{ expanded: showDetails }}
      style={({ pressed }) => [
        styles.hero,
        { backgroundColor: colors.accent },
        pressed && styles.heroPressed,
      ]}
    >
      <View style={styles.heroTop}>
        <ThemedText type="smallBold" style={styles.onAccentMuted}>
          Livre para gastar
        </ThemedText>
        <AppIcon
          name={
            showDetails
              ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
              : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }
          }
          color={Colors.light.onAccent}
          size={18}
        />
      </View>
      <CountUpCents
        cents={summary.freeToSpendCents}
        type="display"
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[
          styles.onAccent,
          styles.tabular,
          summary.freeToSpendCents < 0 && { color: Colors.light.danger },
        ]}
      />
      {usedPercent !== null ? (
        <ProgressBar
          value={usedPercent}
          color={Colors.light.onAccent}
          trackColor="rgba(23, 24, 27, 0.14)"
          height={10}
          accessibilityLabel={`${usedPercent}% do planejado usado`}
        />
      ) : null}
      <View style={styles.heroStats}>
        <HeroStat label="Renda" value={formatCents(summary.incomeCents)} />
        <HeroStat label="Gastos" value={formatCents(summary.spentCents)} />
        {usedPercent !== null ? (
          <HeroStat label="Usado do plano" value={`${usedPercent}%`} end />
        ) : null}
      </View>
      {showDetails ? (
        <View style={styles.details}>
          {details.map(([label, value]) => (
            <View key={label} style={styles.detailRow}>
              <ThemedText type="small" style={styles.onAccentMuted}>
                {label}
              </ThemedText>
              <ThemedText type="smallBold" style={styles.onAccent}>
                {formatCents(value)}
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

function HeroStat({ label, value, end }: { label: string; value: string; end?: boolean }) {
  return (
    <View style={end ? styles.heroStatEnd : styles.heroStat}>
      <ThemedText type="caption" style={styles.onAccentMuted}>
        {label}
      </ThemedText>
      <ThemedText type="defaultSemiBold" style={styles.onAccent}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: Radius.hero,
    padding: Spacing.four - 2,
    gap: Spacing.three,
  },
  heroPressed: { transform: [{ scale: 0.99 }], opacity: 0.95 },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: -Spacing.two,
  },
  // O cartão é verde-limão nos dois temas: o texto é sempre o escuro.
  onAccent: { color: Colors.light.onAccent },
  onAccentMuted: { color: Colors.light.onAccent, opacity: 0.72 },
  tabular: { fontVariant: ['tabular-nums'] },
  heroStats: { flexDirection: 'row', gap: Spacing.two },
  heroStat: { flex: 1 },
  // "Usado do plano" ocupa só o necessário, para Renda e Gastos caberem numa linha.
  heroStatEnd: { alignItems: 'flex-end' },
  details: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(23, 24, 27, 0.15)',
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  detailRow: {
    minHeight: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
