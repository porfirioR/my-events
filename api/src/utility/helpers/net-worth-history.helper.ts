import { NetWorthLiquidity } from '../enums';
import { AssetValueHelper, AssetValueInput } from './asset-value.helper';
import { NetWorthCalculatorHelper } from './net-worth-calculator.helper';
import { FrozenFundsHelper } from './frozen-funds.helper';

// Estados que nunca suman al historial: ahorro cancelado (4), préstamo cancelado (4)
const SAVINGS_STATUS_CANCELLED = 4;
const SAVINGS_STATUS_WITHDRAWN = 5;
const LOAN_STATUS_CANCELLED = 4;
// Al calculador se le pasa un estado "con plata" porque el monto ya es el de esa fecha
const STATUS_WITH_MONEY = 1;
const MOVEMENT_WITHDRAWAL = 2;

export interface NetWorthHistoryAccountInput {
  id: number;
  name: string;
  institutionId: number;
  currencyId: number;
  // Retenida desde esa fecha (#316): los meses anteriores la suman, desde ese mes no
  frozenSince?: string | null;
}

export interface NetWorthHistorySnapshotInput {
  accountId: number;
  snapshotDate: string; // 'YYYY-MM-01'
  balance: number;
}

export interface NetWorthHistorySavingsInput {
  id: number;
  name: string;
  institutionId: number | null;
  currencyId: number;
  progressionTypeId: number;
  statusId: number;
  payoutDate: string | null; // 'YYYY-MM-DD'; un ahorro cobrado deja de sumar desde ese día
  frozenSince?: string | null; // retenido desde esa fecha (#316)
}

export interface NetWorthHistoryDepositInput {
  savingsGoalId: number;
  date: string; // 'YYYY-MM-DD'
  amount: number;
  movementType: number; // 1 depósito, 2 retiro
}

export interface NetWorthHistoryLoanInput {
  id: number;
  name: string;
  institutionId: number;
  currencyId: number;
  direction: number;
  statusId: number;
  principalAmount: number;
  startDate: string; // 'YYYY-MM-DD'
}

export interface NetWorthHistoryPaidInstallmentInput {
  loanId: number;
  paidDate: string; // 'YYYY-MM-DD'
  principalAmount: number;
}

// Bien no financiero (#308): cada mes vale lo que corresponde a esa fecha
export interface NetWorthHistoryAssetInput extends AssetValueInput {
  id: number;
  name: string;
  currencyId: number;
}

export interface NetWorthHistoryInput {
  months: string[]; // 'YYYY-MM', ascendente
  today: string;    // 'YYYY-MM-DD': el mes actual se corta hoy, no a fin de mes
  accounts: NetWorthHistoryAccountInput[];
  snapshots: NetWorthHistorySnapshotInput[];
  savings: NetWorthHistorySavingsInput[];
  deposits: NetWorthHistoryDepositInput[];
  loans: NetWorthHistoryLoanInput[];
  paidInstallments: NetWorthHistoryPaidInstallmentInput[];
  assets?: NetWorthHistoryAssetInput[];
}

export interface NetWorthHistoryPointResult {
  month: string; // 'YYYY-MM'
  total: number;
  assets: number;
  liabilities: number;
  liquid: number; // liquidez inmediata, igual que el KPI "Líquido hoy"
}

export interface NetWorthHistoryCurrencyResult {
  currencyId: number;
  points: NetWorthHistoryPointResult[];
}

