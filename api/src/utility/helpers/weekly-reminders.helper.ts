import { MaturityEventType } from '../enums';
import { EMAIL_COLORS, EmailTemplateHelper } from './email-template.helper';
import {
  Formatter,
  SummaryLanguage,
  SummaryLoan,
  STATUS_COLORS,
  capitalize,
  escape,
  format,
  loanRow,
  muted,
  row,
  section,
} from './monthly-summary.helper';

// Avisos semanales por email (#311): arma la lista de la semana y el HTML sin base de datos ni envío,
// para poder probarlo. Una vez por semana (no todos los días, para no cansar ni terminar en spam):
// lo que vence en los próximos 7 días y lo que quedó atrasado. Lo ya avisado no se repite; lo atrasado
// se recuerda cada semana mientras siga atrasado.

// Préstamo con cuota en la semana o atrasadas. key identifica la cuota de la semana (préstamo y fecha)
export interface ReminderLoan extends SummaryLoan {
  key: string;
}

export interface ReminderMaturity {
  key: string;
  // 'YYYY-MM-DD'
  date: string;
  type: MaturityEventType;
  name: string;
  amount: number;
}

export interface ReminderBudget {
  key: string;
  name: string;
  spent: number;
  budget: number;
}

export interface ReminderForecast {
  key: string;
  // Primer mes proyectado en rojo ('YYYY-MM') y cuánto faltaría
  month: string;
  closing: number;
}

export interface ReminderStaleBalances {
  key: string;
  // Última vez que se cargaron los saldos ('YYYY-MM-DD'); null = nunca
  lastUpdate: string | null;
}

export interface WeeklyRemindersInput {
  // Semana del aviso ('YYYY-MM-DD', inclusive)
  from: string;
  to: string;
  language: SummaryLanguage;
  userName: string;
  appUrl: string;
  installments: ReminderLoan[];
  collections: ReminderLoan[];
  maturities: ReminderMaturity[];
  // Ahorros vencidos sin cobrar: se recuerdan cada semana
  overdueMaturities: ReminderMaturity[];
  overBudget: ReminderBudget[];
  forecast: ReminderForecast | null;
  staleBalances: ReminderStaleBalances | null;
}

export interface WeeklyRemindersSelection {
  input: WeeklyRemindersInput;
  // Avisos nuevos de esta semana, para no repetirlos
  keysToRecord: string[];
}

export interface WeeklyRemindersEmail {
  subject: string;
  html: string;
}

const TEXTS: Record<SummaryLanguage, Record<string, string>> = {
  es: {
    subject: 'Tu semana: lo que vence hasta el {to}',
    greeting: 'Hola {name}, esto es lo que vence esta semana ({from} al {to}) y lo que quedó pendiente.',
    installmentsTitle: 'Cuotas a pagar',
    collectionsTitle: 'Cobros de préstamos',
    maturitiesTitle: 'Ahorros que vencen o se cobran',
    overdueMaturitiesTitle: 'Ahorros vencidos sin cobrar',
    budgetTitle: 'Presupuesto',
    budgetOver: 'Gastaste {spent} de {budget}: te pasaste por {over}.',
    forecastTitle: 'Proyección',
    forecastRed: 'Si seguís así, en {month} te faltarían {amount}. Revisá la proyección.',
    balancesTitle: 'Saldos de cuentas',
    balancesStale: 'Los saldos se cargaron por última vez el {date}. Actualizalos para que la proyección y el patrimonio sean reales.',
    balancesNever: 'Todavía no cargaste los saldos de tus cuentas.',
    overdue: '{count} atrasadas ({amount})',
    open: 'Abrir Mis Eventos',
    footer: 'Recibís este email los lunes, solo si hay algo para avisar. Podés desactivarlo en Parámetros financieros.',
    savingsMaturity: 'Vence ahorro',
    rotatingPayout: 'Cobro de rueda (estimado)',
    lentCollection: 'Cobro de préstamo',
    loanEnd: 'Termina préstamo',
  },
  en: {
    subject: 'Your week: what is due until {to}',
    greeting: 'Hi {name}, this is what is due this week ({from} to {to}) and what is still pending.',
    installmentsTitle: 'Installments to pay',
    collectionsTitle: 'Loan collections',
    maturitiesTitle: 'Savings maturing or paying out',
    overdueMaturitiesTitle: 'Savings matured, not collected',
    budgetTitle: 'Budget',
    budgetOver: 'You spent {spent} of {budget}: {over} over the limit.',
    forecastTitle: 'Forecast',
    forecastRed: 'If things keep going like this, in {month} you would be short {amount}. Check the forecast.',
    balancesTitle: 'Account balances',
    balancesStale: 'Balances were last updated on {date}. Update them so the forecast and net worth are real.',
    balancesNever: 'You have not entered your account balances yet.',
    overdue: '{count} overdue ({amount})',
    open: 'Open My Events',
    footer: 'You get this email on Mondays, only when there is something to tell you. You can turn it off in Financial settings.',
    savingsMaturity: 'Savings matures',
    rotatingPayout: 'Rotating savings payout (estimated)',
    lentCollection: 'Loan collection',
    loanEnd: 'Loan ends',
  },
};

