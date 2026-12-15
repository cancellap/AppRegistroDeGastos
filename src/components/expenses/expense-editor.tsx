import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { fieldStyles } from '@/components/ui/field-styles';
import { MoneyInput } from '@/components/ui/money-input';
import { Radius, Spacing } from '@/constants/theme';
import {
  getDescriptionSuggestions,
  type Category,
  type DescriptionSuggestion,
  type Transaction,
} from '@/db';
import {
  formatDateForDisplay,
  isValidDateString,
  localDateString,
  shiftDateString,
} from '@/domain/date';
import { formatCentsForInput } from '@/domain/money';
import { reportError } from '@/feedback/error-log';
import { useTheme } from '@/hooks/use-theme';

/** O que está sendo editado, como texto dos campos. */
export type ExpenseDraft = {
  id: number;
  value: string;
  description: string;
  date: string;
  categoryId: number;
};

export function draftFromTransaction(item: Transaction): ExpenseDraft {
  return {
    id: item.id,
    value: formatCentsForInput(item.valueCents),
    description: item.description ?? '',
    date: item.date,
    categoryId: item.categoryId,
  };
}

type ExpenseEditorProps = {
  item: Transaction;
  /** Categorias ativas; a do gasto entra como "(arquivada)" se não estiver aqui. */
  categories: Category[];
  saving: boolean;
  onCancel: () => void;
  onSave: (draft: ExpenseDraft) => void;
  onError: (message: string) => void;
};

/** Edição de um gasto dentro da própria lista: valor, data, descrição e categoria. */
export function ExpenseEditor({
  item,
  categories,
  saving,
  onCancel,
  onSave,
  onError,
}: ExpenseEditorProps) {
  const db = useSQLiteContext();
  const colors = useTheme();
  const [draft, setDraft] = useState(() => draftFromTransaction(item));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [suggestions, setSuggestions] = useState<DescriptionSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const update = (changes: Partial<ExpenseDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  const query = draft.description.trim();
  useEffect(() => {
    if (!query) return;
    let active = true;
    getDescriptionSuggestions(db, query)
      .then((matches) => {
        if (active) setSuggestions(matches);
      })
      .catch((cause) => {
        reportError('Gastos: sugestões', cause);
        if (active) onError('Não foi possível carregar as sugestões. Tente novamente.');
      });
    return () => {
      active = false;
    };
  }, [db, query, onError]);

  return (
    <>
      <MoneyInput
        value={draft.value}
        onChangeText={(value) => update({ value })}
        accessibilityLabel="Valor do gasto em edição"
        style={[
          fieldStyles.input,
          styles.input,
          { color: colors.text, backgroundColor: colors.background },
        ]}
      />
      <View style={styles.dateOptions}>
        {[
          { label: 'Hoje', value: localDateString() },
          { label: 'Ontem', value: shiftDateString(localDateString(), -1) },
        ].map((option) => (
          <Pressable
            key={option.label}
            onPress={() => update({ date: option.value })}
            accessibilityRole="button"
            accessibilityLabel={`Data do gasto em edição: ${option.label}`}
            accessibilityState={{ selected: draft.date === option.value }}
            style={[
              styles.dateChoice,
              {
                backgroundColor: draft.date === option.value ? colors.accent : colors.background,
              },
            ]}
          >
            <ThemedText
              type="smallBold"
              style={draft.date === option.value ? { color: colors.onAccent } : undefined}
            >
              {option.label}
            </ThemedText>
          </Pressable>
        ))}
        <Pressable
          onPress={() => setShowDatePicker(true)}
          accessibilityRole="button"
          accessibilityLabel={`Data do gasto em edição, ${isValidDateString(draft.date) ? formatDateForDisplay(draft.date) : draft.date}`}
          style={[styles.dateChoice, { backgroundColor: colors.background }]}
        >
          <View style={styles.calendarChoice}>
            <AppIcon
              name={{
                ios: 'calendar',
                android: 'calendar_today',
                web: 'calendar_today',
              }}
              color={colors.textSecondary}
              size={16}
            />
            <ThemedText type="smallBold">
              {isValidDateString(draft.date) ? formatDateForDisplay(draft.date) : draft.date}
            </ThemedText>
          </View>
        </Pressable>
      </View>
      {showDatePicker ? (
        <DateTimePicker
          value={new Date(`${draft.date}T12:00:00`)}
          mode="date"
          onValueChange={(_event, selectedDate) => {
            if (selectedDate) update({ date: localDateString(selectedDate) });
            setShowDatePicker(false);
          }}
          onDismiss={() => setShowDatePicker(false)}
        />
      ) : null}
      <TextInput
        value={draft.description}
        onChangeText={(description) => {
          update({ description });
          setSuggestions([]);
          setSuggestionsOpen(true);
        }}
        placeholder="Descrição (opcional)"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Descrição do gasto em edição"
        style={[
          fieldStyles.input,
          styles.input,
          { color: colors.text, backgroundColor: colors.background },
        ]}
      />
      {suggestionsOpen && suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((suggestion) => (
            <Pressable
              key={suggestion.description}
              onPress={() => {
                update({
                  description: suggestion.description,
                  categoryId: categories.some((category) => category.id === suggestion.categoryId)
                    ? suggestion.categoryId
                    : draft.categoryId,
                });
                setSuggestionsOpen(false);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Usar descrição ${suggestion.description}, categoria ${suggestion.categoryName}`}
              style={[styles.suggestion, { backgroundColor: colors.background }]}
            >
              <ThemedText>{suggestion.description}</ThemedText>
              <ThemedText themeColor="textSecondary">{suggestion.categoryName}</ThemedText>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.categoryList}>
        {[
          ...categories,
          ...(categories.some((category) => category.id === item.categoryId)
            ? []
            : [
                {
                  id: item.categoryId,
                  name: `${item.categoryName} (arquivada)`,
                  icon: 'tag',
                  color: '#6B7280',
                },
              ]),
        ].map((category) => (
          <Pressable
            key={category.id}
            onPress={() => update({ categoryId: category.id })}
            accessibilityRole="radio"
            accessibilityState={{
              selected: category.id === draft.categoryId,
            }}
            accessibilityLabel={`Categoria ${category.name}`}
            style={[
              styles.category,
              {
                backgroundColor:
                  category.id === draft.categoryId ? colors.accent : colors.background,
              },
            ]}
          >
            <ThemedText
              type="small"
              style={category.id === draft.categoryId ? { color: colors.onAccent } : undefined}
            >
              {category.name}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <View style={styles.actions}>
        <Button
          variant="ghost"
          label="Cancelar"
          onPress={onCancel}
          accessibilityLabel="Cancelar edição"
        />
        <Button
          variant="primary"
          label={saving ? 'Salvando…' : 'Salvar'}
          onPress={() => onSave(draft)}
          disabled={saving}
          accessibilityLabel="Salvar edição"
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  input: { marginBottom: Spacing.two },
  dateOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  dateChoice: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarChoice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  suggestions: { gap: Spacing.one, marginBottom: Spacing.two },
  suggestion: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  category: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
});
