import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';

type PlanNoticeProps = {
  /** Mês futuro, mostrado só como prévia. */
  preview: boolean;
  /** Renda ou planejado vieram do mês anterior. */
  inherited: boolean;
  onAdjust: () => void;
};

/** Aviso de mês novo (ou prévia) com atalho para ajustar renda e planejado. */
export function PlanNotice({ preview, inherited, onAdjust }: PlanNoticeProps) {
  const title = preview
    ? inherited
      ? 'Prévia com a renda e o planejado do mês anterior.'
      : 'Prévia: este mês ainda não tem renda nem planejado.'
    : inherited
      ? 'Renda e planejado copiados do mês anterior.'
      : 'Mês novo: defina a renda e o planejado.';

  return (
    <Card style={styles.notice}>
      <View style={styles.copy}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText themeColor="textSecondary" type="small">
          {preview
            ? 'O mês é criado quando chegar ou quando você ajustar.'
            : 'Ajuste os valores deste mês quando quiser.'}
        </ThemedText>
      </View>
      <Button
        label="Ajustar"
        variant="accent"
        accessibilityLabel="Ajustar renda e planejados"
        onPress={onAdjust}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  copy: { flex: 1, gap: Spacing.half },
});
