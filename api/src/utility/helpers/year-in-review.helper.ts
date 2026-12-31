import { EMAIL_COLORS, EmailTemplateHelper } from './email-template.helper';
import {
  Formatter,
  SummaryHealth,
  SummaryLanguage,
  STATUS_COLORS,
  escape,
  format,
  healthRow,
  muted,
  row,
  section,
  totalRow,
} from './monthly-summary.helper';

// Resumen del año (#313): arma el resumen y el email sin base de datos ni envío, para poder probarlo.
// El manager junta los datos con los mismos managers y helpers que las pantallas (evolución del patrimonio,
// flujo de caja de MyMoney, indicadores) para que los montos coincidan. Todo en guaraníes, como los indicadores.

export interface YearNetWorthPoint {
  // 'YYYY-MM': valor al cierre del mes (o a hoy en el mes en curso), como en la evolución del patrimonio
  month: string;
  total: number;
  liabilities: number;
}

export interface YearSpendingMonth {
  month: string;
  consumption: number;
  movementCount: number;
}

export interface YearInReviewInput {
  year: number;
  // 'YYYY-MM-DD': si es del mismo año, el resumen va hasta hoy
  today: string;
  // Del diciembre anterior al último mes del año (o al de hoy), ascendente
  netWorthPoints: YearNetWorthPoint[];
  // Primer mes con saldos de cuentas cargados; antes de ese mes el patrimonio no es real
  firstBalanceMonth: string | null;
  // Aportes y retiros de ahorros del año (MovementType: 1 aporte, 2 retiro)
  savingsMovements: { date: string; amount: number; movementType: number }[];
  // Ahorros cobrados en el año; gain = lo cobrado menos lo ahorrado (null si no se sabe)
  payouts: { name: string; date: string; amount: number; gain: number | null }[];
  // Cuotas pagadas en el año de préstamos que debo
  loanPayments: { date: string; amount: number }[];
  // Préstamos que debo terminados en el año
  finishedLoans: { name: string; date: string }[];
  // Consumo de MyMoney por mes del año y del anterior; null si no usa MyMoney
  spending: {
    months: YearSpendingMonth[];
    previousYearMonths: YearSpendingMonth[];
    categories: { name: string; amount: number }[];
  } | null;
  // Cómo terminaron los indicadores; null si el año ya quedó lejos (no hay foto de esa fecha)
  health: SummaryHealth | null;
}

export interface YearMonthChange {
  month: string;
  change: number;
}

export interface YearNetWorthResult {
  // Mes de partida: diciembre del año anterior, o el primero con saldos si empezó a usar la app en el año
  startMonth: string;
  start: number;
  endMonth: string;
  end: number;
  change: number;
  // null si el patrimonio de partida no era positivo (el % no tiene sentido)
  changePercentage: number | null;
  bestMonth: YearMonthChange | null;
  // Solo si algún mes bajó
  worstMonth: YearMonthChange | null;
  // Empezó a cargar saldos durante el año: el cambio es desde startMonth
  partial: boolean;
}

export interface YearSavingsResult {
  contributed: number;
  withdrawn: number;
  payouts: { name: string; date: string; amount: number; gain: number | null }[];
  payoutTotal: number;
  // Suma de lo ganado en los cobros que se sabe
  gain: number;
}

export interface YearDebtsResult {
  paid: number;
  paymentCount: number;
  start: number;
  end: number;
  // Positivo = la deuda bajó
  reduction: number;
  finishedLoans: { name: string; date: string }[];
}

export interface YearSpendingResult {
  total: number;
  // Meses del año con movimientos importados y los que faltan (hasta el último mes del resumen)
  monthsWithData: string[];
  missingMonths: string[];
  topCategories: { name: string; amount: number; percentage: number }[];
  topMonth: { month: string; amount: number } | null;
  // Mismos meses del año anterior con datos en los dos años; null si no hay con qué comparar
  previousYear: { total: number; change: number; changePercentage: number | null; months: number } | null;
}

export interface YearInReviewResult {
  year: number;
  // El año todavía no terminó: los números van hasta hoy
  inProgress: boolean;
  lastMonth: string;
  netWorth: YearNetWorthResult | null;
  savings: YearSavingsResult | null;
  debts: YearDebtsResult | null;
  spending: YearSpendingResult | null;
  health: SummaryHealth | null;
}

