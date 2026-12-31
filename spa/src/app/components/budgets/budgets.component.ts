import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, viewChild } from '@angular/core';
import { RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { useBudgetsStore, useCurrencyStore } from '../../store';
import { AlertService, FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { HelpTipComponent } from '../help-tip/help-tip.component';
import { BudgetEditModalComponent } from '../budget-edit-modal/budget-edit-modal.component';
import { HealthStatus } from '../../models/api/dashboard/financial-health-api.model';
import { BudgetCategoryApiModel } from '../../models/api/budgets';

const GUARANI_CURRENCY_ID = 4;
// En la tarjeta del dashboard: las categorías más comprometidas
const SUMMARY_ALERTS = 3;

// Colores de estado reservados (los mismos de los indicadores de salud); siempre van con ícono y texto.
// Dentro del tope (< 80 %), cerca del tope (80–100 %) y excedido (> 100 %)
const STATUS_VIEW: Record<HealthStatus, { label: string; icon: string; bar: string; text: string; badge: string }> = {
  good: { label: 'budgets.statusGood', icon: 'fa-circle-check', bar: 'bar-good', text: 'text-success', badge: 'badge-success' },
  warning: { label: 'budgets.statusWarning', icon: 'fa-triangle-exclamation', bar: 'bar-warning', text: 'text-warning', badge: 'badge-warning' },
  bad: { label: 'budgets.statusBad', icon: 'fa-circle-exclamation', bar: 'bar-bad', text: 'text-error', badge: 'badge-error' },
};
const STATUS_ORDER: HealthStatus[] = ['good', 'warning', 'bad'];

// Presupuesto mensual por categoría de MyMoney (#309).
// summary = tarjeta del dashboard; full = pantalla con todas las categorías y la carga de topes
@Component({
  selector: 'app-budgets',
  templateUrl: './budgets.component.html',
  styleUrls: ['./budgets.component.css'],
  imports: [NgClass, NgTemplateOutlet, RouterModule, TranslateModule, HelpTipComponent, BudgetEditModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class BudgetsComponent {
  public mode = input<'summary' | 'full'>('full');

  protected budgetsStore = useBudgetsStore();
  private currencyStore = useCurrencyStore();
  private formatterService = inject(FormatterHelperService);
  private alertService = inject(AlertService);
  private translate = inject(TranslateService);

  private editModal = viewChild(BudgetEditModalComponent);

  protected isSummary = computed(() => this.mode() === 'summary');
  protected summary = this.budgetsStore.summary;
  protected isLoading = computed(() => this.budgetsStore.isLoading() && !this.summary());
  protected hasError = computed(() => !!this.budgetsStore.error() && !this.summary());
  protected budgeted = this.budgetsStore.budgeted;
  protected unbudgeted = this.budgetsStore.unbudgeted;
  protected alerts = computed(() => this.budgetsStore.alerts().slice(0, SUMMARY_ALERTS));
  protected statuses = STATUS_ORDER.map(status => ({ status, ...STATUS_VIEW[status] }));

  protected isCurrentMonth = computed(() => this.summary()?.month === this.budgetsStore.currentMonth());
  // La marca de "hoy" solo tiene sentido en el mes en curso y antes de que termine: al 100 % queda al
  // final de todas las barras y parece el límite de la barra
  protected showPace = computed(() => this.summary()?.state === 'inProgress' && (this.summary()?.monthProgress ?? 100) < 100);

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  // MyMoney guarda las categorías predeterminadas con su clave en inglés y las traduce al mostrarlas;
  // las creadas por el usuario tienen el nombre tal cual lo escribió (igual que en el import)
  private categoryNames = computed<Record<string, string>>(() => {
    this.language();
    const names = this.translate.instant('myMoneyImport.categoryNames');
    return typeof names === 'object' && names ? names : {};
  });

  protected categoryName = (name: string): string => this.categoryNames()[name] ?? name;

  // Frase de lectura rápida: lo primero que hay que saber del mes
  protected headline = computed<{ text: string; status: HealthStatus | null } | null>(() => {
    const s = this.summary();
    if (!s) return null;
    if (this.budgeted().length === 0) return { status: null, text: this.translate.instant('budgets.headlineNoBudgets') };
    const near = s.categories.filter(c => c.status === 'warning').length;
    if (s.overBudgetCount > 0) {
      return { status: 'bad', text: this.translate.instant('budgets.headlineOver', { count: s.overBudgetCount }) };
    }
    if (near > 0) return { status: 'warning', text: this.translate.instant('budgets.headlineNear', { count: near }) };
    return { status: 'good', text: this.translate.instant('budgets.headlineGood') };
  });

  protected totalPercentage = computed(() => {
    const s = this.summary();
    return s && s.totalBudget > 0 ? Math.round((s.budgetedSpent / s.totalBudget) * 1000) / 10 : null;
  });

  constructor() {
    // Sin las monedas cargadas (al entrar directo a la pantalla) los montos salen sin formato
    this.currencyStore.loadCurrencies();
    this.budgetsStore.loadSummary(null);
  }

  protected reload = (): void => { this.budgetsStore.reload(); };

  protected shiftMonth = (delta: number): void => {
    const month = this.summary()?.month ?? this.budgetsStore.currentMonth();
    const [year, monthNumber] = month.split('-').map(Number);
    const date = new Date(year, monthNumber - 1 + delta, 1);
    const target = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    this.budgetsStore.loadSummary(target === this.budgetsStore.currentMonth() ? null : target);
  };

  protected edit = (category: BudgetCategoryApiModel): void => {
    const month = this.summary()?.month;
    if (!month) return;
    this.editModal()?.open({
      category: { ...category, name: this.categoryName(category.name) },
      fromMonthLabel: this.formatMonth(month),
      formatCurrency: this.formatCurrency,
    });
  };

  protected onConfirmed = (change: { categoryExternalId: string; amount: number | null }): void => {
    const month = this.summary()?.month;
    if (!month) return;
    this.budgetsStore.setBudget(change.categoryExternalId, { amount: change.amount, fromMonth: month }).subscribe({
      next: () => this.alertService.showSuccess(this.translate.instant('budgets.savedSuccess')),
      error: () => this.alertService.showError(this.translate.instant('budgets.saveError')),
    });
  };

  protected statusView = (status: HealthStatus | null) => (status ? STATUS_VIEW[status] : null);

  // Ancho de la barra: hasta el 100 %; pasado el tope la barra queda llena (en rojo)
  protected barWidth = (category: BudgetCategoryApiModel): number => Math.min(category.percentage ?? 0, 100);

  // A este ritmo se pasa: lleva gastado más de lo que va del mes y todavía no está en rojo
  protected isAheadOfPace = (category: BudgetCategoryApiModel): boolean =>
    this.showPace() && category.status !== 'bad' && (category.percentage ?? 0) > (this.summary()?.monthProgress ?? 100);

  protected formatCurrency = (amount: number): string =>
    this.formatterService.formatCurrency(amount, this.summary()?.currencyId ?? GUARANI_CURRENCY_ID);

  protected formatPercent = (value: number): string =>
    new Intl.NumberFormat(this.locale(), { maximumFractionDigits: 0 }).format(value);

  protected formatMonth = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    const label = new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: 'long', year: 'numeric' });
    // Solo la primera letra en mayúscula ("Diciembre de 2026", no "Diciembre De 2026")
    return label.charAt(0).toLocaleUpperCase(this.locale()) + label.slice(1);
  };

  protected formatDay = (date: string): string => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(this.locale(), { day: 'numeric', month: 'long' });
  };
}
