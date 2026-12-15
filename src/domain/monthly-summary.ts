/**
 * Resumo do mês (Card 12): o texto da notificação do 5º dia útil, a partir
 * dos totais do mês resumido e do anterior. Função pura, sem banco.
 */
import { formatCents } from './money';
import { shiftMonthString } from './month';

export const SUMMARY_BUSINESS_DAY = 5;

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1];
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** R$ sem centavos quando redondo, para caber na notificação. */
function money(cents: number): string {
  const text = formatCents(Math.abs(cents)).replace(/\s/g, ' ');
  return text.endsWith(',00') ? text.slice(0, -3) : text;
}

export type SummaryCategory = {
  name: string;
  spentCents: number;
  previousCents: number;
  /** Categoria de poupança: não entra em "cresceu" nem em "caiu". */
  savings: boolean;
};

export type MonthlySummaryInput = {
  /** Mês resumido (AAAA-MM). */
  month: string;
  /** Gastos do mês, o mesmo total da aba Mês. */
  spentCents: number;
  /** Gastos do mês anterior; null se não há dados dele. */
  previousCents: number | null;
  categories: readonly SummaryCategory[];
  /** Planejado do mês (0 se não houve planejamento). */
  plannedCents: number;
  /** "Livre para gastar" no fim do mês: positivo sobrou, negativo passou. */
  freeToSpendCents: number;
};

export type SummaryText = { title: string; body: string };

/** Variação em % arredondada, sem sinal (o texto diz "a mais"/"a menos"). */
export function percentChange(current: number, previous: number): number {
  return Math.round((Math.abs(current - previous) / previous) * 100);
}

export function buildMonthlySummary(input: MonthlySummaryInput): SummaryText {
  const name = monthName(input.month);
  const previousName = monthName(shiftMonthString(input.month, -1));
  const parts: string[] = [];

  let first = `${capitalize(name)}: ${money(input.spentCents)} em gastos`;
  if (input.previousCents && input.previousCents > 0) {
    if (input.spentCents === input.previousCents) {
      first += `, igual a ${previousName}`;
    } else {
      const percent = percentChange(input.spentCents, input.previousCents);
      const direction = input.spentCents > input.previousCents ? 'a mais' : 'a menos';
      first +=
        percent === 0
          ? `, quase igual a ${previousName}`
          : `, ${percent}% ${direction} que ${previousName}`;
    }
  }
  parts.push(`${first}.`);

  if (input.previousCents && input.previousCents > 0) {
    const changes = input.categories
      .filter((category) => !category.savings)
      .map((category) => ({
        name: category.name,
        delta: category.spentCents - category.previousCents,
      }))
      .filter((category) => category.delta !== 0)
      .sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name, 'pt-BR'));
    const grew = changes[0];
    const fell = changes[changes.length - 1];
    if (grew && grew.delta > 0) {
      parts.push(`${grew.name} foi o que mais cresceu (+${money(grew.delta)}).`);
    } else if (fell && fell.delta < 0) {
      parts.push(
        `Nenhuma categoria cresceu; ${fell.name} foi a que mais caiu (−${money(fell.delta)}).`,
      );
    }
  }

  if (input.plannedCents > 0) {
    parts.push(
      input.freeToSpendCents >= 0
        ? `Ficou ${money(input.freeToSpendCents)} dentro do planejado.`
        : `Passou ${money(input.freeToSpendCents)} do planejado.`,
    );
  }

  return { title: `Resumo de ${name}`, body: parts.join(' ') };
}

/** Texto enquanto o mês ainda não acabou (trocado ao abrir o app depois). */
export function pendingSummary(month: string): SummaryText {
  const name = monthName(month);
  return { title: `Resumo de ${name}`, body: `Seu resumo de ${name} está pronto. Toque para ver.` };
}

export type PlannedSummary = {
  /** Mês resumido (AAAA-MM). */
  month: string;
  /** Dia da notificação (AAAA-MM-DD), o 5º dia útil do mês seguinte. */
  date: string;
  /** O mês resumido já acabou: dá para pôr os números no texto. */
  closed: boolean;
};

/**
 * As próximas `count` notificações de resumo a partir de `today` e `hour`
 * (hora local). Se hoje é o dia e a hora já passou, começa no mês seguinte.
 */
export function planSummaryNotifications(
  today: string,
  nowHour: number,
  nowMinute: number,
  hour: number,
  nthDay: (month: string, n: number) => string,
  count = 3,
): PlannedSummary[] {
  const currentMonth = today.slice(0, 7);
  const planned: PlannedSummary[] = [];
  for (let offset = 0; planned.length < count; offset += 1) {
    const fireMonth = shiftMonthString(currentMonth, offset);
    const date = nthDay(fireMonth, SUMMARY_BUSINESS_DAY);
    const passed =
      date < today || (date === today && (nowHour > hour || (nowHour === hour && nowMinute > 0)));
    if (passed) continue;
    const month = shiftMonthString(fireMonth, -1);
    planned.push({ month, date, closed: month < currentMonth });
  }
  return planned;
}
