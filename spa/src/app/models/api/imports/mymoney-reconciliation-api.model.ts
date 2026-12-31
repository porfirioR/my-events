// Conciliación de transferencias con cuotas (#233)

export type MyMoneyReconciliationStatus = 'reconciled' | 'matched' | 'paidOnlyInMyMoney' | 'unmatched' | 'noInstallments' | 'ignored';
export type MyMoneyReconciliationTargetKind = 'savings' | 'loan';

export interface MyMoneyReconciliationInstallmentApiModel {
  id: number;
  targetKind: MyMoneyReconciliationTargetKind;
  targetId: number;
  targetName: string;
  number: number;
  amount: number;
  dueDate: string | null;
  // 1 Pending, 2 Paid, 3 Skipped
  statusId: number;
  paidDate: string | null;
}

export interface MyMoneyReconciliationRowApiModel {
  importedMovementId: number;
  date: string;
  amount: number;
  note: string;
  targetKind: MyMoneyReconciliationTargetKind;
  targetId: number;
  targetName: string;
  status: MyMoneyReconciliationStatus;
  noteNumber: number | null;
  amountDiffers: boolean;
  dateDiffers: boolean;
  installments: MyMoneyReconciliationInstallmentApiModel[];
}

export interface MyMoneyReconciliationApiModel {
  // 'YYYY-MM'
  month: string;
  from: string;
  to: string;
  rows: MyMoneyReconciliationRowApiModel[];
  paidOnlyInMyEvents: MyMoneyReconciliationInstallmentApiModel[];
  pendingInBoth: MyMoneyReconciliationInstallmentApiModel[];
  // Retiros de ahorros con su cobro (#286)
  payouts: MyMoneyPayoutRowApiModel[];
  payoutsWithoutWithdrawal: MyMoneyPayoutGoalApiModel[];
}

// ==================== COBROS DE AHORROS (#286) ====================

// reconciled: conciliado; matched: mismo monto a ≤ 3 días; differs: otro monto u otra fecha;
// notPaidOut: cobrado en MyMoney y no en my-events; partial: retiro parcial (informativo)
export type MyMoneyPayoutStatus = 'reconciled' | 'matched' | 'differs' | 'notPaidOut' | 'partial';

export interface MyMoneyPayoutGoalApiModel {
  id: number;
  name: string;
  statusId: number;
  currentAmount: number;
  payoutDate: string | null;
  payoutAmount: number | null;
}

export interface MyMoneyPayoutRowApiModel {
  importedMovementId: number;
  date: string;
  amount: number;
  note: string;
  status: MyMoneyPayoutStatus;
  goal: MyMoneyPayoutGoalApiModel;
}

export interface ApplyMyMoneyPayoutApiRequest {
  month: string;
  importedMovementId: number;
  savingsGoalId: number;
  registerPayout: boolean;
}

export interface MyMoneyPayoutApplyResultApiModel {
  registered: boolean;
  reconciliation: MyMoneyReconciliationApiModel;
}

export interface MyMoneyReconciliationApplyResultApiModel {
  reconciled: number;
  paid: number;
  failed: { importedMovementId: number; message: string }[];
  reconciliation: MyMoneyReconciliationApiModel;
}

export interface ApplyMyMoneyReconciliationApiRequest {
  month: string;
  items: { importedMovementId: number; installmentIds: number[]; markAsPaid: boolean }[];
}
