import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState, type ElementRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getActiveCategories, getLastCategoryId, insertTransaction, type Category } from '@/../src/db';
import { formatDateForDisplay, localDateString } from '@/../src/domain/date';
import { isPositiveCents, parseCents } from '@/../src/domain/money';
import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

function QuickExpenseForm() {
  const db = useSQLiteContext();
  const inputRef = useRef<ElementRef<typeof TextInput>>(null);
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [value, setValue] = useState('');
  const [date, setDate] = useState(() => localDateString());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let mounted = true;
    async function load() {
      try {
        const active = await getActiveCategories(db);
        const last = await getLastCategoryId(db);
        if (mounted) {
          setCategories(active);
          setCategoryId((current) => active.some((item) => item.id === current)
            ? current
            : active.some((item) => item.id === last) ? last : active[0]?.id ?? null);
        }
      } catch {
        if (mounted) setError('Não foi possível carregar as categorias. Tente novamente.');
      } finally {
        if (mounted) {
          setLoading(false);
          setTimeout(() => inputRef.current?.focus(), 100);
        }
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [db]));

  async function save() {
    const cents = parseCents(value);
    if (!isPositiveCents(cents)) {
      setError('Digite um valor válido, como 12,34.');
      inputRef.current?.focus();
      return;
    }
    if (categoryId === null) {
      setError('Crie uma categoria antes de salvar o gasto.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await insertTransaction(db, cents, categoryId, date);
      setValue('');
      setMessage('Gasto salvo');
      inputRef.current?.focus();
    } catch (error) {
      console.error('Falha ao salvar gasto:', error);
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Carregando" color={colors.text} />;
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="title" style={styles.heading}>Novo gasto</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.label}>Valor</ThemedText>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(text) => { setValue(text); setMessage(''); setError(''); }}
            keyboardType="decimal-pad"
            placeholder="R$ 0,00"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Valor do gasto"
            returnKeyType="done"
            onSubmitEditing={() => void save()}
            style={[styles.valueInput, { color: colors.text, borderColor: colors.textSecondary }]}
          />

          <ThemedText themeColor="textSecondary" style={styles.label}>Categoria</ThemedText>
          {categories.length === 0 ? (
            <ThemedText themeColor="textSecondary">Nenhuma categoria cadastrada. Crie uma categoria para começar.</ThemedText>
          ) : (
            <View style={styles.categoryList}>
              {categories.map((category) => {
                const selected = category.id === categoryId;
                return (
                  <Pressable
                    key={category.id}
                    onPress={() => setCategoryId(category.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Categoria ${category.name}`}
                    style={[
                      styles.category,
                      { backgroundColor: selected ? colors.backgroundSelected : colors.backgroundElement },
                    ]}
                  >
                    <CategoryIcon icon={category.icon} color={category.color} />
                    <ThemedText>
                      {category.name}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          )}

          <ThemedText themeColor="textSecondary" style={styles.label}>Data</ThemedText>
          <Pressable
            onPress={() => setShowDatePicker(true)}
            accessibilityRole="button"
            accessibilityLabel={`Data ${formatDateForDisplay(date)}`}
            style={styles.date}
          >
            <ThemedText>{formatDateForDisplay(date)}</ThemedText>
          </Pressable>
          {showDatePicker ? (
            <DateTimePicker
              value={new Date(`${date}T12:00:00`)}
              mode="date"
              onValueChange={(_event, selectedDate) => {
                setDate(localDateString(selectedDate));
                setShowDatePicker(false);
              }}
              onDismiss={() => setShowDatePicker(false)}
            />
          ) : null}

          {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          {message ? (
            <ThemedText accessibilityRole="text" accessibilityLiveRegion="polite" style={styles.success}>
              {message}
            </ThemedText>
          ) : null}
          <Pressable
            onPress={() => void save()}
            disabled={saving || categories.length === 0}
            accessibilityRole="button"
            accessibilityLabel="Salvar gasto"
            style={[styles.save, { backgroundColor: colors.text }, (saving || categories.length === 0) && styles.disabled]}
          >
            <ThemedText style={{ color: colors.background }}>{saving ? 'Salvando…' : 'Salvar'}</ThemedText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

export default function QuickExpenseScreen() {
  return <QuickExpenseForm />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
  heading: { marginBottom: Spacing.two },
  label: { marginTop: Spacing.two },
  valueInput: { borderWidth: 1, borderRadius: 12, padding: Spacing.three, fontSize: 32, minHeight: 64 },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  category: { minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, justifyContent: 'center', borderRadius: 22 },
  date: { fontSize: 18, paddingVertical: Spacing.two },
  save: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.three },
  disabled: { opacity: 0.45 },
  error: { color: '#c62828', marginTop: Spacing.two },
  success: { color: '#18794e', marginTop: Spacing.two },
});
