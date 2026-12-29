import { LoanDirection, NetWorthItemType, NetWorthLiquidity, ProgressionType } from '../enums';

// Estados de savingsstatus / loanstatus que todavía tienen plata en juego
const SAVINGS_STATUSES_WITH_MONEY = [1, 2, 3]; // Active, Completed, Paused (Cancelled y Withdrawn no cuentan)
const LOAN_STATUSES_WITH_BALANCE = [1, 3];     // Active, Paused

// Liquidez de cada tipo de ahorro:
// - metas por cuotas o libres: se retiran en cualquier momento
// - fondo mutuo: el rescate se acredita al día siguiente
// - ahorro programado, plazo fijo, CDA y rueda: bloqueados hasta el vencimiento / el final de las cuotas
// Un tipo nuevo que no esté acá cuenta como bloqueado (lo más conservador)
const SAVINGS_LIQUIDITY: Partial<Record<ProgressionType, NetWorthLiquidity>> = {
  [ProgressionType.Fixed]: NetWorthLiquidity.Immediate,
  [ProgressionType.Ascending]: NetWorthLiquidity.Immediate,
  [ProgressionType.Descending]: NetWorthLiquidity.Immediate,
  [ProgressionType.Random]: NetWorthLiquidity.Immediate,
  [ProgressionType.FreeForm]: NetWorthLiquidity.Immediate,
  [ProgressionType.MutualFund]: NetWorthLiquidity.Days,
  [ProgressionType.Scheduled]: NetWorthLiquidity.Locked,
  [ProgressionType.FixedDeposit]: NetWorthLiquidity.Locked,
  [ProgressionType.CDA]: NetWorthLiquidity.Locked,
  [ProgressionType.Rotating]: NetWorthLiquidity.Locked,
};

export interface NetWorthAccountInput {
  id: number;
  name: string;
  institutionId: number;
  currencyId: number;
  balance: number; // último snapshot; puede ser negativo (sobregiro)
  // Retenida en una entidad intervenida a la fecha del cálculo (#316): no suma, se informa aparte
  frozenSince?: string | null;
}

export interface NetWorthSavingsInput {
  id: number;
  name: string;
  institutionId: number | null;
  currencyId: number;
  progressionTypeId: number;
  statusId: number;
  currentAmount: number;
  expectedEndDate: string | null; // 'YYYY-MM-DD'
  payoutDate: string | null;      // cobro estimado de la rueda
  // Retenido en una entidad intervenida a la fecha del cálculo (#316): no suma, se informa aparte
  frozenSince?: string | null;
}

export interface NetWorthLoanInput {
  id: number;
  name: string;
  institutionId: number;
  currencyId: number;
  direction: number;
  statusId: number;
  currentBalance: number;
  expectedEndDate: string | null;
}

// Bien no financiero con su valor ya calculado a la fecha (#308): suma como "no líquido", sin entidad
export interface NetWorthAssetInput {
  id: number;
  name: string;
  currencyId: number;
  value: number;
}

export interface NetWorthInput {
  accounts: NetWorthAccountInput[];
  savings: NetWorthSavingsInput[];
  loans: NetWorthLoanInput[];
  assets?: NetWorthAssetInput[];
}

export interface NetWorthLiquidityResult {
  liquidity: NetWorthLiquidity;
  amount: number;
}

// Lo que compone el saldo de una entidad (cuenta, meta de ahorro o préstamo)
export interface NetWorthItemResult {
  type: NetWorthItemType;
  sourceId: number;
  name: string;
  liquidity: NetWorthLiquidity | null; // null = deuda
  amount: number;
  // Cuándo se libera lo bloqueado o se termina de cobrar lo prestado, si se sabe ('YYYY-MM-DD')
  availableDate: string | null;
}

export interface NetWorthInstitutionResult {
  institutionId: number | null;
  assets: number;
  liabilities: number;
  total: number;
  byLiquidity: NetWorthLiquidityResult[];
  items: NetWorthItemResult[];
}

export interface NetWorthTypeResult {
  type: NetWorthItemType;
  amount: number;
}

// Plata retenida en una entidad intervenida (#316): no se puede usar ni disponer, así que no suma al patrimonio
export interface NetWorthFrozenItemResult {
  type: NetWorthItemType;
  sourceId: number;
  name: string;
  institutionId: number | null;
  amount: number;
  frozenSince: string;
}