export interface YearInReviewEmailInput {
  language: SummaryLanguage;
  userName: string;
  // Link a la pantalla "Tu año"
  reviewUrl: string;
  review: YearInReviewResult;
}

export interface YearInReviewEmail {
  subject: string;
  html: string;
}

const TOP_CATEGORIES = 5;
const MOVEMENT_DEPOSIT = 1;
const MOVEMENT_WITHDRAWAL = 2;

const TEXTS: Record<SummaryLanguage, Record<string, string>> = {
  es: {
    subject: 'Tu {year} en números',
    greeting: 'Hola {name}, este es el resumen de tu {year}.',
    netWorthTitle: 'Patrimonio',
    netWorthFrom: 'Al cierre de {month}',
    netWorthTo: 'Al cierre de {month}',
    change: 'Cambio',
    partial: 'Empezaste a cargar saldos en {month}: el cambio es desde ese mes.',
    bestMonth: 'Mejor mes: {month} ({amount})',
    worstMonth: 'Mes más flojo: {month} ({amount})',
    savingsTitle: 'Ahorro',
    contributed: 'Aportaste a tus ahorros',
    withdrawn: 'Retiraste de tus ahorros',
    payouts: 'Cobraste {count} ahorros',
    gain: 'Ganaste en intereses',
    debtsTitle: 'Deudas',
    paid: 'Pagaste en cuotas',
    debtStart: 'Deuda al empezar el año',
    debtEnd: 'Deuda al terminar',
    finished: 'Terminaste de pagar: {names}',
    spendingTitle: 'Gastos (MyMoney)',
    spendingTotal: 'Gastaste en total',
    topMonth: 'Mes de mayor gasto: {month} ({amount})',
    vsPrevious: 'Comparado con los mismos {months} meses de {year}: {change}',
    missingMonths: 'Faltan importar {count} meses: los gastos están incompletos.',
    healthTitle: 'Cómo terminaste',
    cushion: 'Meses de colchón',
    savingsRate: '% de ahorro',
    debtRate: '% de cuotas',
    months: '{value} meses',
    good: 'Bien',
    warning: 'Atención',
    bad: 'Mal',
    closingGrew: 'Este año tu patrimonio creció {amount}.',
    closingFell: 'Este año tu patrimonio bajó {amount}.',
    closingSame: 'Este año tu patrimonio se mantuvo.',
    closingLoans: 'Terminaste de pagar {count} préstamos.',
    closingLoan: 'Terminaste de pagar un préstamo.',
    closingSaved: 'Aportaste {amount} a tus ahorros.',
    open: 'Ver tu año completo',
    footer: 'Este resumen llega una vez por año, a principios de enero. Podés desactivarlo en Parámetros financieros (resumen mensual por email).',
  },
  en: {
    subject: 'Your {year} in numbers',
    greeting: 'Hi {name}, this is the summary of your {year}.',
    netWorthTitle: 'Net worth',
    netWorthFrom: 'At the end of {month}',
    netWorthTo: 'At the end of {month}',
    change: 'Change',
    partial: 'You started entering balances in {month}: the change is since that month.',
    bestMonth: 'Best month: {month} ({amount})',
    worstMonth: 'Weakest month: {month} ({amount})',
    savingsTitle: 'Savings',
    contributed: 'You put into savings',
    withdrawn: 'You took out of savings',
    payouts: 'You collected {count} savings',
    gain: 'You earned in interest',
    debtsTitle: 'Debts',
    paid: 'You paid in installments',
    debtStart: 'Debt at the start of the year',
    debtEnd: 'Debt at the end',
    finished: 'You paid off: {names}',
    spendingTitle: 'Spending (MyMoney)',
    spendingTotal: 'You spent in total',
    topMonth: 'Highest spending month: {month} ({amount})',
    vsPrevious: 'Compared with the same {months} months of {year}: {change}',
    missingMonths: '{count} months are not imported yet: spending is incomplete.',
    healthTitle: 'How you finished',
    cushion: 'Cushion months',
    savingsRate: 'Savings rate',
    debtRate: 'Debt rate',
    months: '{value} months',
    good: 'Good',
    warning: 'Watch',
    bad: 'Bad',
    closingGrew: 'This year your net worth grew {amount}.',
    closingFell: 'This year your net worth went down {amount}.',
    closingSame: 'This year your net worth stayed the same.',
    closingLoans: 'You paid off {count} loans.',
    closingLoan: 'You paid off a loan.',
    closingSaved: 'You put {amount} into savings.',
    open: 'See your full year',
    footer: 'This summary arrives once a year, in early January. You can turn it off in Financial settings (monthly summary email).',
  },
};

