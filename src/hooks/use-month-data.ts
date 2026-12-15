import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';

import {
  applyRecurringExpenses,
  getCategories,
  getMonth,
  getMonthlyReport,
  getOrCreateMonth,
  getSavingsCategoryIds,
  getTransactionsForMonth,
  previewMonth,
  type MonthlyPlan,
  type Transaction,
} from '@/db';
import { localDateString } from '@/domain/date';
import { calculateMonthSummary, monthFromDate, type MonthSummary } from '@/domain/month';
import { buildMonthCategoryInputs } from '@/domain/month-overview';
import { reportError } from '@/feedback/error-log';

export type MonthData = {
  plan: MonthlyPlan;
  transactions: Transaction[];
  summary: MonthSummary;
  /** O mês ainda não existia: renda e planejado vieram de outro mês (ou estão vazios). */
  isNew: boolean;
  /** Mês futuro mostrado só como prévia, sem ser criado. */
  preview: boolean;
  /** Há renda ou planejado vindos do mês anterior. */
  inherited: boolean;
};

export type MonthDataState = {
  data: MonthData | null;
  /** Mês a que `data` pertence (pode ser o anterior enquanto o novo carrega). */
  loadedMonth: string | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
};

/**
 * Carrega tudo o que a aba Mês mostra e recarrega sempre que a tela ganha foco.
 * Respostas atrasadas de um mês anterior são descartadas.
 */
export function useMonthData(month: string): MonthDataState {
  const db = useSQLiteContext();
  const [data, setData] = useState<MonthData | null>(null);
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadSequence = useRef(0);

  const reload = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const isCurrent = () => sequence === loadSequence.current;
    setLoading(true);
    setError('');
    try {
      const currentMonth = monthFromDate(localDateString());
      try {
        // Mensalidades: lança o que faltar até o mês atual, sem duplicar.
        await applyRecurringExpenses(db, currentMonth);
      } catch (cause) {
        // Uma falha aqui não impede de ver o mês; tenta de novo no próximo foco.
        reportError('Mês: lançar mensalidades', cause);
      }
      const existing = await getMonth(db, month);
      // Mês futuro só é mostrado como prévia: criá-lo agora congelaria uma
      // cópia do plano de hoje. Ele nasce quando chegar ou quando for planejado.
      const preview = !existing && month > currentMonth;
      const plan =
        existing ??
        (preview ? (await previewMonth(db, month)).plan : await getOrCreateMonth(db, month));
      const [transactions, report, categories, savingsIds] = await Promise.all([
        getTransactionsForMonth(db, month),
        getMonthlyReport(db, month),
        getCategories(db),
        getSavingsCategoryIds(db),
      ]);
      if (!isCurrent()) return;
      const inputs = buildMonthCategoryInputs({
        budgets: plan.budgets,
        spending: report.categories,
        categories,
        savingsIds,
      });
      setData({
        plan,
        transactions,
        summary: calculateMonthSummary(plan.incomeCents, inputs),
        isNew: !existing,
        preview,
        inherited: plan.incomeCents > 0 || plan.budgets.length > 0,
      });
      setLoadedMonth(month);
    } catch (cause) {
      reportError('Mês: carregar', cause);
      if (isCurrent()) setError('Não foi possível carregar este mês. Tente novamente.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [db, month]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => {
        // Saiu da tela: ignora o que ainda estiver carregando.
        loadSequence.current += 1;
      };
    }, [reload]),
  );

  return { data, loadedMonth, loading, error, reload };
}
