import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  LayoutAnimation,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  archiveCategory,
  createCategory,
  getCategories,
  getSavingsCategoryIds,
  reorderCategories,
  setCategorySavings,
  updateCategory,
  restoreCategory,
  type ManagedCategory,
} from '@/../src/db';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/back-button';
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
  const [savingsIds, setSavingsIds] = useState<Set<number>>(new Set());
  const [editingSavings, setEditingSavings] = useState(false);
  const [editingAppearance, setEditingAppearance] = useState<CategoryAppearance>(DEFAULT_CATEGORY_APPEARANCE);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [draggingId, setDraggingId] = useState<number | null>(null);
  // Estado mutável somente para eventos: diferente do estado de renderização,
  // ele garante que um segundo gesto veja o resultado do primeiro imediatamente.
  const categoryStore = useRef<ManagedCategory[]>([]);
  const reorderQueue = useRef(Promise.resolve());
  const reorderVersion = useRef(0);
  const scrollRef = useRef<ElementRef<typeof ScrollView>>(null);

  function revealEditingField(): void {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }

  useEffect(() => {
    if (UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [loaded, savings] = await Promise.all([
        getCategories(db),
        getSavingsCategoryIds(db),
      ]);
      categoryStore.current = loaded;
      setCategories(loaded);
      setSavingsIds(savings ?? new Set());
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
      setAppearanceOpen(false);
    }, 'Categoria criada.');
  }

  function saveCategory(id: number) {
    void run(async () => {
      await updateCategory(db, id, editingName, editingAppearance);
      if (editingSavings !== savingsIds.has(id)) {
        await setCategorySavings(db, id, editingSavings);
      }
      setEditingId(null);
    }, 'Categoria atualizada.');
  }

  function archiveOrRestore(category: ManagedCategory) {
    if (category.archivedAt) {
      void run(() => restoreCategory(db, category.id), `Categoria "${category.name}" restaurada.`);
      return;
    }
    void run(() => archiveCategory(db, category.id), `Categoria "${category.name}" arquivada.`);
  }

  function moveActiveCategory(id: number, dy: number) {
    const active = categoryStore.current.filter((category) => !category.archivedAt);
    const from = active.findIndex((category) => category.id === id);
    if (from < 0) return;
    const offset = Math.round(dy / 64);
    const to = Math.max(0, Math.min(active.length - 1, from + offset));
    if (from === to) return;
    const next = [...active];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    const archived = categoryStore.current.filter((category) => category.archivedAt);
    const nextCategories = [...next, ...archived];
    categoryStore.current = nextCategories;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCategories(nextCategories);
    setError('');
    setMessage('');
    const version = ++reorderVersion.current;
    // A fila mantém a ordem das escritas no banco. O ref permite que dois
    // gestos no mesmo frame partam da intenção mais recente, e não de um
    // snapshot de renderização antigo.
    reorderQueue.current = reorderQueue.current
      .catch(() => undefined)
      .then(() => reorderCategories(db, next.map((category) => category.id)))
      .catch(() => {
        if (version === reorderVersion.current) {
          setError('Não foi possível salvar a ordem das categorias.');
          void load();
        }
      });
  }

  function renderCategory(category: ManagedCategory) {
    const editing = editingId === category.id;
    const dragging = draggingId === category.id;
    const dragResponder = !category.archivedAt
      ? PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => setDraggingId(category.id),
        onPanResponderRelease: (_event, gesture) => {
          moveActiveCategory(category.id, gesture.dy);
          setDraggingId(null);
        },
        onPanResponderTerminate: () => setDraggingId(null),
      }).panHandlers
      : undefined;
    return (
      <View
        key={category.id}
        style={[
          styles.card,
          !editing && styles.compactCard,
          { backgroundColor: colors.backgroundElement },
          dragging && styles.draggingCard,
        ]}
      >
        <View style={styles.row}>
          {!category.archivedAt ? (
            <View
              {...dragResponder}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`Arrastar ${category.name}`}
              accessibilityActions={[
                { name: 'decrement', label: 'Mover para cima' },
                { name: 'increment', label: 'Mover para baixo' },
              ]}
              onAccessibilityAction={(event) => {
                const distance = event.nativeEvent.actionName === 'decrement' ? -76 : 76;
                moveActiveCategory(category.id, distance);
              }}
              style={styles.dragHandle}
            >
              <ThemedText themeColor="textSecondary">⋮⋮</ThemedText>
            </View>
          ) : null}
          <CategoryIcon
            icon={editing ? editingAppearance.icon : category.icon}
            color={editing ? editingAppearance.color : category.color}
          />
          {editing ? (
            <TextInput
              value={editingName}
              onChangeText={setEditingName}
              autoFocus
              onFocus={revealEditingField}
              onLayout={revealEditingField}
              accessibilityLabel={`Nome da categoria ${category.name}`}
              style={[styles.editInput, { color: colors.text, borderColor: colors.textSecondary }]}
            />
          ) : (
            <View style={styles.categoryName}>
              <ThemedText>{category.name}</ThemedText>
              {savingsIds.has(category.id) ? (
                <ThemedText type="small" themeColor="textSecondary">Poupança · fora do livre para gastar</ThemedText>
              ) : null}
            </View>
          )}
        </View>
        {editing ? (
          <>
            <CategoryAppearancePicker value={editingAppearance} onChange={setEditingAppearance} disabled={saving} />
            <Pressable
              onPress={() => setEditingSavings((current) => !current)}
              disabled={saving}
              accessibilityRole="switch"
              accessibilityState={{ checked: editingSavings }}
              accessibilityLabel={`${category.name} é poupança`}
              style={styles.savingsToggle}
            >
              <View style={styles.savingsCopy}>
                <ThemedText>É poupança</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Não entra no &quot;Livre para gastar&quot; e mostra quanto falta guardar.
                </ThemedText>
              </View>
              <View style={[styles.switchTrack, { backgroundColor: editingSavings ? '#18794E' : colors.backgroundSelected }]}>
                <View style={[styles.switchThumb, editingSavings && styles.switchThumbOn]} />
              </View>
            </Pressable>
          </>
        ) : null}
        <View style={[styles.actions, !editing && styles.inlineActions]}>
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
                setEditingSavings(savingsIds.has(category.id));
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
            onPress={() => archiveOrRestore(category)}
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
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
        >
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={() => {
              if (editingId) revealEditingField();
            }}
          >
          <BackButton />
          <ThemedText type="title" style={styles.screenTitle}>Categorias</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.intro}>Crie e organize categorias para seus gastos.</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.reorderHint}>
            Arraste as categorias para reordenar.
          </ThemedText>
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
            <Pressable
              style={styles.appearanceToggle}
              onPress={() => setAppearanceOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel={appearanceOpen ? 'Ocultar aparência' : 'Personalizar aparência'}
              accessibilityState={{ expanded: appearanceOpen }}
            >
              <CategoryIcon icon={appearance.icon} color={appearance.color} />
              <ThemedText themeColor="textSecondary">
                {appearanceOpen ? 'Ocultar aparência' : 'Personalizar aparência (opcional)'}
              </ThemedText>
            </Pressable>
            {appearanceOpen ? (
              <CategoryAppearancePicker value={appearance} onChange={setAppearance} disabled={saving} />
            ) : null}
            <Pressable onPress={add} disabled={saving} accessibilityRole="button" accessibilityLabel="Criar categoria" style={[styles.button, { backgroundColor: colors.text }, saving && styles.disabled]}>
              <ThemedText style={{ color: colors.background }}>Criar</ThemedText>
            </Pressable>
          </View>
          {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          {message ? <ThemedText accessibilityLiveRegion="polite" style={styles.success}>{message}</ThemedText> : null}
          <ThemedText type="subtitle">Ativas</ThemedText>
          {/* eslint-disable-next-line react-hooks/refs -- o helper só cria handlers do gesto. */}
          {active.length ? active.map((category) => renderCategory(category)) : <ThemedText themeColor="textSecondary">Nenhuma categoria ativa.</ThemedText>}
          <ThemedText type="subtitle" style={styles.archivedTitle}>Arquivadas</ThemedText>
          {/* eslint-disable-next-line react-hooks/refs -- o helper só cria handlers do gesto. */}
          {archived.length ? archived.map((category) => renderCategory(category)) : <ThemedText themeColor="textSecondary">Nenhuma categoria arquivada.</ThemedText>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  keyboardAvoiding: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
  loader: { flex: 1 },
  create: { gap: Spacing.two, marginVertical: Spacing.two },
  screenTitle: { fontSize: 32, lineHeight: 38 },
  intro: { fontSize: 15 },
  reorderHint: { fontSize: 13, lineHeight: 18, marginTop: -Spacing.one },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.three },
  editInput: { flex: 1, minHeight: 40, borderWidth: 1, borderRadius: 8, paddingHorizontal: Spacing.two },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionButton: { minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 12, padding: Spacing.two, gap: Spacing.one },
  compactCard: { flexDirection: 'row', alignItems: 'center' },
  row: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dragHandle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  categoryName: { flex: 1 },
  appearanceToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two },
  inlineActions: { flexWrap: 'nowrap', gap: Spacing.one },
  archivedTitle: { marginTop: Spacing.three },
  savingsToggle: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one },
  savingsCopy: { flex: 1, gap: Spacing.half },
  switchTrack: { width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: 'center' },
  switchThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  switchThumbOn: { alignSelf: 'flex-end' },
  draggingCard: { opacity: 0.72, transform: [{ scale: 1.02 }] },
  disabled: { opacity: 0.5 },
  error: { color: '#c62828' },
  success: { color: '#18794e' },
});