const PRIMARY = EMAIL_COLORS.primary;

export class YearInReviewHelper {
  static build(input: YearInReviewInput): YearInReviewResult {
    const yearEnd = `${input.year}-12`;
    const todayMonth = input.today.substring(0, 7);
    const lastMonth = todayMonth < yearEnd ? todayMonth : yearEnd;
    const inYear = (date: string): boolean => date.startsWith(`${input.year}-`) && date.substring(0, 7) <= lastMonth;

    return {
      year: input.year,
      inProgress: todayMonth <= yearEnd,
      lastMonth,
      netWorth: YearInReviewHelper.netWorth(input, lastMonth),
      savings: YearInReviewHelper.savings(input, inYear),
      debts: YearInReviewHelper.debts(input, inYear, lastMonth),
      spending: YearInReviewHelper.spending(input, lastMonth),
      health: YearInReviewHelper.hasHealth(input.health) ? input.health : null,
    };
  }

  // Sin nada que contar no se manda el email
  static isEmpty(review: YearInReviewResult): boolean {
    return !review.netWorth && !review.savings && !review.debts && !review.spending && !review.health;
  }

  // Frases de cierre en lenguaje simple: el patrimonio, los préstamos terminados y lo ahorrado
  static closing(review: YearInReviewResult, language: SummaryLanguage): string[] {
    const t = TEXTS[language];
    const fmt = new Formatter(language);
    const phrases: string[] = [];
    if (review.netWorth) {
      const change = review.netWorth.change;
      phrases.push(change > 0
        ? format(t.closingGrew, { amount: fmt.money(change) })
        : change < 0 ? format(t.closingFell, { amount: fmt.money(-change) }) : t.closingSame);
    }
    const finished = review.debts?.finishedLoans.length ?? 0;
    if (finished === 1) phrases.push(t.closingLoan);
    if (finished > 1) phrases.push(format(t.closingLoans, { count: String(finished) }));
    if (review.savings && review.savings.contributed > 0) {
      phrases.push(format(t.closingSaved, { amount: fmt.money(review.savings.contributed) }));
    }
    return phrases;
  }