export interface NetWorthCurrencyResult {
  currencyId: number;
  total: number;
  assets: number;
  liabilities: number;
  byInstitution: NetWorthInstitutionResult[];
  byLiquidity: NetWorthLiquidityResult[];
  byType: NetWorthTypeResult[];
  // Retenido (fuera de total y assets)
  frozen: number;
  frozenItems: NetWorthFrozenItemResult[];
}

interface NetWorthItem extends NetWorthItemResult {
  currencyId: number;
  institutionId: number | null;
  frozenSince: string | null;
}

// Los bienes (#308) van al final: valen, pero no son plata que se pueda usar
const LIQUIDITY_ORDER = [
  NetWorthLiquidity.Immediate,
  NetWorthLiquidity.Days,
  NetWorthLiquidity.Locked,
  NetWorthLiquidity.Receivable,
  NetWorthLiquidity.Property,
];
const TYPE_ORDER = [
  NetWorthItemType.Account,
  NetWorthItemType.Savings,
  NetWorthItemType.LentLoan,
  NetWorthItemType.BorrowedLoan,
  NetWorthItemType.Asset,
];

export class NetWorthCalculatorHelper {
  // El patrimonio sale siempre de saldos (snapshot, monto actual, saldo pendiente), nunca sumando movimientos.
  // Cada moneda se calcula por separado: no se suman guaraníes con dólares.
  static calculate(input: NetWorthInput): NetWorthCurrencyResult[] {
    const items = [
      ...input.accounts.map(a => NetWorthCalculatorHelper.fromAccount(a)),
      ...input.savings
        .filter(s => SAVINGS_STATUSES_WITH_MONEY.includes(s.statusId) && s.currentAmount > 0)
        .map(s => NetWorthCalculatorHelper.fromSavings(s)),
      ...input.loans
        .filter(l => LOAN_STATUSES_WITH_BALANCE.includes(l.statusId) && l.currentBalance > 0)
        .map(l => NetWorthCalculatorHelper.fromLoan(l)),
      ...(input.assets ?? [])
        .filter(a => a.value > 0)
        .map(a => NetWorthCalculatorHelper.fromAsset(a)),
    ];

    const currencyIds = [...new Set(items.map(i => i.currencyId))].sort((a, b) => a - b);
    return currencyIds.map(currencyId => {
      const currencyItems = items.filter(i => i.currencyId === currencyId);
      const frozenItems = currencyItems.filter(i => i.frozenSince !== null);
      return {
        ...NetWorthCalculatorHelper.summarize(currencyId, currencyItems.filter(i => i.frozenSince === null)),
        frozen: NetWorthCalculatorHelper.sum(frozenItems),
        frozenItems: [...frozenItems]
          .sort((a, b) => b.amount - a.amount)
          .map(i => ({ type: i.type, sourceId: i.sourceId, name: i.name, institutionId: i.institutionId, amount: i.amount, frozenSince: i.frozenSince! })),
      };
    });
  }

  static getSavingsLiquidity(progressionTypeId: number): NetWorthLiquidity {
    return SAVINGS_LIQUIDITY[progressionTypeId as ProgressionType] ?? NetWorthLiquidity.Locked;
  }

  private static fromAccount(account: NetWorthAccountInput): NetWorthItem {
    return {
      currencyId: account.currencyId,
      institutionId: account.institutionId,
      type: NetWorthItemType.Account,
      sourceId: account.id,
      name: account.name,
      liquidity: NetWorthLiquidity.Immediate,
      amount: Number(account.balance),
      availableDate: null,
      frozenSince: account.frozenSince ?? null,
    };
  }

  private static fromSavings(goal: NetWorthSavingsInput): NetWorthItem {
    const liquidity = NetWorthCalculatorHelper.getSavingsLiquidity(goal.progressionTypeId);
    // Solo lo bloqueado tiene fecha de liberación. La rueda se libera cuando la cooperativa paga:
    // sin fecha de cobro cargada no se sabe (el fin de las cuotas no lo dice) → sin fecha estimada
    const releaseDate = goal.progressionTypeId === ProgressionType.Rotating
      ? goal.payoutDate
      : goal.expectedEndDate;
    return {
      currencyId: goal.currencyId,
      institutionId: goal.institutionId,
      type: NetWorthItemType.Savings,
      sourceId: goal.id,
      name: goal.name,
      liquidity,
      amount: Number(goal.currentAmount),
      availableDate: liquidity === NetWorthLiquidity.Locked ? releaseDate : null,
      frozenSince: goal.frozenSince ?? null,
    };
  }

