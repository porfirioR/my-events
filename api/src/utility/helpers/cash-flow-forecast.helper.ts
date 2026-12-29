import { CashFlowEventType } from '../enums';
import { HealthStatus } from './financial-health.helper';

// Proyección de lo disponible mes a mes (#307). Una sola moneda (guaraníes, como los indicadores).

export interface CashFlowEventInput {
  date: string; // 'YYYY-MM-DD'
  type: CashFlowEventType;
  name: string;
  amount: number; // siempre positivo: el tipo dice si entra o sale
}

export interface CashFlowForecastInput {
  months: string[]; // 'YYYY-MM' ascendente, desde el mes del saldo de partida
  // Fecha a la que corresponde el saldo de partida: los eventos anteriores ya están en el saldo
  startDate: string; // 'YYYY-MM-DD'
  openingBalance: number;
  // Promedios mensuales; null = no se sabe (cuenta como 0)
  monthlyIncome: number | null;
  monthlySpending: number | null;
  // Gasto esencial mensual para medir el colchón de cada mes; null = no se mide
  monthlyEssentialExpense: number | null;
  cushionGreenMonths: number;
  cushionYellowMonths: number;
  events: CashFlowEventInput[];
}

export interface CashFlowMonthResult {
  month: string;
  opening: number;
  income: number;
  spending: number;
  debtPayments: number;
  savingsContributions: number;
  inflows: number;
  closing: number;
  // Meses de gasto esencial que cubre el saldo de cierre (null sin gasto esencial)
  cushionMonths: number | null;
  // bad = no alcanza (queda negativo); warning = queda menos colchón que el umbral amarillo; good = bien
  status: HealthStatus;
  events: CashFlowEventInput[];
}

export interface CashFlowForecastResult {
  months: CashFlowMonthResult[];
  lowestMonth: string | null;
  lowestBalance: number | null;
  firstNegativeMonth: string | null;
}

// Lo que sale del disponible; el resto entra
const OUTFLOW_TYPES = [CashFlowEventType.LoanPayment, CashFlowEventType.SavingsContribution];

export class CashFlowForecastHelper {
  /**
   * Cada mes: saldo inicial + ingreso − gastos − cuotas de préstamos − cuotas de ahorros bloqueados + cobros.
   * El primer mes se cuenta desde startDate: ingreso y gasto se prorratean por los días que faltan y los eventos
   * anteriores a startDate no cuentan (ya pasaron y están en el saldo).
   */
  static build(input: CashFlowForecastInput): CashFlowForecastResult {
    let opening = Math.round(Number(input.openingBalance) || 0);
    const months = input.months.map(month => {
      const fraction = CashFlowForecastHelper.remainingFraction(month, input.startDate);
      const income = Math.round(Math.max(Number(input.monthlyIncome) || 0, 0) * fraction);
      const spending = Math.round(Math.max(Number(input.monthlySpending) || 0, 0) * fraction);
      const events = input.events
        .filter(e => e.date.startsWith(month) && e.date >= input.startDate && Number(e.amount) > 0)
        .map(e => ({ ...e, amount: Math.round(Number(e.amount)) }))
        .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

      const sum = (types: CashFlowEventType[]) => events.filter(e => types.includes(e.type)).reduce((total, e) => total + e.amount, 0);
      const debtPayments = sum([CashFlowEventType.LoanPayment]);
      const savingsContributions = sum([CashFlowEventType.SavingsContribution]);
      const inflows = events.filter(e => !OUTFLOW_TYPES.includes(e.type)).reduce((total, e) => total + e.amount, 0);
      const closing = opening + income - spending - debtPayments - savingsContributions + inflows;

      const essential = Number(input.monthlyEssentialExpense) || 0;
      const cushionMonths = essential > 0 ? Math.round((Math.max(closing, 0) / essential) * 10) / 10 : null;
      const result: CashFlowMonthResult = {
        month,
        opening,
        income,
        spending,
        debtPayments,
        savingsContributions,
        inflows,
        closing,
        cushionMonths,
        status: CashFlowForecastHelper.status(closing, essential, input.cushionYellowMonths),
        events,
      };
      opening = closing;
      return result;
    });

    const lowest = months.reduce<CashFlowMonthResult | null>((min, m) => (min === null || m.closing < min.closing ? m : min), null);
    return {
      months,
      lowestMonth: lowest?.month ?? null,
      lowestBalance: lowest?.closing ?? null,
      firstNegativeMonth: months.find(m => m.closing < 0)?.month ?? null,
    };
  }

  // Los `count` meses desde el de `date` ('YYYY-MM-DD'), en 'YYYY-MM'
  static monthsFrom(date: string, count: number): string[] {
    const [year, month] = date.split('-').map(Number);
    return Array.from({ length: count }, (_, i) => {
      const value = new Date(Date.UTC(year, month - 1 + i, 1));
      return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}`;
    });
  }

  // Último día de un mes 'YYYY-MM' ('YYYY-MM-DD')
  static monthEnd(month: string): string {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  }

  // Parte del mes que queda desde startDate (incluido); 1 para los meses siguientes
  private static remainingFraction(month: string, startDate: string): number {
    if (!startDate.startsWith(month)) return 1;
    const day = Number(startDate.slice(8, 10));
    const daysInMonth = Number(CashFlowForecastHelper.monthEnd(month).slice(8, 10));
    return (daysInMonth - day + 1) / daysInMonth;
  }

  // Rojo solo si no alcanza: con el gasto esencial cargado, amarillo si queda menos colchón que el umbral
  private static status(closing: number, essential: number, yellowMonths: number): HealthStatus {
    if (closing < 0) return 'bad';
    if (essential > 0 && closing / essential < yellowMonths) return 'warning';
    return 'good';
  }
}
