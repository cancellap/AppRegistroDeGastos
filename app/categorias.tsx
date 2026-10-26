import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  archiveCategory,
  createCategory,
  getCategories,
  updateCategory,
  restoreCategory,
  type ManagedCategory,
} from '@/../src/db';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { CategoryAppearancePicker } from '@/components/category-appearance-picker';
import { CategoryIcon } from '@/components/category-icon';
import { DEFAULT_CATEGORY_APPEARANCE, type CategoryAppearance } from '@/constants/category-appearance';

export default function CategoriesScreen() {
  const db = useSQLiteContext();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [categories, setCategories] = useState<ManagedCategory[]>([]);
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [appearance, setAppearance] = useState<CategoryAppearance>(DEFAULT_CATEGORY_APPEARANCE);
  const [editingAppearance, setEditingAppearance] = useState<CategoryAppearance>(DEFAULT_CATEGORY_APPEARANCE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setCategories(await getCategories(db));
    } catch {
      setError('Não foi possível carregar as categorias.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    const task = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(task);
  }, [load]);

  async function run(action: () => Promise<void>, success: string) {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await action();
      await load();
      setMessage(success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a alteração.');
    } finally {
      setSaving(false);
    }
  }

  function add() {
    if (saving) return;
    void run(async () => {
      await createCategory(db, name, appearance);
      setName('');
      setAppearance(DEFAULT_CATEGORY_APPEARANCE);
    }, 'Categoria criada.');
  }

  function saveCategory(id: number) {
    void run(async () => {
      await updateCategory(db, id, editingName, editingAppearance);
      setEditingId(null);
    }, 'Categoria atualizada.');
  }

  function renderCategory(category: ManagedCategory) {
    const editing = editingId === category.id;
    return (
      <View key={category.id} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
        <View style={styles.row}>
          <CategoryIcon
            icon={editing ? editingAppearance.icon : category.icon}
            color={editing ? editingAppearance.color : category.color}
          />
          {editing ? (
            <TextInput
              value={editingName}
              onChangeText={setEditingName}
              autoFocus
              accessibilityLabel={`Nome da categoria ${category.name}`}
              style={[styles.editInput, { color: colors.text, borderColor: colors.textSecondary }]}
            />
          ) : <ThemedText style={styles.categoryName}>{category.name}</ThemedText>}
        </View>
        {editing ? (
          <CategoryAppearancePicker value={editingAppearance} onChange={setEditingAppearance} disabled={saving} />
        ) : null}
        <View style={styles.actions}>
          {editing ? (
            <>
              <Pressable style={styles.actionButton} onPress={() => saveCategory(category.id)} disabled={saving} accessibilityRole="button" accessibilityLabel={`Salvar categoria ${category.name}`}>
                <ThemedText themeColor="textSecondary">Salvar</ThemedText>
              </Pressable>
              <Pressable style={styles.actionButton} onPress={() => setEditingId(null)} disabled={saving} accessibilityRole="button" accessibilityLabel={`Cancelar edição de ${category.name}`}>
                <ThemedText themeColor="textSecondary">Cancelar</ThemedText>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={styles.actionButton}
              disabled={saving}
              onPress={() => {
                setEditingId(category.id);
                setEditingName(category.name);
                setEditingAppearance({ icon: category.icon, color: category.color });
                setError('');
                setMessage('');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Editar ${category.name}`}
            >
              <ThemedText themeColor="textSecondary">Editar</ThemedText>
            </Pressable>
          )}
          <Pressable
            style={styles.actionButton}
            onPress={() => void run(
              () => category.archivedAt ? restoreCategory(db, category.id) : archiveCategory(db, category.id),
              category.archivedAt ? 'Categoria restaurada.' : 'Categoria arquivada.',
            )}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={category.archivedAt ? `Restaurar ${category.name}` : `Arquivar ${category.name}`}
          >
            <ThemedText themeColor="textSecondary">{category.archivedAt ? 'Restaurar' : 'Arquivar'}</ThemedText>
          </Pressable>
        </View>
      </View>
    );
  }

  if (loading) return <ActivityIndicator accessibilityLabel="Carregando categorias" color={colors.text} style={styles.loader} />;

  const active = categories.filter((category) => !category.archivedAt);
  const archived = categories.filter((category) => category.archivedAt);
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="title">Categorias</ThemedText>
          <ThemedText themeColor="textSecondary">Gerencie as categorias usadas nos seus gastos.</ThemedText>
          <View style={styles.create}>
            <TextInput
              value={name}
              onChangeText={(value) => { setName(value); setError(''); }}
              placeholder="Nome da categoria"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Nome da nova categoria"
              style={[styles.input, { color: colors.text, borderColor: colors.textSecondary }]}
              onSubmitEditing={add}
            />
            <CategoryAppearancePicker value={appearance} onChange={setAppearance} disabled={saving} />
            <Pressable onPress={add} disabled={saving} accessibilityRole="button" accessibilityLabel="Criar categoria" style={[styles.button, { backgroundColor: colors.text }, saving && styles.disabled]}>
              <ThemedText style={{ color: colors.background }}>Criar</ThemedText>
            </Pressable>
          </View>
          {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          {message ? <ThemedText accessibilityLiveRegion="polite" style={styles.success}>{message}</ThemedText> : null}
          <ThemedText type="subtitle">Ativas</ThemedText>
          {active.length ? active.map(renderCategory) : <ThemedText themeColor="textSecondary">Nenhuma categoria ativa.</ThemedText>}
          <ThemedText type="subtitle" style={styles.archivedTitle}>Arquivadas</ThemedText>
          {archived.length ? archived.map(renderCategory) : <ThemedText themeColor="textSecondary">Nenhuma categoria arquivada.</ThemedText>}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
  loader: { flex: 1 },
  create: { gap: Spacing.two, marginVertical: Spacing.two },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.three },
  editInput: { flex: 1, minHeight: 40, borderWidth: 1, borderRadius: 8, paddingHorizontal: Spacing.two },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionButton: { minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  categoryName: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two },
  archivedTitle: { marginTop: Spacing.three },
  disabled: { opacity: 0.5 },
  error: { color: '#c62828' },
  success: { color: '#18794e' },
});
