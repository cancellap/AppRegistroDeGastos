import type { SymbolViewProps } from 'expo-symbols';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { checkDatabaseSchema, exportBackup, MIGRATION_NAMES, restoreBackup } from '@/db';
import { prepareRestoredSettings, reloadAppLock } from '@/security/app-lock';
import {
  backupFileName,
  parseBackup,
  summarizeBackup,
  type Backup,
  type BackupSummary,
} from '@/domain/backup';
import { formatDateForDisplay } from '@/domain/date';
import { pickTextFile, saveTextFile } from '@/files/data-files';
import { AppIcon } from '@/components/app-icon';
import { BackButton } from '@/components/back-button';
import { clearErrorLog, formatErrorLog, reportError, useErrorLogStore } from '@/feedback/error-log';
import { useReceiptStore } from '@/receipt/store';
import { showToast } from '@/feedback/toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MaxContentWidth, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Pending = { backup: Backup; summary: BackupSummary; fileName: string };

function exportedLabel(exportedAt: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(exportedAt)) return 'Backup sem data';
  const time = exportedAt.slice(11, 16);
  return `Backup de ${formatDateForDisplay(exportedAt.slice(0, 10))}${time ? ` às ${time}` : ''}`;
}

function summaryLines(summary: BackupSummary): string[] {
  const count = (value: number, one: string, many: string) =>
    `${value} ${value === 1 ? one : many}`;
  return [
    count(summary.transactions, 'gasto', 'gastos'),
    count(summary.months, 'mês planejado', 'meses planejados'),
    count(summary.categories, 'categoria', 'categorias'),
    count(summary.recurring, 'mensalidade', 'mensalidades'),
    count(summary.installments, 'parcelamento', 'parcelamentos'),
    count(summary.debts, 'pendência', 'pendências'),
    `${count(summary.investments, 'investimento', 'investimentos')} e ${count(summary.movements, 'movimento', 'movimentos')}`,
  ];
}