  static render(input: YearInReviewEmailInput): YearInReviewEmail {
    const t = TEXTS[input.language];
    const fmt = new Formatter(input.language);
    const review = input.review;
    const year = String(review.year);
    const sections: string[] = [];
    const signed = (amount: number): string => {
      const color = amount < 0 ? STATUS_COLORS.bad : STATUS_COLORS.good;
      return `<span style="color: ${color};">${amount < 0 ? '−' : '+'}${fmt.money(Math.abs(amount))}</span>`;
    };
    const percentage = (value: number | null): string => (value === null ? '' : ` (${value > 0 ? '+' : ''}${fmt.number(value)} %)`);

    if (review.netWorth) {
      const n = review.netWorth;
      sections.push(section(t.netWorthTitle, [
        row(format(t.netWorthFrom, { month: fmt.month(n.startMonth) }), fmt.money(n.start)),
        row(format(t.netWorthTo, { month: fmt.month(n.endMonth) }), fmt.money(n.end)),
        totalRow(t.change, `${signed(n.change)}${percentage(n.changePercentage)}`),
        ...(n.bestMonth ? [text(muted(format(t.bestMonth, { month: fmt.month(n.bestMonth.month), amount: signed(n.bestMonth.change) })))] : []),
        ...(n.worstMonth ? [text(muted(format(t.worstMonth, { month: fmt.month(n.worstMonth.month), amount: signed(n.worstMonth.change) })))] : []),
        ...(n.partial ? [text(muted(format(t.partial, { month: fmt.month(n.startMonth) })))] : []),
      ]));
    }
    if (review.savings) {
      const s = review.savings;
      sections.push(section(t.savingsTitle, [
        ...(s.contributed > 0 ? [totalRow(t.contributed, fmt.money(s.contributed))] : []),
        ...(s.withdrawn > 0 ? [row(t.withdrawn, fmt.money(s.withdrawn))] : []),
        ...(s.payouts.length > 0 ? [row(format(t.payouts, { count: String(s.payouts.length) }), fmt.money(s.payoutTotal))] : []),
        ...(s.gain > 0 ? [row(t.gain, `<span style="color: ${STATUS_COLORS.good};">${fmt.money(s.gain)}</span>`)] : []),
      ]));
    }
    if (review.debts) {
      const d = review.debts;
      sections.push(section(t.debtsTitle, [
        ...(d.paid > 0 ? [totalRow(t.paid, fmt.money(d.paid))] : []),
        row(t.debtStart, fmt.money(d.start)),
        row(t.debtEnd, fmt.money(d.end)),
        ...(d.finishedLoans.length > 0
          ? [text(format(t.finished, { names: d.finishedLoans.map(l => `<strong>${escape(l.name)}</strong>`).join(', ') }))]
          : []),
      ]));
    }
    if (review.spending) {
      const s = review.spending;
      const previous = s.previousYear;
      sections.push(section(t.spendingTitle, [
        totalRow(t.spendingTotal, fmt.money(s.total)),
        ...(s.topMonth ? [text(muted(format(t.topMonth, { month: fmt.month(s.topMonth.month), amount: fmt.money(s.topMonth.amount) })))] : []),
        // En gastos, subir es lo malo: el signo va al revés del color
        ...(previous ? [text(muted(format(t.vsPrevious, {
          months: String(previous.months),
          year: String(review.year - 1),
          change: `<span style="color: ${previous.change > 0 ? STATUS_COLORS.bad : STATUS_COLORS.good};">${previous.change > 0 ? '+' : '−'}${fmt.money(Math.abs(previous.change))}${percentage(previous.changePercentage)}</span>`,
        })))] : []),
        ...(s.missingMonths.length > 0 ? [text(muted(format(t.missingMonths, { count: String(s.missingMonths.length) })))] : []),
      ]));
    }
    if (review.health) {
      const h = review.health;
      sections.push(section(t.healthTitle, [
        healthRow(t.cushion, h.cushionMonths, value => format(t.months, { value: fmt.number(value) }), t),
        healthRow(t.savingsRate, h.savingsRate, value => `${fmt.number(value)} %`, t),
        healthRow(t.debtRate, h.debtRate, value => `${fmt.number(value)} %`, t),
      ]));
    }

    const closing = YearInReviewHelper.closing(review, input.language);
    const subject = format(t.subject, { year });
    const body = `
        <h2 style="color: ${PRIMARY}; margin: 0 0 4px; font-size: 22px;">${year}</h2>
        <p style="margin-top: 0;">${format(t.greeting, { name: escape(input.userName), year })}</p>
        ${closing.length > 0 ? `<p style="font-size: 16px; font-weight: bold; margin: 16px 0;">${closing.join(' ')}</p>` : ''}
        ${sections.join('\n')}
        ${EmailTemplateHelper.button(input.reviewUrl, t.open)}`;
    const html = EmailTemplateHelper.layout(input.language, subject, body, t.footer);

    return { subject, html };
  }

  private static netWorth(input: YearInReviewInput, lastMonth: string): YearNetWorthResult | null {
    if (!input.firstBalanceMonth || input.firstBalanceMonth > lastMonth) return null;
    const previousDecember = `${input.year - 1}-12`;
    const startMonth = input.firstBalanceMonth > previousDecember ? input.firstBalanceMonth : previousDecember;
    const points = input.netWorthPoints.filter(p => p.month >= startMonth && p.month <= lastMonth);
    if (points.length === 0) return null;
    const start = points[0];
    const end = points[points.length - 1];
    const change = end.total - start.total;

    const changes = points.slice(1).map((point, index) => ({ month: point.month, change: point.total - points[index].total }));
    const best = changes.reduce<YearMonthChange | null>((top, c) => (c.change > 0 && (!top || c.change > top.change) ? c : top), null);
    const worst = changes.reduce<YearMonthChange | null>((low, c) => (c.change < 0 && (!low || c.change < low.change) ? c : low), null);

    return {
      startMonth: start.month,
      start: start.total,
      endMonth: end.month,
      end: end.total,
      change,
      changePercentage: start.total > 0 ? YearInReviewHelper.round((change / start.total) * 100) : null,
      bestMonth: best,
      worstMonth: worst,
      partial: startMonth !== previousDecember,
    };
  }

