import { PayoutStatus, ReconciliationStatus, ReconciliationTargetKind } from '../../../utility/helpers/mymoney-reconciliation.helper';

// Conciliación de un mes (#233): cada transferencia de MyMoney a un ahorro o préstamo con su cuota,
// y las diferencias en el otro sentido.

export interface MyMoneyReconciliationInstallmentModel {
  id: number;
  targetKind: ReconciliationTargetKind;
  targetId: number;
  targetName: string;
  number: number;
  amount: number;
  dueDate: string | null;
  // 1 Pending, 2 Paid, 3 Skipped
  statusId: number;
  paidDate: string | null;
}

export interface MyMoneyReconciliationRowModel {
  importedMovementId: number;
  date: string;
  amount: number;
  note: string;
  targetKind: ReconciliationTargetKind;
  targetId: number;
  targetName: string;
  status: ReconciliationStatus;
  noteNumber: number | null;
  amountDiffers: boolean;
  dateDiffers: boolean;
  // Casi siempre una; un aporte mensual puede pagar varias cuotas
  installments: MyMoneyReconciliationInstallmentModel[];
}

export interface MyMoneyReconciliationModel {
  // 'YYYY-MM'
  month: string;
  from: string;
  to: string;
  rows: MyMoneyReconciliationRowModel[];
  paidOnlyInMyEvents: MyMoneyReconciliationInstallmentModel[];
  pendingInBoth: MyMoneyReconciliationInstallmentModel[];
  // Retiros de ahorros del mes con su cobro (#286)
  payouts: MyMoneyPayoutRowModel[];
  // Ahorros cobrados en my-events en el mes sin retiro en MyMoney
  payoutsWithoutWithdrawal: MyMoneyPayoutGoalModel[];
}

export interface MyMoneyReconciliationFailureModel {
  importedMovementId: number;
  message: string;
}

export interface MyMoneyReconciliationApplyResultModel {
  reconciled: number;
  // Cuotas que además se marcaron como pagadas en my-events
  paid: number;
  failed: MyMoneyReconciliationFailureModel[];
  reconciliation: MyMoneyReconciliationModel;
}

// Lo que el usuario confirma de la propuesta: installmentIds tienen que ser las cuotas propuestas
export interface ApplyMyMoneyReconciliationItem {
  importedMovementId: number;
  installmentIds: number[];
  markAsPaid: boolean;
}

// ==================== COBROS DE AHORROS (#286) ====================

export interface MyMoneyPayoutGoalModel {
  id: number;
  name: string;
  // 1 Active, 2 Completed, 3 Paused, 4 Cancelled, 5 Withdrawn
  statusId: number;
  currentAmount: number;
  payoutDate: string | null;
  payoutAmount: number | null;
}

// Retiro de MyMoney con el cobro del ahorro al que apunta
export interface MyMoneyPayoutRowModel {
  importedMovementId: number;
  date: string;
  amount: number;
  note: string;
  status: PayoutStatus;
  goal: MyMoneyPayoutGoalModel;
}

// Conciliar un retiro con el cobro del ahorro; con registerPayout, antes registra el cobro en my-events
// con el monto y la fecha de MyMoney (solo si el ahorro no está cobrado)
export interface ApplyMyMoneyPayoutItem {
  importedMovementId: number;
  savingsGoalId: number;
  registerPayout: boolean;
}

export interface MyMoneyPayoutApplyResultModel {
  // Se registró el cobro en my-events
  registered: boolean;
  reconciliation: MyMoneyReconciliationModel;
}
