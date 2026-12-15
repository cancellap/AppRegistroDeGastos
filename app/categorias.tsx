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
import { AppIcon } from '@/components/app-icon';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fieldStyles } from '@/components/ui/field-styles';
import { SwitchTrack } from '@/components/ui/switch-track';
import { Colors, MaxContentWidth, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { showToast } from '@/../src/feedback/toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/back-button';
import { CategoryAppearancePicker } from '@/components/category-appearance-picker';
import { CategoryIcon } from '@/components/category-icon';
import {
  DEFAULT_CATEGORY_APPEARANCE,
  type CategoryAppearance,
} from '@/constants/category-appearance';
import { reportError } from '@/../src/feedback/error-log';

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
  const [editingAppearance, setEditingAppearance] = useState<CategoryAppearance>(
    DEFAULT_CATEGORY_APPEARANCE,
  );
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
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
      const [loaded, savings] = await Promise.all([getCategories(db), getSavingsCategoryIds(db)]);
      categoryStore.current = loaded;
      setCategories(loaded);
      setSavingsIds(savings ?? new Set());
    } catch (cause) {
      reportError('Categorias: carregar', cause);
      setError('Não foi possível carregar as categorias.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    const task = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(task);
  }, [load]);

  async function run(action: () => Promise<void>, success: string) {
    setSaving(true);
    setError('');
    try {
      await action();
      await load();
      showToast({ message: success });
    } catch (cause) {
      reportError('Categorias: salvar', cause);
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
    }, 'Categoria criada');
  }

  function saveCategory(id: number) {
    void run(async () => {
      await updateCategory(db, id, editingName, editingAppearance);
      if (editingSavings !== savingsIds.has(id)) {
        await setCategorySavings(db, id, editingSavings);
      }
      setEditingId(null);
    }, 'Categoria atualizada');
  }

  function archiveOrRestore(category: ManagedCategory) {
    if (category.archivedAt) {
      void run(() => restoreCategory(db, category.id), `Categoria "${category.name}" restaurada`);
      return;
    }
    void run(() => archiveCategory(db, category.id), `Categoria "${category.name}" arquivada`);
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
    const version = ++reorderVersion.current;
    // A fila mantém a ordem das escritas no banco. O ref permite que dois
    // gestos no mesmo frame partam da intenção mais recente, e não de um
    // snapshot de renderização antigo.
    reorderQueue.current = reorderQueue.current
      .catch(() => undefined)
      .then(() =>
        reorderCategories(
          db,
          next.map((category) => category.id),
        ),
      )
      .catch((cause) => {
        reportError('Categorias: reordenar', cause);
        if (version === reorderVersion.current) {
          showToast({ type: 'error', message: 'Não foi possível salvar a ordem das categorias.' });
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
              <AppIcon
                name={{
                  ios: 'line.3.horizontal',
                  android: 'drag_indicator',
                  web: 'drag_indicator',
                }}
                color={colors.textSecondary}
                size={20}
              />
            </View>
          ) : null}
          <View
            style={[
              styles.iconTile,
              { backgroundColor: `${editing ? editingAppearance.color : category.color}1F` },
            ]}
          >
            <CategoryIcon
              icon={editing ? editingAppearance.icon : category.icon}
              color={editing ? editingAppearance.color : category.color}
              size={18}
            />
          </View>
          {editing ? (
            <TextInput
              value={editingName}
              onChangeText={setEditingName}
              autoFocus
              onFocus={revealEditingField}
              onLayout={revealEditingField}
              accessibilityLabel={`Nome da categoria ${category.name}`}
              style={[
                fieldStyles.input,
                styles.editInput,
                { color: colors.text, backgroundColor: colors.background },
              ]}
            />
          ) : (
            <View style={styles.categoryName}>
              <ThemedText type="defaultSemiBold" numberOfLines={1}>
                {category.name}
              </ThemedText>
              {savingsIds.has(category.id) ? (
                <ThemedText type="caption" themeColor="textSecondary">
                  Poupança · fora do livre para gastar
                </ThemedText>
              ) : null}
            </View>
          )}
        </View>
        {editing ? (
          <>
            <CategoryAppearancePicker
              value={editingAppearance}
              onChange={setEditingAppearance}
              disabled={saving}
            />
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
              <SwitchTrack on={editingSavings} />
            </Pressable>
          </>
        ) : null}
        <View style={[styles.actions, !editing && styles.inlineActions]}>
          {editing ? (
            <>
              <Button
                variant="ghost"
                label="Cancelar"
                onPress={() => setEditingId(null)}
                disabled={saving}
                accessibilityLabel={`Cancelar edição de ${category.name}`}
              />
              <Button
                variant="primary"
                label="Salvar"
                onPress={() => saveCategory(category.id)}
                disabled={saving}
                accessibilityLabel={`Salvar categoria ${category.name}`}
              />
            </>
          ) : (
            <IconButton
              icon={{ ios: 'pencil', android: 'edit', web: 'edit' }}
              color={colors.textSecondary}
              style={{ backgroundColor: colors.background }}
              disabled={saving}
              onPress={() => {
                setEditingId(category.id);
                setEditingName(category.name);
                setEditingAppearance({ icon: category.icon, color: category.color });
                setEditingSavings(savingsIds.has(category.id));
                setError('');
              }}
              accessibilityLabel={`Editar ${category.name}`}
            />
          )}
          {category.archivedAt ? (
            <Button
              label="Restaurar"
              onPress={() => archiveOrRestore(category)}
              disabled={saving}
              accessibilityLabel={`Restaurar ${category.name}`}
              style={{ backgroundColor: colors.background }}
            />
          ) : editing ? null : (
            <IconButton
              icon={{ ios: 'archivebox', android: 'archive', web: 'archive' }}
              color={colors.textSecondary}
              style={{ backgroundColor: colors.background }}
              onPress={() => archiveOrRestore(category)}
              disabled={saving}
              accessibilityLabel={`Arquivar ${category.name}`}
            />
          )}
        </View>
      </View>
    );
  }

  if (loading)
    return (
      <ActivityIndicator
        accessibilityLabel="Carregando categorias"
        color={colors.text}
        style={styles.loader}
      />
    );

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
            <ThemedText type="title" style={styles.screenTitle}>
              Categorias
            </ThemedText>
            <ThemedText themeColor="textSecondary">
              Crie e organize categorias para seus gastos.
            </ThemedText>
            <ThemedText themeColor="textSecondary" type="caption" style={styles.reorderHint}>
              Arraste as categorias para reordenar.
            </ThemedText>
            <Card style={styles.create}>
              <TextInput
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setError('');
                }}
                placeholder="Nome da categoria"
                placeholderTextColor={colors.textSecondary}
                accessibilityLabel="Nome da nova categoria"
                style={[
                  fieldStyles.input,
                  { color: colors.text, backgroundColor: colors.background },
                ]}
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
                <ThemedText type="small" themeColor="textSecondary">
                  {appearanceOpen ? 'Ocultar aparência' : 'Personalizar aparência (opcional)'}
                </ThemedText>
              </Pressable>
              {appearanceOpen ? (
                <CategoryAppearancePicker
                  value={appearance}
                  onChange={setAppearance}
                  disabled={saving}
                />
              ) : null}
              <Button
                variant="primary"
                label="Criar"
                onPress={add}
                disabled={saving}
                accessibilityLabel="Criar categoria"
              />
            </Card>
            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
                {error}
              </ThemedText>
            ) : null}
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Ativas
            </ThemedText>
            {/* eslint-disable-next-line react-hooks/refs -- o helper só cria handlers do gesto. */}
            {active.length ? (
              active.map((category) => renderCategory(category))
            ) : (
              <ThemedText themeColor="textSecondary">Nenhuma categoria ativa.</ThemedText>
            )}
            <ThemedText type="subtitle" style={styles.archivedTitle}>
              Arquivadas
            </ThemedText>
            {/* eslint-disable-next-line react-hooks/refs -- o helper só cria handlers do gesto. */}
            {archived.length ? (
              archived.map((category) => renderCategory(category))
            ) : (
              <ThemedText themeColor="textSecondary">Nenhuma categoria arquivada.</ThemedText>
            )}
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
  content: {
    paddingHorizontal: ScreenPadding,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.five,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  loader: { flex: 1 },
  create: { gap: Spacing.two, marginVertical: Spacing.two },
  screenTitle: { marginTop: Spacing.three },
  reorderHint: { marginTop: -Spacing.one },
  editInput: { flex: 1, minWidth: 0 },
  card: {
    borderRadius: Radius.large,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    gap: Spacing.two,
  },
  compactCard: { flexDirection: 'row', alignItems: 'center' },
  row: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  dragHandle: { width: 32, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: { flex: 1, minWidth: 0 },
  appearanceToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two },
  inlineActions: { flexWrap: 'nowrap', gap: Spacing.one + 2 },
  sectionTitle: { marginTop: Spacing.two },
  archivedTitle: { marginTop: Spacing.four },
  savingsToggle: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  savingsCopy: { flex: 1, gap: Spacing.half },
  draggingCard: { opacity: 0.85, transform: [{ scale: 1.02 }] },
});
