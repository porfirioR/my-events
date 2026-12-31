import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ViewChild, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { CheckBoxInputComponent } from '../inputs/check-box-input/check-box-input.component';
import { ConfirmDialogComponent, ConfirmDialogResult } from '../confirm-dialog/confirm-dialog.component';
import { FormatterHelperService } from '../../services';
import { useCurrencyStore, useImportsStore } from '../../store';
import { LanguageLocales } from '../../constants';
import {
  MyMoneyPayoutRowApiModel,
  MyMoneyPayoutStatus,
  MyMoneyReconciliationInstallmentApiModel,
  MyMoneyReconciliationRowApiModel,
  MyMoneyReconciliationStatus,
} from '../../models/api/imports/mymoney-reconciliation-api.model';

// El export de MyMoney es siempre en guaraníes
const GUARANI_CURRENCY_ID = 4;
const RECONCILABLE: MyMoneyReconciliationStatus[] = ['matched', 'paidOnlyInMyMoney'];
// Se pueden marcar como "No corresponde": las que todavía esperan una decisión
const IGNORABLE: MyMoneyReconciliationStatus[] = ['matched', 'paidOnlyInMyMoney', 'unmatched'];
// Las que se deshacen con "Deshacer"
const UNDOABLE: MyMoneyReconciliationStatus[] = ['reconciled', 'ignored'];

const STATUS_BADGES: Record<MyMoneyReconciliationStatus, string> = {
  reconciled: 'badge-success',
  matched: 'badge-info',
  paidOnlyInMyMoney: 'badge-warning',
  unmatched: 'badge-error',
  noInstallments: 'badge-ghost',
  ignored: 'badge-ghost',
};

const PAYOUT_BADGES: Record<MyMoneyPayoutStatus, string> = {
  reconciled: 'badge-success',
  matched: 'badge-info',
  differs: 'badge-warning',
  notPaidOut: 'badge-warning',
  partial: 'badge-ghost',
};

