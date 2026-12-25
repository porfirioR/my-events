import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { GlossaryTerm } from '../glossary/glossary.component';
import { HelpTipComponent } from '../help-tip/help-tip.component';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { useCurrencyStore, useDashboardStore } from '../../store';
import { FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { HealthIndicatorApiModel, HealthStatus } from '../../models/api/dashboard/financial-health-api.model';

// 'higher': más es mejor (colchón, ahorro). 'lower': menos es mejor (cuotas).
type GaugeDirection = 'higher' | 'lower';

interface GaugeView {
  // Tramos de color de izquierda a derecha, con su ancho en %
  segments: { status: HealthStatus; width: number }[];
  // Posición del valor actual en la barra (0–100)
  marker: number;
  // Marcas de los umbrales, con su valor ("3 meses", "15 %")
  ticks: { left: number; label: string }[];
}

interface HealthIndicatorView {
  key: 'cushion' | 'savings' | 'debt';
  icon: string;
  indicator: HealthIndicatorApiModel;
  // Valor formateado ("4,2 meses", "15 %") o null si falta el parámetro
  display: string | null;
  // Qué significa el valor, en una frase
  summary: string;
  // De dónde sale el valor: los dos montos con su nombre, en vez de "A ÷ B"
  breakdown: { labelKey: string; amount: string }[];
  // Meta para estar en verde: "Meta: 6 meses o más"
  goal: string;
  gauge: GaugeView | null;
  // Qué parámetro falta cargar
  missingKey: string;
}

const STATUS_CLASSES: Record<HealthStatus, { badge: string; text: string; ring: string; bar: string }> = {
  good: { badge: 'badge-success', text: 'text-success', ring: 'border-success/40', bar: 'bg-success/50' },
  warning: { badge: 'badge-warning', text: 'text-warning', ring: 'border-warning/40', bar: 'bg-warning/50' },
  bad: { badge: 'badge-error', text: 'text-error', ring: 'border-error/40', bar: 'bg-error/50' },
};

// Tarjeta del dashboard con los indicadores de salud financiera del mes (#228)
@Component({
  selector: 'app-financial-health',
  templateUrl: './financial-health.component.html',
  imports: [CommonModule, RouterModule, TranslateModule, HelpTipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class FinancialHealthComponent {
  private translate = inject(TranslateService);
  private formatterService = inject(FormatterHelperService);
  private dashboardStore = useDashboardStore();
  private currencyStore = useCurrencyStore();

  protected health = this.dashboardStore.health;
  protected isLoading = computed(() => this.dashboardStore.isHealthLoading() && !this.health());
  protected hasError = computed(() => !!this.dashboardStore.healthError() && !this.health());
  // Sin ingreso ni gasto cargados no hay ningún indicador: se invita a configurarlos
  protected isUnconfigured = computed(() => {
    const h = this.health();
    return !!h && h.monthlyNetIncome === null && h.monthlyEssentialExpense === null;
  });

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );

  // De dónde salen ingreso, gasto esencial y aportes: My Money (últimos meses completos) o el perfil
  protected sourceNote = computed<{ imported: boolean; text: string } | null>(() => {
    const h = this.health();
    if (!h) return null;
    this.language();
    const months = h.importedMonths;
    if (h.source === 'imported') {
      return {
        imported: true,
        text: this.translate.instant('financialHealth.sourceImported', {
          from: this.formatMonth(months[0]),
          to: this.formatMonth(months[months.length - 1]),
        }),
      };
    }
    // Con algún mes importado pero no todos, se avisa cuáles faltan
    const someImported = h.missingImportedMonths.length < months.length;
    return {
      imported: false,
      text: someImported
        ? this.translate.instant('financialHealth.sourceManualMissing', { months: h.missingImportedMonths.map(this.formatMonth).join(', ') })
        : this.translate.instant('financialHealth.sourceManual'),
    };
  });

  /** Término del glosario que explica cada indicador */
  protected readonly helpTerms: Record<string, GlossaryTerm> = { cushion: 'cushion', savings: 'savingsRate', debt: 'debtRate' };

  protected indicators = computed<HealthIndicatorView[]>(() => {
    const h = this.health();
    if (!h) return [];
    this.language(); // recalcular textos al cambiar de idioma
    const money = (amount: number | null) => (amount === null ? '—' : this.formatterService.formatCurrency(amount, h.currencyId));
    const months = (value: number) => this.translate.instant('financialHealth.months', { value: this.formatNumber(value) });
    const percentage = (value: number) => `${this.formatNumber(value)} %`;
    const t = h.thresholds;
    const imported = h.source === 'imported';
    return [
      {
        key: 'cushion',
        icon: 'fa-umbrella',
        indicator: h.cushionMonths,
        display: h.cushionMonths.value === null ? null : months(h.cushionMonths.value),
        summary: this.summary('cushion', h.cushionMonths.value),
        breakdown: [
          { labelKey: 'financialHealth.cushion.available', amount: money(h.liquidImmediate) },
          { labelKey: 'financialHealth.cushion.expense', amount: money(h.monthlyEssentialExpense) },
        ],
        goal: this.translate.instant('financialHealth.cushion.goal', { green: this.formatNumber(t.cushionGreenMonths) }),
        gauge: this.gauge(h.cushionMonths.value, t.cushionYellowMonths, t.cushionGreenMonths, 'higher', months),
        missingKey: 'financialHealth.missingExpense',
      },
      {
        key: 'savings',
        icon: 'fa-piggy-bank',
        indicator: h.savingsRate,
        display: this.formatPercentage(h.savingsRate.value),
        summary: this.summary('savings', h.savingsRate.value),
        breakdown: [
          { labelKey: 'financialHealth.netIncome', amount: money(h.monthlyNetIncome) },
          {
            labelKey: imported ? 'financialHealth.savings.contributionsImported' : 'financialHealth.savings.contributions',
            amount: money(h.monthlySavingsContributions),
          },
        ],
        goal: this.translate.instant('financialHealth.savings.goal', { green: this.formatNumber(t.savingsGreenPercentage) }),
        gauge: this.gauge(h.savingsRate.value, t.savingsYellowPercentage, t.savingsGreenPercentage, 'higher', percentage),
        missingKey: 'financialHealth.missingIncome',
      },
      {
        key: 'debt',
        icon: 'fa-file-invoice-dollar',
        indicator: h.debtRate,
        display: this.formatPercentage(h.debtRate.value),
        summary: this.summary('debt', h.debtRate.value),
        breakdown: [
          { labelKey: 'financialHealth.netIncome', amount: money(h.monthlyNetIncome) },
          { labelKey: 'financialHealth.debt.installments', amount: money(h.monthlyLoanInstallments) },
        ],
        goal: this.translate.instant('financialHealth.debt.goal', { green: this.formatNumber(t.debtGreenPercentage) }),
        gauge: this.gauge(h.debtRate.value, t.debtYellowPercentage, t.debtGreenPercentage, 'lower', percentage),
        missingKey: 'financialHealth.missingIncome',
      },
    ];
  });

  constructor() {
    this.dashboardStore.loadHealth();
    this.currencyStore.loadCurrencies();
  }

  protected reload = (): void => { this.dashboardStore.loadHealth(); };

  protected statusClasses = (status: HealthStatus | null) => (status ? STATUS_CLASSES[status] : null);

  // Frase que explica el valor: "Con lo que tenés disponible cubrís 3,6 meses de gasto esencial."
  private summary = (key: HealthIndicatorView['key'], value: number | null): string =>
    value === null ? '' : this.translate.instant(`financialHealth.${key}.summary`, { value: this.formatNumber(value) });

  // Barra con los tramos rojo/amarillo/verde y dónde cae el valor actual
  private gauge = (
    value: number | null,
    yellow: number,
    green: number,
    direction: GaugeDirection,
    label: (threshold: number) => string,
  ): GaugeView | null => {
    if (value === null) return null;
    // La barra llega a 1,5 veces el umbral más alto; un valor mayor queda al final
    const max = Math.max(green, yellow) * 1.5 || 1;
    const percent = (amount: number) => Math.min(100, Math.max(0, (amount / max) * 100));
    const [first, second] = direction === 'higher' ? [yellow, green] : [green, yellow];
    const statuses: HealthStatus[] = direction === 'higher' ? ['bad', 'warning', 'good'] : ['good', 'warning', 'bad'];
    const edges = [0, percent(first), percent(second), 100];
    return {
      segments: statuses.map((status, i) => ({ status, width: edges[i + 1] - edges[i] })),
      marker: percent(value),
      ticks: [first, second].map(threshold => ({ left: percent(threshold), label: label(threshold) })),
    };
  };

  private formatNumber = (value: number): string => {
    const locale = LanguageLocales[this.language() ?? 'en'] ?? 'en-US';
    return value.toLocaleString(locale, { maximumFractionDigits: 1 });
  };

  // 'YYYY-MM' → "may 2026"
  private formatMonth = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    const locale = LanguageLocales[this.language() ?? 'en'] ?? 'en-US';
    return new Date(year, monthNumber - 1, 1).toLocaleDateString(locale, { month: 'short', year: 'numeric' });
  };

  private formatPercentage = (value: number | null): string | null =>
    value === null ? null : `${this.formatNumber(value)} %`;
}
