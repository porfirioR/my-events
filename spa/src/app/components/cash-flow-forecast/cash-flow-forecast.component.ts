import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { useDashboardStore } from '../../store';
import { FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { HelpTipComponent } from '../help-tip/help-tip.component';
import { HealthStatus } from '../../models/api/dashboard/financial-health-api.model';
import { CashFlowEventApiModel, CashFlowMonthApiModel } from '../../models/api/dashboard/cash-flow-forecast-api.model';
import { CASH_FLOW_OUTFLOW_TYPES, CashFlowEventType, CashFlowEventTypeIcons, CashFlowEventTypeLabels } from '../../models/enums';

const GUARANI_CURRENCY_ID = 4;
const FORECAST_MONTHS = 12;
const CHART_HEIGHT = 220;
const MARGIN = { top: 12, right: 12, bottom: 28, left: 56 };
const MIN_LABEL_WIDTH = 44;
const BAR_RADIUS = 4;

// Colores de estado reservados (los mismos de los indicadores de salud); siempre van con ícono y texto
const STATUS_VIEW: Record<HealthStatus, { label: string; icon: string; fill: string; badge: string; text: string }> = {
  good: { label: 'cashFlowForecast.statusGood', icon: 'fa-circle-check', fill: 'bar-good', badge: 'badge-success', text: 'text-success' },
  warning: { label: 'cashFlowForecast.statusWarning', icon: 'fa-triangle-exclamation', fill: 'bar-warning', badge: 'badge-warning', text: 'text-warning' },
  bad: { label: 'cashFlowForecast.statusBad', icon: 'fa-circle-exclamation', fill: 'bar-bad', badge: 'badge-error', text: 'text-error' },
};
const STATUS_ORDER: HealthStatus[] = ['good', 'warning', 'bad'];

interface BarView {
  index: number;
  month: CashFlowMonthApiModel;
  x: number;
  width: number;
  d: string;
  fill: string;
}

// Proyección de lo disponible para los próximos meses (#307).
// summary = tarjeta del dashboard; full = pantalla con el detalle mes a mes
@Component({
  selector: 'app-cash-flow-forecast',
  templateUrl: './cash-flow-forecast.component.html',
  styleUrls: ['./cash-flow-forecast.component.css'],
  imports: [NgClass, RouterModule, TranslateModule, HelpTipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class CashFlowForecastComponent {
  public mode = input<'summary' | 'full'>('full');

  private dashboardStore = useDashboardStore();
  private formatterService = inject(FormatterHelperService);
  private translate = inject(TranslateService);

  private plot = viewChild<ElementRef<HTMLDivElement>>('plot');

  protected isSummary = computed(() => this.mode() === 'summary');
  protected forecast = this.dashboardStore.cashFlowForecast;
  protected isLoading = computed(() => this.dashboardStore.isCashFlowForecastLoading() && !this.forecast());
  protected hasError = computed(() => !!this.dashboardStore.cashFlowForecastError() && !this.forecast());

  protected height = CHART_HEIGHT;
  protected margin = MARGIN;
  protected width = signal(0);
  protected hoverIndex = signal<number | null>(null);
  protected showTable = signal(false);
  protected expandedMonths = signal<Set<string>>(new Set());
  protected statuses = STATUS_ORDER.map(status => ({ status, ...STATUS_VIEW[status] }));

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  protected months = computed<CashFlowMonthApiModel[]>(() => this.forecast()?.months ?? []);

  // Colchón mínimo (umbral amarillo en meses de gasto esencial): debajo de esta línea el mes queda en amarillo
  protected cushionLine = computed<number | null>(() => {
    const f = this.forecast();
    if (!f?.monthlyEssentialExpense) return null;
    return Math.round(f.monthlyEssentialExpense * f.cushionYellowMonths);
  });

  private plotWidth = computed(() => Math.max(this.width() - MARGIN.left - MARGIN.right, 0));
  private plotHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;

  protected yTicks = computed<number[]>(() => {
    const values = [...this.months().map(m => m.closing), this.cushionLine() ?? 0];
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    if (min === max) return [0];
    const step = this.niceStep((max - min) / 4);
    const ticks: number[] = [];
    for (let tick = Math.floor(min / step) * step; tick <= max + step / 2; tick += step) ticks.push(tick);
    if (ticks.at(-1)! < max) ticks.push(ticks.at(-1)! + step);
    return ticks;
  });

  protected y = (value: number): number => {
    const ticks = this.yTicks();
    const min = ticks[0];
    const max = ticks.at(-1)!;
    return max === min ? MARGIN.top + this.plotHeight : MARGIN.top + ((max - value) / (max - min)) * this.plotHeight;
  };

  private band = computed(() => (this.months().length > 0 ? this.plotWidth() / this.months().length : 0));
  protected xCenter = (index: number): number => MARGIN.left + this.band() * (index + 0.5);

  // Barras con el extremo de datos redondeado y la base pegada al cero
  protected bars = computed<BarView[]>(() => {
    this.width();
    const band = this.band();
    const width = Math.max(Math.min(band * 0.6, 40), 2);
    const zero = this.y(0);
    return this.months().map((month, index) => {
      const x = this.xCenter(index) - width / 2;
      const top = this.y(month.closing);
      const h = Math.abs(zero - top);
      const r = Math.min(BAR_RADIUS, h, width / 2);
      const d = month.closing >= 0
        ? `M${x},${zero} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${zero} Z`
        : `M${x},${zero} V${top - r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top - r} V${zero} Z`;
      return { index, month, x, width, d, fill: STATUS_VIEW[month.status].fill };
    });
  });

  protected xLabels = computed(() => {
    this.width();
    const months = this.months();
    const every = months.length > 0 && this.band() < MIN_LABEL_WIDTH ? 2 : 1;
    return months
      .map((m, index) => ({ index, x: this.xCenter(index), label: this.formatMonth(m.month, 'short') }))
      .filter(l => l.index % every === 0);
  });

  protected hovered = computed(() => {
    const index = this.hoverIndex();
    const month = index === null ? null : this.months()[index];
    if (index === null || !month) return null;
    const x = this.xCenter(index);
    return { month, x, label: this.formatMonth(month.month, 'long'), alignRight: x > this.width() / 2, status: STATUS_VIEW[month.status] };
  });

  // Frase de lectura rápida: lo primero que hay que saber de la proyección
  protected headline = computed<{ text: string; status: HealthStatus } | null>(() => {
    const f = this.forecast();
    if (!f || f.months.length === 0) return null;
    if (f.firstNegativeMonth) {
      const month = f.months.find(m => m.month === f.firstNegativeMonth)!;
      return {
        status: 'bad',
        text: this.translate.instant('cashFlowForecast.headlineNegative', {
          month: this.formatMonth(month.month, 'long'), amount: this.formatCurrency(month.closing),
        }),
      };
    }
    const lowest = f.months.find(m => m.month === f.lowestMonth) ?? f.months[0];
    const params = { month: this.formatMonth(lowest.month, 'long'), amount: this.formatCurrency(lowest.closing), count: f.months.length };
    return lowest.status === 'warning'
      ? { status: 'warning', text: this.translate.instant('cashFlowForecast.headlineWarning', params) }
      : { status: 'good', text: this.translate.instant('cashFlowForecast.headlineGood', params) };
  });

  protected headlineView = computed(() => {
    const h = this.headline();
    return h ? STATUS_VIEW[h.status] : null;
  });

  protected summary = computed(() => this.headline()?.text ?? '');

  private observePlot = effect(onCleanup => {
    const element = this.plot()?.nativeElement;
    if (!element) return;
    const observer = new ResizeObserver(entries => this.width.set(Math.floor(entries[0].contentRect.width)));
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });

  constructor() {
    this.dashboardStore.loadCashFlowForecast(FORECAST_MONTHS);
  }

  protected reload = (): void => { this.dashboardStore.loadCashFlowForecast(FORECAST_MONTHS); };
  protected toggleTable = (): void => this.showTable.update(value => !value);

  protected toggleMonth = (month: string): void =>
    this.expandedMonths.update(current => {
      const next = new Set(current);
      if (next.has(month)) next.delete(month);
      else next.add(month);
      return next;
    });

  protected onPointerMove = (event: PointerEvent): void => {
    const count = this.months().length;
    if (count === 0 || this.plotWidth() === 0) return;
    const left = (event.currentTarget as Element).getBoundingClientRect().left;
    const relative = (event.clientX - left - MARGIN.left) / this.plotWidth();
    this.hoverIndex.set(Math.min(Math.max(Math.floor(relative * count), 0), count - 1));
  };

  protected onPointerLeave = (): void => this.hoverIndex.set(null);

  protected onKeydown = (event: KeyboardEvent): void => {
    const count = this.months().length;
    if (count === 0) return;
    const current = this.hoverIndex() ?? -1;
    if (event.key === 'ArrowLeft') this.hoverIndex.set(Math.max(current - 1, 0));
    else if (event.key === 'ArrowRight') this.hoverIndex.set(Math.min(current + 1, count - 1));
    else if (event.key === 'Escape') this.hoverIndex.set(null);
    else return;
    event.preventDefault();
  };

  protected statusView = (status: HealthStatus) => STATUS_VIEW[status];
  protected getEventLabel = (type: number): string => CashFlowEventTypeLabels[type as CashFlowEventType] ?? '';
  protected getEventIcon = (type: number): string => CashFlowEventTypeIcons[type as CashFlowEventType] ?? 'fa-circle';
  protected isOutflow = (event: CashFlowEventApiModel): boolean => CASH_FLOW_OUTFLOW_TYPES.includes(event.type as CashFlowEventType);

  protected formatCurrency = (amount: number): string =>
    this.formatterService.formatCurrency(amount, this.forecast()?.currencyId ?? GUARANI_CURRENCY_ID);

  protected formatSigned = (amount: number, outflow: boolean): string =>
    `${outflow ? '−' : '+'}${this.formatCurrency(amount)}`;

  protected formatCushion = (value: number | null): string =>
    value === null ? '—' : new Intl.NumberFormat(this.locale(), { maximumFractionDigits: 1 }).format(value);

  protected formatAxis = (value: number): string =>
    new Intl.NumberFormat(this.locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value);

  protected formatMonth = (month: string, style: 'short' | 'long'): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: style, year: style === 'long' ? 'numeric' : '2-digit' });
  };

  protected formatDay = (date: string): string => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(this.locale(), { day: 'numeric', month: 'short' });
  };

  private niceStep = (raw: number): number => {
    const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
    const normalized = raw / magnitude;
    const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
    return nice * magnitude;
  };
}
