import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getQuickCategories } from '@/../src/db/quick-launch';
import type { Category } from '@/../src/db/categories';
import { getFlag, setFlag, SETTINGS } from '@/../src/db/settings';
import { localDateString } from '@/../src/domain/date';
import { reportError } from '@/../src/feedback/error-log';
import { showToast } from '@/../src/feedback/toast';
import {
  pinQuickLaunchWidget,
  quickLaunchSupported,
  refreshQuickLaunch,
} from '@/../src/quick-launch';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SwitchTrack } from '@/components/ui/switch-track';
import { MaxContentWidth, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAppLockStore } from '@/../src/stores/app-lock';

/** Card 11: widget da tela inicial e atalhos do ícone. */
export default function QuickLaunchScreen() {
  const db = useSQLiteContext();
  const colors = useTheme();
  const [categories, setCategories] = useState<Category[]>([]);
  const [showValue, setShowValue] = useState(false);
  // Com o bloqueio com digital (Card 13), nenhum valor aparece fora do app.
  const lockEnabled = useAppLockStore((state) => state.enabled);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        try {
          const [quick, flag] = await Promise.all([
            getQuickCategories(db, localDateString()),
            getFlag(db, SETTINGS.widgetShowsFreeToSpend),
          ]);
          if (!active) return;
          setCategories(quick);
          setShowValue(flag);
        } catch (cause) {
          reportError('Widget e atalhos: carregar', cause);
          if (active) setError('Não foi possível carregar. Tente novamente.');
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [db]),
  );

  async function toggleValue() {
    const next = !showValue;
    setBusy(true);
    setError('');
    try {
      await setFlag(db, SETTINGS.widgetShowsFreeToSpend, next);
      setShowValue(next);
      await refreshQuickLaunch(db);
    } catch (cause) {
      reportError('Widget e atalhos: salvar', cause);
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function pin() {
    const asked = await pinQuickLaunchWidget();
    if (!asked) {
      showToast({
        type: 'error',
        message: 'Este celular não deixa adicionar por aqui',
        detail:
          'Segure um espaço vazio da tela inicial, toque em Widgets e procure Gerenciador de Gastos.',
        duration: 8000,
      });
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.titleBlock}>
            <ThemedText type="title">Widget e atalhos</ThemedText>
            <ThemedText themeColor="textSecondary">
              Lance um gasto sem procurar o app: um toque abre o Novo gasto com o teclado pronto e a
              categoria já marcada.
            </ThemedText>
          </View>

          {!quickLaunchSupported ? (
            <Card>
              <ThemedText themeColor="textSecondary">
                {Platform.OS === 'android'
                  ? 'O widget e os atalhos aparecem no app instalado (APK). No Expo Go eles não existem.'
                  : 'O widget e os atalhos são do app Android. No navegador eles não aparecem.'}
              </ThemedText>
            </Card>
          ) : null}

          {loading ? (
            <ActivityIndicator accessibilityLabel="Carregando" color={colors.text} />
          ) : (
            <>
              <Card style={styles.card}>
                <ThemedText type="defaultSemiBold">Widget na tela inicial</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Botão “+ Novo” e as categorias abaixo. Dá para aumentar ou diminuir segurando o
                  widget.
                </ThemedText>
                {quickLaunchSupported ? (
                  <Button
                    label="Adicionar à tela inicial"
                    variant="accent"
                    icon={{ ios: 'plus', android: 'add', web: 'add' }}
                    onPress={() => void pin()}
                  />
                ) : null}
              </Card>

              <Card style={styles.card}>
                <ThemedText type="defaultSemiBold">Atalhos do ícone</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Segure o ícone do app: aparecem “Novo gasto” e estas categorias.
                </ThemedText>
                <View style={styles.categories}>
                  {categories.length === 0 ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      Nenhuma categoria ativa.
                    </ThemedText>
                  ) : (
                    categories.map((category) => (
                      <View key={category.id} style={styles.categoryRow}>
                        <CategoryIcon icon={category.icon} color={category.color} size={20} />
                        <ThemedText>{category.name}</ThemedText>
                      </View>
                    ))
                  )}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  São as 3 que você mais usou nos últimos 30 dias. Mudam sozinhas.
                </ThemedText>
              </Card>

              <Card>
                <Pressable
                  onPress={() => void toggleValue()}
                  disabled={busy || lockEnabled}
                  accessibilityRole="switch"
                  accessibilityLabel="Mostrar Livre para gastar no widget"
                  accessibilityState={{
                    checked: showValue && !lockEnabled,
                    disabled: busy || lockEnabled,
                  }}
                  style={[styles.switchRow, lockEnabled && styles.disabled]}
                >
                  <View style={styles.switchText}>
                    <ThemedText type="defaultSemiBold">Mostrar Livre para gastar</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {lockEnabled
                        ? 'Indisponível com o bloqueio com digital ligado: o widget não mostra valores.'
                        : showValue
                          ? 'O widget mostra quanto ainda pode gastar no mês. Qualquer um que vir sua tela inicial também vê.'
                          : 'Desligado: o widget não mostra valores.'}
                    </ThemedText>
                  </View>
                  <SwitchTrack on={showValue && !lockEnabled} />
                </Pressable>
              </Card>
            </>
          )}

          {error ? (
            <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </ThemedText>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: {
    paddingHorizontal: ScreenPadding,
    paddingTop: Spacing.two,
    paddingBottom: 48,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  titleBlock: { gap: Spacing.one, marginTop: Spacing.two },
  card: { gap: Spacing.two },
  categories: { gap: Spacing.two },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 32 },
  switchRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  switchText: { flex: 1, gap: 2 },
  disabled: { opacity: 0.5 },
});