export class NetWorthHistoryHelper {
  /**
   * Patrimonio de cada mes, armado con los saldos que había a esa fecha y el mismo calculador del dashboard:
   * - cuentas: el último snapshot cargado hasta ese mes (si no hay ninguno todavía, no suman)
   * - ahorros: depósitos menos retiros hasta esa fecha; los cobrados dejan de sumar desde el cobro
   * - préstamos: capital menos el capital de las cuotas pagadas hasta esa fecha, desde el inicio del préstamo
   * - bienes (#308): su valor a esa fecha, desde la compra y hasta la venta
   * - plata retenida (#316): deja de sumar desde el mes en que quedó retenida
   */
  static build(input: NetWorthHistoryInput): NetWorthHistoryCurrencyResult[] {
    const perMonth = input.months.map(month => {
      const cutoff = NetWorthHistoryHelper.cutoff(month, input.today);
      const currencies = NetWorthCalculatorHelper.calculate({
        accounts: NetWorthHistoryHelper.accountsAt(input, `${month}-01`, cutoff),
        savings: NetWorthHistoryHelper.savingsAt(input, cutoff),
        loans: NetWorthHistoryHelper.loansAt(input, cutoff),
        assets: NetWorthHistoryHelper.assetsAt(input, cutoff),
      });
      return { month, currencies };
    });

    const currencyIds = [...new Set(perMonth.flatMap(m => m.currencies.map(c => c.currencyId)))].sort((a, b) => a - b);
    return currencyIds.map(currencyId => ({
      currencyId,
      points: perMonth.map(({ month, currencies }) => {
        const current = currencies.find(c => c.currencyId === currencyId);
        return {
          month,
          total: current?.total ?? 0,
          assets: current?.assets ?? 0,
          liabilities: current?.liabilities ?? 0,
          liquid: current?.byLiquidity.find(l => l.liquidity === NetWorthLiquidity.Immediate)?.amount ?? 0,
        };
      }),
    }));
  }

  // Los últimos `count` meses terminando en el de today ('YYYY-MM', ascendente)
  static lastMonths(today: string, count: number): string[] {
    const [year, month] = today.split('-').map(Number);
    return Array.from({ length: count }, (_, i) => {
      const date = new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1));
      return date.toISOString().slice(0, 7);
    });
  }

  // Último día del mes, o today si es el mes actual ('YYYY-MM-DD')
  private static cutoff(month: string, today: string): string {
    if (today.startsWith(month)) return today;
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  }

  private static accountsAt(input: NetWorthHistoryInput, monthStart: string, cutoff: string) {
    return input.accounts.flatMap(account => {
      const latest = input.snapshots
        .filter(s => s.accountId === account.id && s.snapshotDate <= monthStart)
        .sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate))
        .at(-1);
      if (!latest) return [];
      const frozenSince = FrozenFundsHelper.isFrozenAt(account.frozenSince, cutoff) ? account.frozenSince : null;
      return [{ ...account, balance: Number(latest.balance), frozenSince }];
    });
  }

  private static savingsAt(input: NetWorthHistoryInput, cutoff: string) {
    return input.savings
      .filter(goal => goal.statusId !== SAVINGS_STATUS_CANCELLED)
      // Cobrado: suma hasta el día anterior al cobro (sin fecha de cobro no se sabe cuándo salió → no suma)
      .filter(goal => goal.statusId !== SAVINGS_STATUS_WITHDRAWN || (goal.payoutDate !== null && goal.payoutDate > cutoff))
      .map(goal => ({
        id: goal.id,
        name: goal.name,
        institutionId: goal.institutionId,
        currencyId: goal.currencyId,
        progressionTypeId: goal.progressionTypeId,
        statusId: STATUS_WITH_MONEY,
        currentAmount: input.deposits
          .filter(d => d.savingsGoalId === goal.id && d.date <= cutoff)
          .reduce((sum, d) => sum + (d.movementType === MOVEMENT_WITHDRAWAL ? -1 : 1) * Number(d.amount), 0),
        expectedEndDate: null,
        payoutDate: null,
        frozenSince: FrozenFundsHelper.isFrozenAt(goal.frozenSince, cutoff) ? goal.frozenSince : null,
      }));
  }

  private static assetsAt(input: NetWorthHistoryInput, cutoff: string) {
    return (input.assets ?? []).flatMap(asset => {
      const value = AssetValueHelper.valueAt(asset, cutoff);
      return value === null ? [] : [{ id: asset.id, name: asset.name, currencyId: asset.currencyId, value }];
    });
  }

  private static loansAt(input: NetWorthHistoryInput, cutoff: string) {
    return input.loans
      .filter(loan => loan.statusId !== LOAN_STATUS_CANCELLED && loan.startDate <= cutoff)
      .map(loan => {
        const paidPrincipal = input.paidInstallments
          .filter(i => i.loanId === loan.id && i.paidDate <= cutoff)
          .reduce((sum, i) => sum + Number(i.principalAmount), 0);
        return {
          id: loan.id,
          name: loan.name,
          institutionId: loan.institutionId,
          currencyId: loan.currencyId,
          direction: loan.direction,
          statusId: STATUS_WITH_MONEY,
          currentBalance: Math.max(Number(loan.principalAmount) - paidPrincipal, 0),
          expectedEndDate: null,
        };
      });
  }
}
