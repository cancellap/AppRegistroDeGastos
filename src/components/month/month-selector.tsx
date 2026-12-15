import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { capitalize, monthLabel, monthName, MONTH_NAMES, shiftMonthString } from '@/domain/month';
import { useTheme } from '@/hooks/use-theme';

type MonthSelectorProps = {
  month: string;
  onChange: (month: string) => void;
  onSearch: () => void;
};

/** Título do mês com setas, busca e a grade para escolher mês e ano. */
export function MonthSelector({ month, onChange, onSearch }: MonthSelectorProps) {
  const colors = useTheme();
  const [open, setOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(month.slice(0, 4)));

  return (
    <>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            setPickerYear(Number(month.slice(0, 4)));
            setOpen((current) => !current);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Selecionar mês, ${monthLabel(month)}`}
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => [styles.selectedMonth, pressed && styles.pressed]}
        >
          <View style={styles.monthTitleRow}>
            <ThemedText type="title">{capitalize(monthName(month))}</ThemedText>
            <AppIcon
              name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
              color={colors.textSecondary}
              size={18}
            />
          </View>
          <ThemedText themeColor="textSecondary" type="small">
            {month.slice(0, 4)}
          </ThemedText>
        </Pressable>
        <View style={styles.arrows}>
          <IconButton
            onPress={onSearch}
            accessibilityLabel="Buscar gastos"
            icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
          />
          <IconButton
            onPress={() => onChange(shiftMonthString(month, -1))}
            accessibilityLabel="Mês anterior"
            icon={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
          />
          <IconButton
            onPress={() => onChange(shiftMonthString(month, 1))}
            accessibilityLabel="Próximo mês"
            icon={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
          />
        </View>
      </View>

      {open ? (
        <Card style={styles.picker}>
          <View style={styles.yearSelector}>
            <IconButton
              onPress={() => setPickerYear((year) => year - 1)}
              accessibilityLabel="Ano anterior"
              icon={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
              style={{ backgroundColor: colors.background }}
            />
            <ThemedText type="subtitle">{pickerYear}</ThemedText>
            <IconButton
              onPress={() => setPickerYear((year) => year + 1)}
              accessibilityLabel="Próximo ano"
              icon={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              style={{ backgroundColor: colors.background }}
            />
          </View>
          <View style={styles.monthGrid}>
            {MONTH_NAMES.map((name, index) => {
              const value = `${pickerYear}-${String(index + 1).padStart(2, '0')}`;
              const selected = value === month;
              return (
                <Pressable
                  key={name}
                  onPress={() => {
                    onChange(value);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Selecionar ${name} de ${pickerYear}`}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.monthChoice,
                    { backgroundColor: selected ? colors.accent : colors.background },
                    pressed && styles.pressed,
                  ]}
                >
                  <ThemedText
                    type={selected ? 'smallBold' : 'small'}
                    style={selected ? { color: colors.onAccent } : undefined}
                  >
                    {capitalize(name.slice(0, 3))}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
          <Button
            variant="ghost"
            label="Fechar"
            accessibilityLabel="Fechar seletor de mês"
            onPress={() => setOpen(false)}
            style={styles.closePicker}
          />
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  selectedMonth: { flexShrink: 1, minHeight: 44, justifyContent: 'center' },
  monthTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  arrows: { flexDirection: 'row', gap: Spacing.two },
  pressed: { opacity: 0.7 },
  picker: { gap: Spacing.three },
  yearSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  monthChoice: {
    minHeight: 44,
    minWidth: '30%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.small,
  },
  closePicker: { alignSelf: 'flex-end' },
});