const MATURITY_TYPE_KEYS: Record<MaturityEventType, string> = {
  [MaturityEventType.SavingsMaturity]: 'savingsMaturity',
  [MaturityEventType.RotatingPayout]: 'rotatingPayout',
  [MaturityEventType.LentCollection]: 'lentCollection',
  [MaturityEventType.LoanEnd]: 'loanEnd',
};

const PRIMARY = EMAIL_COLORS.primary;

export class WeeklyRemindersHelper {
  // Quita lo que ya se avisó. De un préstamo se quita solo la cuota de la semana: lo atrasado queda.
  static select(input: WeeklyRemindersInput, sentKeys: Set<string>): WeeklyRemindersSelection {
    const isNew = (key: string): boolean => !sentKeys.has(key);
    const loans = (list: ReminderLoan[]): ReminderLoan[] => list
      .map(loan => (loan.dueDate && !isNew(loan.key) ? { ...loan, dueDate: null } : loan))
      .filter(loan => loan.dueDate !== null || loan.overdueCount > 0);

    const selected: WeeklyRemindersInput = {
      ...input,
      installments: loans(input.installments),
      collections: loans(input.collections),
      maturities: input.maturities.filter(m => isNew(m.key)),
      overBudget: input.overBudget.filter(b => isNew(b.key)),
      forecast: input.forecast && isNew(input.forecast.key) ? input.forecast : null,
      staleBalances: input.staleBalances && isNew(input.staleBalances.key) ? input.staleBalances : null,
    };

    const keysToRecord = [
      ...[...selected.installments, ...selected.collections].filter(loan => loan.dueDate !== null).map(loan => loan.key),
      ...selected.maturities.map(m => m.key),
      ...selected.overBudget.map(b => b.key),
      ...(selected.forecast ? [selected.forecast.key] : []),
      ...(selected.staleBalances ? [selected.staleBalances.key] : []),
    ];
    return { input: selected, keysToRecord: [...new Set(keysToRecord)] };
  }

  // Sin nada para avisar no se manda el email
  static isEmpty(input: WeeklyRemindersInput): boolean {
    return input.installments.length === 0
      && input.collections.length === 0
      && input.maturities.length === 0
      && input.overdueMaturities.length === 0
      && input.overBudget.length === 0
      && input.forecast === null
      && input.staleBalances === null;
  }

  static render(input: WeeklyRemindersInput): WeeklyRemindersEmail {
    const t = TEXTS[input.language];
    const fmt = new Formatter(input.language);
    const from = fmt.day(input.from);
    const to = fmt.day(input.to);
    const sections: string[] = [];
    const maturityRow = (m: ReminderMaturity): string => row(
      `${escape(m.name)}<br>${muted(`${fmt.day(m.date)} · ${t[MATURITY_TYPE_KEYS[m.type]]}`)}`,
      fmt.money(m.amount),
    );

    if (input.installments.length > 0) {
      sections.push(section(t.installmentsTitle, input.installments.map(loan => loanRow(loan, t, fmt))));
    }
    if (input.collections.length > 0) {
      sections.push(section(t.collectionsTitle, input.collections.map(loan => loanRow(loan, t, fmt))));
    }
    if (input.maturities.length > 0) {
      sections.push(section(t.maturitiesTitle, input.maturities.map(maturityRow)));
    }
    if (input.overdueMaturities.length > 0) {
      sections.push(section(t.overdueMaturitiesTitle, input.overdueMaturities.map(maturityRow)));
    }
    if (input.overBudget.length > 0) {
      sections.push(section(t.budgetTitle, input.overBudget.map(b => row(
        `${escape(b.name)}<br>${muted(format(t.budgetOver, {
          spent: fmt.money(b.spent),
          budget: fmt.money(b.budget),
          over: fmt.money(b.spent - b.budget),
        }))}`,
        `<span style="color: ${STATUS_COLORS.bad};">${fmt.money(b.spent)}</span>`,
      ))));
    }
    if (input.forecast) {
      sections.push(section(t.forecastTitle, [text(format(t.forecastRed, {
        month: fmt.month(input.forecast.month),
        amount: `<strong style="color: ${STATUS_COLORS.bad};">${fmt.money(Math.abs(input.forecast.closing))}</strong>`,
      }))]));
    }
    if (input.staleBalances) {
      const message = input.staleBalances.lastUpdate
        ? format(t.balancesStale, { date: fmt.day(input.staleBalances.lastUpdate) })
        : t.balancesNever;
      sections.push(section(t.balancesTitle, [text(message)]));
    }

    const subject = format(t.subject, { to });
    const body = `
        <h2 style="color: ${PRIMARY}; margin: 0 0 4px; font-size: 22px;">${escape(capitalize(`${from} – ${to}`))}</h2>
        <p style="margin-top: 0;">${format(t.greeting, { name: escape(input.userName), from, to })}</p>
        ${sections.join('\n')}
        ${EmailTemplateHelper.button(input.appUrl, t.open)}`;
    const html = EmailTemplateHelper.layout(input.language, subject, body, t.footer);

    return { subject, html };
  }
}

const text = (content: string): string => `<tr><td colspan="2" style="padding: 4px 0;">${content}</td></tr>`;