  private static fromLoan(loan: NetWorthLoanInput): NetWorthItem {
    const isLent = loan.direction === LoanDirection.Lent;
    return {
      currencyId: loan.currencyId,
      institutionId: loan.institutionId,
      type: isLent ? NetWorthItemType.LentLoan : NetWorthItemType.BorrowedLoan,
      sourceId: loan.id,
      name: loan.name,
      liquidity: isLent ? NetWorthLiquidity.Receivable : null,
      amount: Number(loan.currentBalance),
      availableDate: isLent ? loan.expectedEndDate : null,
      frozenSince: null,
    };
  }

  private static fromAsset(asset: NetWorthAssetInput): NetWorthItem {
    return {
      currencyId: asset.currencyId,
      institutionId: null,
      type: NetWorthItemType.Asset,
      sourceId: asset.id,
      name: asset.name,
      liquidity: NetWorthLiquidity.Property,
      amount: Number(asset.value),
      availableDate: null,
      frozenSince: null,
    };
  }

  private static summarize(currencyId: number, items: NetWorthItem[]): Omit<NetWorthCurrencyResult, 'frozen' | 'frozenItems'> {
    const assetItems = items.filter(i => i.liquidity !== null);
    const liabilityItems = items.filter(i => i.liquidity === null);
    const assets = NetWorthCalculatorHelper.sum(assetItems);
    const liabilities = NetWorthCalculatorHelper.sum(liabilityItems);

    const institutionIds = [...new Set(items.map(i => i.institutionId))];
    const byInstitution = institutionIds
      .map(institutionId => {
        const instItems = items.filter(i => i.institutionId === institutionId);
        const instAssets = NetWorthCalculatorHelper.sum(instItems.filter(i => i.liquidity !== null));
        const instLiabilities = NetWorthCalculatorHelper.sum(instItems.filter(i => i.liquidity === null));
        return {
          institutionId,
          assets: instAssets,
          liabilities: instLiabilities,
          total: instAssets - instLiabilities,
          byLiquidity: NetWorthCalculatorHelper.byLiquidity(instItems),
          items: NetWorthCalculatorHelper.sortItems(instItems).map(NetWorthCalculatorHelper.toItemResult),
        };
      })
      .sort((a, b) => b.assets - a.assets || a.liabilities - b.liabilities);

    // Siempre todas las liquideces y todos los tipos, en orden fijo (más simple de graficar)
    const byLiquidity = NetWorthCalculatorHelper.byLiquidity(assetItems);

    const byType = TYPE_ORDER
      .map(type => ({ type, amount: NetWorthCalculatorHelper.sum(items.filter(i => i.type === type)) }));

    return { currencyId, total: assets - liabilities, assets, liabilities, byInstitution, byLiquidity, byType };
  }

  private static byLiquidity(items: NetWorthItem[]): NetWorthLiquidityResult[] {
    return LIQUIDITY_ORDER.map(liquidity => ({
      liquidity,
      amount: NetWorthCalculatorHelper.sum(items.filter(i => i.liquidity === liquidity)),
    }));
  }

  // Por liquidez (de lo más disponible a lo menos, las deudas al final) y de mayor a menor monto
  private static sortItems(items: NetWorthItem[]): NetWorthItem[] {
    const rank = (i: NetWorthItem) => i.liquidity === null ? LIQUIDITY_ORDER.length : LIQUIDITY_ORDER.indexOf(i.liquidity);
    return [...items].sort((a, b) => rank(a) - rank(b) || b.amount - a.amount);
  }

  private static toItemResult(item: NetWorthItem): NetWorthItemResult {
    const { type, sourceId, name, liquidity, amount, availableDate } = item;
    return { type, sourceId, name, liquidity, amount, availableDate };
  }

  private static sum(items: NetWorthItem[]): number {
    return items.reduce((total, item) => total + Number(item.amount), 0);
  }
}
