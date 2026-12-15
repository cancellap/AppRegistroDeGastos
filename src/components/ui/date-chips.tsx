import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDateForDisplay, localDateString, shiftDateString } from '@/../src/domain/date';
import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { MinTouch, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Seletor de data compacto: Hoje, Ontem ou calendário, no mesmo visual do
 * lançamento. `label` entra nos rótulos acessíveis (ex.: "do aporte").
 */
export function DateChips({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (date: string) => void;
  label: string;
}) {
  const colors = useTheme();
  const [open, setOpen] = useState(false);
  const today = localDateString();
  const yesterday = shiftDateString(today, -1);
  const custom = value !== today && value !== yesterday;
  const options = [
    { text: 'Hoje', date: today },
    { text: 'Ontem', date: yesterday },
  ];

  return (
    <>
      <View style={[styles.row, { backgroundColor: colors.background }]}>
        {options.map((option) => {
          const selected = value === option.date;
          return (
            <Pressable
              key={option.text}
              onPress={() => onChange(option.date)}
              accessibilityRole="button"
              accessibilityLabel={`Data ${label}: ${option.text}`}
              accessibilityState={{ selected }}
              style={[styles.choice, selected && { backgroundColor: colors.accent }]}
            >
              <ThemedText
                type="smallBold"
                style={{ color: selected ? colors.onAccent : colors.textSecondary }}
              >
                {option.text}
              </ThemedText>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Abrir calendário. Data ${label}: ${formatDateForDisplay(value)}`}
          accessibilityState={{ selected: custom }}
          style={[styles.choice, custom && { backgroundColor: colors.accent }]}
        >
          <View style={styles.calendar}>
            <AppIcon
              name={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }}
              color={custom ? colors.onAccent : colors.textSecondary}
              size={16}
            />
            <ThemedText
              type="smallBold"
              numberOfLines={1}
              style={{ color: custom ? colors.onAccent : colors.textSecondary }}
            >
              {custom ? formatDateForDisplay(value).slice(0, 5) : 'Outro dia'}
            </ThemedText>
          </View>
        </Pressable>
      </View>
      {open ? (
        <DateTimePicker
          value={new Date(`${value}T12:00:00`)}
          mode="date"
          onValueChange={(_event, selected) => {
            if (selected) onChange(localDateString(selected));
            setOpen(false);
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.one,
    padding: Spacing.one,
    borderRadius: Radius.medium,
  },
  choice: {
    flex: 1,
    minHeight: MinTouch,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
});