export default function DataScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useTheme();
  const [busy, setBusy] = useState<'export' | 'pick' | 'restore' | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const errors = useErrorLogStore((state) => state.entries);
  const receiptText = useReceiptStore((state) => state.lastText);
  const [schemaProblems, setSchemaProblems] = useState<string[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      checkDatabaseSchema(db)
        .then((problems) => {
          if (active) setSchemaProblems(problems);
        })
        .catch((cause) => {
          reportError('Banco de dados: conferir', cause);
          if (active) setSchemaProblems(['Não foi possível conferir o banco.']);
        });
      return () => {
        active = false;
      };
    }, [db]),
  );

  async function shareErrors() {
    const header =
      schemaProblems && schemaProblems.length > 0
        ? `Banco de dados:\n${schemaProblems.join('\n')}\n\n`
        : '';
    try {
      await Share.share({ message: `${header}${formatErrorLog(errors)}` });
    } catch (cause) {
      reportError('Diagnóstico: compartilhar', cause);
    }
  }

  async function shareReceiptText() {
    if (!receiptText) return;
    try {
      await Share.share({ message: receiptText });
    } catch (cause) {
      reportError('Diagnóstico: compartilhar notinha', cause);
    }
  }

  async function runExport() {
    setBusy('export');
    setError('');
    try {
      const backup = await exportBackup(db);
      const name = backupFileName(backup.exportedAt);
      await saveTextFile(name, JSON.stringify(backup), 'application/json');
      showToast({
        message: 'Backup salvo',
        detail: `${name}. Guarde no Drive ou mande para você mesmo.`,
      });
    } catch (cause) {
      reportError('Backup: exportar', cause);
      showToast({ type: 'error', message: 'Não foi possível exportar o backup. Tente novamente.' });
    } finally {
      setBusy(null);
    }
  }

  async function chooseBackup() {
    setBusy('pick');
    setError('');
    try {
      const file = await pickTextFile('json');
      if (!file) return;
      const parsed = parseBackup(file.text, MIGRATION_NAMES);
      if (!parsed.ok) {
        setPending(null);
        setError(parsed.error);
        return;
      }
      setPending({
        backup: parsed.backup,
        summary: summarizeBackup(parsed.backup),
        fileName: file.name,
      });
    } catch (cause) {
      reportError('Backup: ler arquivo', cause);
      setError('Não foi possível ler o arquivo.');
    } finally {
      setBusy(null);
    }
  }

  async function confirmRestore() {
    if (!pending) return;
    setBusy('restore');
    setError('');
    try {
      const settings = await prepareRestoredSettings(pending.backup.settings);
      await restoreBackup(db, { ...pending.backup, ...(settings ? { settings } : {}) });
      await reloadAppLock(db);
      setPending(null);
      showToast({ message: 'Backup restaurado', detail: 'Seus dados agora são os do arquivo.' });
    } catch (cause) {
      reportError('Backup: restaurar', cause);
      showToast({
        type: 'error',
        message: 'Não foi possível restaurar',
        detail: 'O arquivo tem dados que o app recusou. Nada foi alterado.',
      });
    } finally {
      setBusy(null);
    }
  }

  function navRow(
    icon: SymbolViewProps['name'],
    title: string,
    subtitle: string,
    onPress: () => void,
    first: boolean,
  ) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={({ pressed }) => [
          styles.navRow,
          !first && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.iconBubble, { backgroundColor: colors.dataSoft }]}>
          <AppIcon name={icon} color={colors.data} size={20} />
        </View>
        <View style={styles.flex}>
          <ThemedText type="smallBold">{title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {subtitle}
          </ThemedText>
        </View>
        <AppIcon
          name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
          color={colors.textSecondary}
          size={18}
        />
      </Pressable>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.titleBlock}>
            <ThemedText type="title">Planilha e backup</ThemedText>
            <ThemedText themeColor="textSecondary">
              Traga o histórico da planilha e guarde uma cópia de tudo.
            </ThemedText>
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
              IMPORTAR DA PLANILHA
            </ThemedText>
            <Card style={styles.list}>
              {navRow(
                { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
                'Gastos de um mês',
                'Cole a aba do mês: gastos, renda e planejado',
                () => router.push({ pathname: '/importar', params: { tipo: 'gastos' } } as never),
                true,
              )}
              {navRow(
                { ios: 'chart.line.uptrend.xyaxis', android: 'savings', web: 'savings' },
                'Aportes e retiradas',
                'Da aba Poupança ou de um CSV',
                () =>
                  router.push({ pathname: '/importar', params: { tipo: 'movimentos' } } as never),
                false,
              )}
            </Card>
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
              BACKUP
            </ThemedText>
            <Card style={styles.card}>
              <ThemedText themeColor="textSecondary">
                Um arquivo com tudo: gastos, planejamento, mensalidades, parcelas, pendências e
                investimentos. Para trocar de celular, exporte aqui e restaure no novo.
              </ThemedText>
              <Button
                large
                variant="primary"
                icon={{ ios: 'square.and.arrow.up', android: 'download', web: 'download' }}
                label="Exportar backup"
                onPress={() => void runExport()}
                loading={busy === 'export'}
                disabled={busy !== null}
              />
              <Button
                large
                icon={{
                  ios: 'arrow.counterclockwise',
                  android: 'settings_backup_restore',
                  web: 'settings_backup_restore',
                }}
                label="Restaurar backup"
                onPress={() => void chooseBackup()}
                loading={busy === 'pick'}
                disabled={busy !== null}
                style={{ backgroundColor: colors.background }}
              />
            </Card>
          </View>

          {error ? (
            <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </ThemedText>
          ) : null}

          {pending ? (
            <Card style={styles.card}>
              <ThemedText type="subtitle">{exportedLabel(pending.summary.exportedAt)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {pending.fileName}
              </ThemedText>
              <View style={styles.summary}>
                {summaryLines(pending.summary).map((line) => (
                  <View key={line} style={styles.summaryRow}>
                    <View style={[styles.dot, { backgroundColor: colors.data }]} />
                    <ThemedText type="small">{line}</ThemedText>
                  </View>
                ))}
              </View>
              <View style={[styles.warning, { backgroundColor: colors.dangerSoft }]}>
                <AppIcon
                  name={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }}
                  color={colors.danger}
                  size={18}
                />
                <ThemedText type="small" style={[styles.flex, { color: colors.danger }]}>
                  Restaurar substitui todos os dados deste aparelho pelos do arquivo. Se quiser
                  guardar os atuais, exporte antes.
                </ThemedText>
              </View>
              <Button
                label="Exportar os dados atuais antes"
                onPress={() => void runExport()}
                disabled={busy !== null}
                style={{ backgroundColor: colors.background }}
              />
              <Button
                variant="danger"
                label="Substituir meus dados"
                onPress={() => void confirmRestore()}
                loading={busy === 'restore'}
                disabled={busy !== null}
              />
              <Button
                variant="ghost"
                label="Cancelar"
                onPress={() => setPending(null)}
                disabled={busy !== null}
              />
            </Card>
          ) : null}

          <View style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
              DIAGNÓSTICO
            </ThemedText>
            <Card style={styles.card}>
              <View style={styles.summaryRow}>
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor:
                        schemaProblems && schemaProblems.length > 0 ? colors.danger : colors.data,
                    },
                  ]}
                />
                <ThemedText type="smallBold">
                  {schemaProblems === null
                    ? 'Conferindo o banco de dados…'
                    : schemaProblems.length === 0
                      ? 'Banco de dados em ordem'
                      : 'O banco de dados tem um problema'}
                </ThemedText>
              </View>
              {schemaProblems?.map((problem) => (
                <ThemedText key={problem} type="small" style={{ color: colors.danger }}>
                  {problem}
                </ThemedText>
              ))}
              {errors.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Nenhum erro desde que o app abriu.
                </ThemedText>
              ) : (
                <>
                  <ThemedText type="small" themeColor="textSecondary">
                    Erros desde que o app abriu. Se algo não funcionou, compartilhe os detalhes para
                    descobrir o motivo.
                  </ThemedText>
                  {errors.slice(0, 5).map((entry) => (
                    <View key={entry.id} style={styles.errorRow}>
                      <ThemedText type="smallBold">{entry.where}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {entry.at.slice(11, 16)} · {entry.message}
                      </ThemedText>
                    </View>
                  ))}
                  <Button
                    icon={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }}
                    label="Compartilhar detalhes"
                    onPress={() => void shareErrors()}
                    style={{ backgroundColor: colors.background }}
                  />
                  <Button variant="ghost" label="Limpar lista" onPress={clearErrorLog} />
                </>
              )}
              {receiptText ? (
                <>
                  <ThemedText type="small" themeColor="textSecondary">
                    A última notinha lida não saiu certa? Compartilhe o texto que o celular leu dela
                    para ajustar o leitor.
                  </ThemedText>
                  <Button
                    icon={{ ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' }}
                    label="Compartilhar texto da última notinha"
                    onPress={() => void shareReceiptText()}
                    style={{ backgroundColor: colors.background }}
                  />
                </>
              ) : null}
            </Card>
          </View>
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
    paddingBottom: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
  },
  titleBlock: { gap: Spacing.one, marginTop: Spacing.two },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8, marginTop: Spacing.one },
  list: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.three },
  navRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  iconBubble: {
    width: 40,
    height: 40,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  card: { gap: Spacing.three },
  summary: { gap: Spacing.one },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 6, height: 6, borderRadius: 3 },
  errorRow: { gap: 2 },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
});