  private static savings(input: YearInReviewInput, inYear: (date: string) => boolean): YearSavingsResult | null {
    const movements = input.savingsMovements.filter(m => inYear(m.date));
    const sum = (type: number): number => movements.filter(m => m.movementType === type).reduce((total, m) => total + Number(m.amount), 0);
    const payouts = input.payouts.filter(p => inYear(p.date)).sort((a, b) => a.date.localeCompare(b.date));
    const contributed = sum(MOVEMENT_DEPOSIT);
    const withdrawn = sum(MOVEMENT_WITHDRAWAL);
    if (contributed === 0 && withdrawn === 0 && payouts.length === 0) return null;
    return {
      contributed,
      withdrawn,
      payouts,
      payoutTotal: payouts.reduce((total, p) => total + p.amount, 0),
      gain: payouts.reduce((total, p) => total + (p.gain !== null && p.gain > 0 ? p.gain : 0), 0),
    };
  }

  private static debts(input: YearInReviewInput, inYear: (date: string) => boolean, lastMonth: string): YearDebtsResult | null {
    const payments = input.loanPayments.filter(p => inYear(p.date));
    const finishedLoans = input.finishedLoans.filter(l => inYear(l.date)).sort((a, b) => a.date.localeCompare(b.date));
    const previousDecember = `${input.year - 1}-12`;
    const start = Number(input.netWorthPoints.find(p => p.month === previousDecember)?.liabilities ?? 0);
    const end = Number(input.netWorthPoints.find(p => p.month === lastMonth)?.liabilities ?? 0);
    if (payments.length === 0 && finishedLoans.length === 0 && start === 0 && end === 0) return null;
    return {
      paid: payments.reduce((total, p) => total + Number(p.amount), 0),
      paymentCount: payments.length,
      start,
      end,
      reduction: start - end,
      finishedLoans,
    };
  }

  private static spending(input: YearInReviewInput, lastMonth: string): YearSpendingResult | null {
    if (!input.spending) return null;
    const months = input.spending.months.filter(m => m.month.startsWith(`${input.year}-`) && m.month <= lastMonth);
    const withData = months.filter(m => m.movementCount > 0);
    if (withData.length === 0) return null;

    const total = withData.reduce((sum, m) => sum + m.consumption, 0);
    const topMonth = withData.reduce<YearSpendingMonth | null>((top, m) => (!top || m.consumption > top.consumption ? m : top), null);
    const categories = [...input.spending.categories]
      .filter(c => c.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, TOP_CATEGORIES)
      .map(c => ({ ...c, percentage: total > 0 ? YearInReviewHelper.round((c.amount / total) * 100) : 0 }));

    // Solo los meses con datos en los dos años, para comparar lo mismo con lo mismo
    const previousByMonth = new Map(input.spending.previousYearMonths.map(m => [m.month.substring(5), m]));
    const comparable = withData.filter(m => (previousByMonth.get(m.month.substring(5))?.movementCount ?? 0) > 0);
    let previousYear: YearSpendingResult['previousYear'] = null;
    if (comparable.length > 0) {
      const current = comparable.reduce((sum, m) => sum + m.consumption, 0);
      const previous = comparable.reduce((sum, m) => sum + previousByMonth.get(m.month.substring(5))!.consumption, 0);
      previousYear = {
        total: previous,
        change: current - previous,
        changePercentage: previous > 0 ? YearInReviewHelper.round(((current - previous) / previous) * 100) : null,
        months: comparable.length,
      };
    }

    return {
      total,
      monthsWithData: withData.map(m => m.month),
      missingMonths: months.filter(m => m.movementCount === 0).map(m => m.month),
      topCategories: categories,
      topMonth: topMonth ? { month: topMonth.month, amount: topMonth.consumption } : null,
      previousYear,
    };
  }

  private static hasHealth(health: SummaryHealth | null): health is SummaryHealth {
    return !!health && [health.cushionMonths, health.savingsRate, health.debtRate].some(i => i.value !== null);
  }

  private static round = (value: number): number => Math.round(value * 10) / 10;
}

const text = (content: string): string => `<tr><td colspan="2" style="padding: 4px 0;">${content}</td></tr>`;