// Concilia las transferencias importadas de MyMoney con las cuotas de ahorros y préstamos (#233):
// propone la cuota de cada movimiento, muestra las diferencias en los dos sentidos y, al conciliar,
// opcionalmente marca como pagadas las cuotas que solo estaban pagadas en MyMoney.
@Component({
  selector: 'app-mymoney-reconciliation',
  templateUrl: './mymoney-reconciliation.component.html',
  imports: [CommonModule, RouterModule, ReactiveFormsModule, TranslateModule, CheckBoxInputComponent, ConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyMoneyReconciliationComponent {
  @ViewChild(ConfirmDialogComponent) confirmDialog!: ConfirmDialogComponent;

  private translate = inject(TranslateService);
  private pendingCallback: ((result: ConfirmDialogResult) => void) | null = null;
  private formatterService = inject(FormatterHelperService);
  private importsStore = useImportsStore();
  private currencyStore = useCurrencyStore();

  protected month = signal(this.toMonth(new Date()));
  protected reconciliation = this.importsStore.reconciliation;
  protected isLoading = this.importsStore.isReconciliationLoading;
  protected isApplying = this.importsStore.isReconciliationApplying;
  protected hasError = computed(() => !!this.importsStore.reconciliationError());
  protected applyResult = this.importsStore.reconciliationApplyResult;
  protected statusBadges = STATUS_BADGES;
  protected payoutBadges = PAYOUT_BADGES;

  protected formGroup = new FormGroup({
    // Al conciliar, pagar en my-events las cuotas que solo están pagadas en MyMoney
    markAsPaid: new FormControl(true, { nonNullable: true }),
  });

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  protected monthLabel = computed(() => {
    const [year, month] = this.month().split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(this.locale(), { month: 'long', year: 'numeric' });
  });

  protected rows = computed(() => this.reconciliation()?.rows ?? []);
  protected reconcilableRows = computed(() => this.rows().filter(row => RECONCILABLE.includes(row.status)));
  protected counts = computed(() => {
    const counts: Record<MyMoneyReconciliationStatus, number> = { reconciled: 0, matched: 0, paidOnlyInMyMoney: 0, unmatched: 0, noInstallments: 0, ignored: 0 };
    this.rows().forEach(row => counts[row.status]++);
    return counts;
  });
  protected summary = computed(() => [
    { status: 'reconciled' as const, count: this.counts().reconciled },
    { status: 'matched' as const, count: this.counts().matched },
    { status: 'paidOnlyInMyMoney' as const, count: this.counts().paidOnlyInMyMoney },
    { status: 'unmatched' as const, count: this.counts().unmatched },
    { status: 'noInstallments' as const, count: this.counts().noInstallments },
    // Solo si hay alguna: es una decisión del usuario, no algo a revisar
    ...(this.counts().ignored ? [{ status: 'ignored' as const, count: this.counts().ignored }] : []),
  ]);
  protected paidOnlyInMyEvents = computed(() => this.reconciliation()?.paidOnlyInMyEvents ?? []);
  protected pendingInBoth = computed(() => this.reconciliation()?.pendingInBoth ?? []);
  // Retiros de ahorros con su cobro (#286)
  protected payouts = computed(() => this.reconciliation()?.payouts ?? []);
  protected payoutsWithoutWithdrawal = computed(() => this.reconciliation()?.payoutsWithoutWithdrawal ?? []);

  constructor() {
    this.currencyStore.loadCurrencies();
    this.load();
  }

  protected changeMonth = (delta: number): void => {
    const [year, month] = this.month().split('-').map(Number);
    this.month.set(this.toMonth(new Date(year, month - 1 + delta, 1)));
    this.load();
  };

  protected reconcileAll = (): void => this.reconcile(this.reconcilableRows());

  protected reconcileRow = (row: MyMoneyReconciliationRowApiModel): void => this.reconcile([row]);

  // "No corresponde": no paga ninguna cuota. No borra ni paga nada y se deshace con "Deshacer"
  protected ignore = (row: MyMoneyReconciliationRowApiModel): void => {
    if (this.isApplying()) return;
    this.importsStore.ignoreReconciliation({ month: this.month(), importedMovementId: row.importedMovementId });
  };

  protected unreconcile = (row: MyMoneyReconciliationRowApiModel): void => {
    if (this.isApplying()) return;
    this.importsStore.unreconcile({ month: this.month(), importedMovementId: row.importedMovementId });
  };

  // Conciliar con el cobro ya registrado en my-events
  protected reconcilePayout = (row: MyMoneyPayoutRowApiModel): void => {
    if (this.isApplying()) return;
    this.importsStore.applyPayout({ month: this.month(), importedMovementId: row.importedMovementId, savingsGoalId: row.goal.id, registerPayout: false });
  };

  // Cobrado en MyMoney y no en my-events: registra el cobro con el monto y la fecha de MyMoney (el ahorro
  // pasa a cobrado y sus cuotas pendientes se saltean), por eso se confirma antes
  protected registerPayout = (row: MyMoneyPayoutRowApiModel): void => {
    if (this.isApplying()) return;
    this.pendingCallback = result => {
      if (!result.confirmed) return;
      this.importsStore.applyPayout({ month: this.month(), importedMovementId: row.importedMovementId, savingsGoalId: row.goal.id, registerPayout: true });
    };
    this.confirmDialog.open({
      title: this.translate.instant('myMoneyReconciliation.registerPayoutTitle'),
      message: this.translate.instant('myMoneyReconciliation.registerPayoutMessage', {
        goal: row.goal.name,
        amount: this.money(row.amount),
        date: this.formatDate(row.date),
      }),
      confirmLabel: this.translate.instant('myMoneyReconciliation.registerPayout'),
      type: 'warning',
    });
  };

  protected unreconcilePayout = (row: MyMoneyPayoutRowApiModel): void => {
    if (this.isApplying()) return;
    this.importsStore.unreconcile({ month: this.month(), importedMovementId: row.importedMovementId });
  };

  protected onConfirmResult(result: ConfirmDialogResult): void {
    this.pendingCallback?.(result);
    this.pendingCallback = null;
  }

  protected isReconcilable = (row: MyMoneyReconciliationRowApiModel): boolean => RECONCILABLE.includes(row.status);

  protected isIgnorable = (row: MyMoneyReconciliationRowApiModel): boolean => IGNORABLE.includes(row.status);

  protected isUndoable = (row: MyMoneyReconciliationRowApiModel): boolean => UNDOABLE.includes(row.status);

  // "Cuota 4" o "3 cuotas: 17, 25 y 39": todas las cuotas, porque un aporte puede saltear números
  protected installmentsLabel = (installments: MyMoneyReconciliationInstallmentApiModel[]): string => {
    if (!installments.length) return '';
    if (installments.length === 1) return this.translate.instant('myMoneyReconciliation.installment', { number: installments[0].number });
    const numbers = installments.map(i => i.number).sort((a, b) => a - b).map(String);
    return this.translate.instant('myMoneyReconciliation.installments', {
      count: numbers.length,
      numbers: new Intl.ListFormat(this.locale(), { style: 'long', type: 'conjunction' }).format(numbers),
    });
  };

  protected installmentsTotal = (installments: MyMoneyReconciliationInstallmentApiModel[]): number =>
    installments.reduce((sum, i) => sum + i.amount, 0);

  protected installmentDate = (installment: MyMoneyReconciliationInstallmentApiModel): string =>
    installment.dueDate ? this.formatDate(installment.dueDate) : '';

  protected money = (amount: number): string => this.formatterService.formatCurrency(amount, GUARANI_CURRENCY_ID);

  protected formatDate = (value: string): string => {
    // 'YYYY-MM-DD' es fecha local: armar la fecha sin pasar por UTC
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(this.locale(), { day: 'numeric', month: 'short' });
  };

  private reconcile = (rows: MyMoneyReconciliationRowApiModel[]): void => {
    if (!rows.length || this.isApplying()) return;
    const markAsPaid = this.formGroup.controls.markAsPaid.value;
    this.importsStore.applyReconciliation({
      month: this.month(),
      items: rows.map(row => ({
        importedMovementId: row.importedMovementId,
        installmentIds: row.installments.map(i => i.id),
        markAsPaid,
      })),
    });
  };

  private load = (): void => {
    this.importsStore.loadReconciliation(this.month());
  };

  private toMonth(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }
}
