import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { useYearInReviewStore } from '../../store';
import { localToday } from '../../store/local-today';
import { FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { HealthStatus } from '../../models/api/dashboard/financial-health-api.model';
import { YearIndicatorApiModel } from '../../models/api/dashboard/year-in-review-api.model';

const GUARANI_CURRENCY_ID = 4;
// La evolución del patrimonio llega hasta 36 meses atrás: se pueden ver los últimos 3 años
const MAX_YEARS_BACK = 2;

// Colores de estado reservados (los mismos de los indicadores de salud); siempre van con ícono y texto
const STATUS_VIEW: Record<HealthStatus, { label: string; icon: string; text: string }> = {
  good: { label: 'yearInReview.statusGood', icon: 'fa-circle-check', text: 'text-success' },
  warning: { label: 'yearInReview.statusWarning', icon: 'fa-triangle-exclamation', text: 'text-warning' },
  bad: { label: 'yearInReview.statusBad', icon: 'fa-circle-exclamation', text: 'text-error' },
};

// Por defecto: en enero el año que terminó, el resto del año el actual
export const defaultReviewYear = (today: string = localToday()): number => {
  const year = Number(today.substring(0, 4));
  return today.substring(5, 7) === '01' ? year - 1 : year;
};

// Resumen del año (#313): tarjetas grandes con el patrimonio, el ahorro, las deudas, los gastos de MyMoney
// y cómo terminaron los indicadores. Solo muestra las secciones con datos y dice qué falta.
@Component({
  selector: 'app-year-in-review',
  templateUrl: './year-in-review.component.html',
  styleUrls: ['./year-in-review.component.css'],
  imports: [NgClass, RouterModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class YearInReviewComponent {
  private store = useYearInReviewStore();
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private formatterService = inject(FormatterHelperService);
  private translate = inject(TranslateService);

  private currentYear = Number(localToday().substring(0, 4));
  protected minYear = this.currentYear - MAX_YEARS_BACK;
  protected maxYear = this.currentYear;

  private yearParam = toSignal(this.route.paramMap.pipe(map(params => params.get('year'))), { initialValue: null });
  protected year = computed(() => {
    const value = Number(this.yearParam());
    return Number.isInteger(value) && value >= this.minYear && value <= this.maxYear ? value : defaultReviewYear();
  });

  protected review = this.store.review;
  protected isLoading = computed(() => this.store.isLoading() && !this.review());
  protected hasError = computed(() => !!this.store.error() && !this.review());
  protected isEmpty = computed(() => {
    const r = this.review();
    return !!r && !r.netWorth && !r.savings && !r.debts && !r.spending && !r.health;
  });

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  // MyMoney guarda las categorías predeterminadas con su clave en inglés y las traduce al mostrarlas
  private categoryNames = computed<Record<string, string>>(() => {
    this.language();
    const names = this.translate.instant('myMoneyImport.categoryNames');
    return typeof names === 'object' && names ? names : {};
  });

  // Frase de cierre en lenguaje simple: el patrimonio, los préstamos terminados y lo ahorrado
  protected closing = computed<string[]>(() => {
    this.language();
    const r = this.review();
    if (!r) return [];
    const phrases: string[] = [];
    const prefix = r.inProgress ? 'yearInReview.closingSoFar' : 'yearInReview.closing';
    if (r.netWorth) {
      const change = r.netWorth.change;
      const key = change > 0 ? 'Grew' : change < 0 ? 'Fell' : 'Same';
      phrases.push(this.translate.instant(`${prefix}${key}`, { amount: this.formatCurrency(Math.abs(change)) }));
    }
    const finished = r.debts?.finishedLoans.length ?? 0;
    if (finished > 0) phrases.push(this.translate.instant(finished === 1 ? 'yearInReview.closingLoan' : 'yearInReview.closingLoans', { count: finished }));
    if (r.savings && r.savings.contributed > 0) {
      phrases.push(this.translate.instant('yearInReview.closingSaved', { amount: this.formatCurrency(r.savings.contributed) }));
    }
    return phrases;
  });

  // Barras de las categorías relativas a la más grande
  protected topCategories = computed(() => {
    const categories = this.review()?.spending?.topCategories ?? [];
    const max = Math.max(...categories.map(c => c.amount), 1);
    return categories.map(c => ({ ...c, label: this.categoryNames()[c.name] ?? c.name, width: Math.max((c.amount / max) * 100, 2) }));
  });

  constructor() {
    // rxMethod con el signal: vuelve a pedir cada vez que cambia el año de la ruta
    this.store.load(this.year);
  }

  protected goToYear = (year: number): void => {
    if (year < this.minYear || year > this.maxYear) return;
    this.router.navigate(['/year-in-review', year]);
  };

  protected reload = (): void => { this.store.load(this.year()); };

  protected indicators = computed(() => {
    const h = this.review()?.health;
    if (!h) return [];
    return [
      { label: 'yearInReview.cushion', indicator: h.cushionMonths, unit: 'months' as const },
      { label: 'yearInReview.savingsRate', indicator: h.savingsRate, unit: 'percent' as const },
      { label: 'yearInReview.debtRate', indicator: h.debtRate, unit: 'percent' as const },
    ].filter(i => i.indicator.value !== null);
  });

  protected statusView = (indicator: YearIndicatorApiModel) => (indicator.status ? STATUS_VIEW[indicator.status] : null);

  protected formatIndicator = (value: number | null, unit: 'months' | 'percent'): string => {
    if (value === null) return '—';
    const number = this.formatNumber(value);
    return unit === 'months' ? this.translate.instant('yearInReview.months', { value: number }) : `${number} %`;
  };

  protected formatCurrency = (amount: number): string => this.formatterService.formatCurrency(amount, GUARANI_CURRENCY_ID);

  protected formatSigned = (amount: number): string => `${amount < 0 ? '−' : '+'}${this.formatCurrency(Math.abs(amount))}`;

  protected formatPercentage = (value: number | null): string =>
    value === null ? '' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${this.formatNumber(Math.abs(value))} %`;

  protected formatNumber = (value: number): string => new Intl.NumberFormat(this.locale(), { maximumFractionDigits: 1 }).format(value);

  protected formatMonth = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: 'long', year: 'numeric' });
  };

  protected formatMonthShort = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: 'long' });
  };

  protected formatDay = (date: string): string => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(this.locale(), { day: 'numeric', month: 'short' });
  };
}
