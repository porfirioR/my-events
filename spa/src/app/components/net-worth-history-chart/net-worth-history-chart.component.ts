import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { useCurrencyStore, useDashboardStore } from '../../store';
import { FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { NetWorthHistoryCurrencyApiModel, NetWorthHistoryPointApiModel } from '../../models/api/dashboard/net-worth-history-api.model';

const GUARANI_CURRENCY_ID = 4;
const HISTORY_MONTHS = 12;
const CHART_HEIGHT = 240;
const MARGIN = { top: 12, right: 12, bottom: 28, left: 56 };
// Ancho mínimo por etiqueta de mes; si no entra, se muestra un mes sí y otro no
const MIN_LABEL_WIDTH = 44;

type SeriesKey = 'total' | 'liquid' | 'liabilities';

interface SeriesDefinition {
  key: SeriesKey;
  label: string;
  // Clase con el color de la serie (ver el css: cambia en modo oscuro)
  colorClass: string;
  dashed: boolean;
}

// Orden fijo: el color sigue a la serie, nunca a su posición
const SERIES: SeriesDefinition[] = [
  { key: 'total', label: 'netWorthHistory.total', colorClass: 'series-total', dashed: false },
  { key: 'liquid', label: 'netWorthHistory.liquid', colorClass: 'series-liquid', dashed: false },
  { key: 'liabilities', label: 'netWorthHistory.debts', colorClass: 'series-debts', dashed: true },
];

@Component({
  selector: 'app-net-worth-history-chart',
  templateUrl: './net-worth-history-chart.component.html',
  styleUrls: ['./net-worth-history-chart.component.css'],
  imports: [NgClass, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class NetWorthHistoryChartComponent {
  private dashboardStore = useDashboardStore();
  private currencyStore = useCurrencyStore();
  private formatterService = inject(FormatterHelperService);
  private translate = inject(TranslateService);

  private plot = viewChild<ElementRef<HTMLDivElement>>('plot');

  protected history = this.dashboardStore.netWorthHistory;
  // Solo el primer cargado muestra skeleton; al volver al dashboard se ve el último dato mientras se actualiza
  protected isLoading = computed(() => this.dashboardStore.isNetWorthHistoryLoading() && !this.history());
  protected hasError = computed(() => !!this.dashboardStore.netWorthHistoryError() && !this.history());

  protected series = SERIES;
  protected height = CHART_HEIGHT;
  protected margin = MARGIN;
  protected width = signal(0);
  protected hoverIndex = signal<number | null>(null);
  protected showTable = signal(false);
  private selectedCurrencyId = signal<number | null>(null);

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  // Guaraní primero, el resto por id
  protected currencies = computed<NetWorthHistoryCurrencyApiModel[]>(() =>
    [...(this.history()?.currencies ?? [])].sort((a, b) =>
      (a.currencyId === GUARANI_CURRENCY_ID ? -1 : 0) - (b.currencyId === GUARANI_CURRENCY_ID ? -1 : 0) || a.currencyId - b.currencyId
    )
  );

  protected current = computed<NetWorthHistoryCurrencyApiModel | null>(() => {
    const list = this.currencies();
    return list.find(c => c.currencyId === this.selectedCurrencyId()) ?? list[0] ?? null;
  });

  protected points = computed<NetWorthHistoryPointApiModel[]>(() => this.current()?.points ?? []);

  // Sin ningún monto en todo el período no hay nada que graficar
  protected isEmpty = computed(() => this.points().every(p => p.total === 0 && p.liquid === 0 && p.liabilities === 0));

  // Antes de este mes no había saldos de cuentas cargados: esos meses solo incluyen ahorros y préstamos
  protected firstBalanceIndex = computed(() => {
    const first = this.history()?.firstBalanceMonth;
    const points = this.points();
    if (!first || points.length === 0 || first <= points[0].month) return 0;
    const index = points.findIndex(p => p.month >= first);
    return index === -1 ? points.length : index;
  });

  private plotWidth = computed(() => Math.max(this.width() - MARGIN.left - MARGIN.right, 0));
  private plotHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;

  // Escala Y "redonda" que siempre incluye el 0
  protected yTicks = computed<number[]>(() => {
    const values = this.points().flatMap(p => [p.total, p.liquid, p.liabilities]);
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    if (min === max) return [0];
    const step = this.niceStep((max - min) / 4);
    const ticks: number[] = [];
    for (let tick = Math.floor(min / step) * step; tick <= max + step / 2; tick += step) ticks.push(tick);
    if (ticks.at(-1)! < max) ticks.push(ticks.at(-1)! + step);
    return ticks;
  });

  protected x = (index: number): number => {
    const count = this.points().length;
    return MARGIN.left + (count <= 1 ? this.plotWidth() / 2 : (index * this.plotWidth()) / (count - 1));
  };

  protected y = (value: number): number => {
    const ticks = this.yTicks();
    const min = ticks[0];
    const max = ticks.at(-1)!;
    return max === min ? MARGIN.top + this.plotHeight : MARGIN.top + ((max - value) / (max - min)) * this.plotHeight;
  };

  protected paths = computed(() => {
    this.width();
    const points = this.points();
    return SERIES.map(series => ({
      ...series,
      d: points.map((p, i) => `${i === 0 ? 'M' : 'L'}${this.x(i).toFixed(1)},${this.y(p[series.key]).toFixed(1)}`).join(' '),
    }));
  });

  protected xLabels = computed(() => {
    this.width();
    const points = this.points();
    const every = points.length > 0 && this.plotWidth() / points.length < MIN_LABEL_WIDTH ? 2 : 1;
    return points
      .map((p, index) => ({ index, x: this.x(index), label: this.formatMonth(p.month, 'short') }))
      // Siempre el último mes; el resto según el espacio
      .filter(l => (points.length - 1 - l.index) % every === 0);
  });

  protected hovered = computed(() => {
    const index = this.hoverIndex();
    const point = index === null ? null : this.points()[index];
    if (index === null || !point) return null;
    const x = this.x(index);
    return {
      point,
      x,
      label: this.formatMonth(point.month, 'long'),
      // El tooltip va del lado con más espacio
      alignRight: x > this.width() / 2,
      markers: SERIES.map(s => ({ colorClass: s.colorClass, cy: this.y(point[s.key]) })),
    };
  });

  protected summary = computed(() => {
    const points = this.points();
    const last = points.at(-1);
    if (!last) return '';
    return this.translate.instant('netWorthHistory.chartSummary', {
      from: this.formatMonth(points[0].month, 'long'),
      to: this.formatMonth(last.month, 'long'),
      total: this.formatCurrency(last.total),
    });
  });

  // El SVG se dibuja con el ancho real del contenedor (así el texto y los trazos no se deforman).
  // El contenedor recién existe cuando llegan los datos: se observa cada vez que aparece
  private observePlot = effect(onCleanup => {
    const element = this.plot()?.nativeElement;
    if (!element) return;
    const observer = new ResizeObserver(entries => this.width.set(Math.floor(entries[0].contentRect.width)));
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });

  constructor() {
    this.dashboardStore.loadNetWorthHistory(HISTORY_MONTHS);
  }

  protected selectCurrency = (currencyId: number): void => this.selectedCurrencyId.set(currencyId);
  protected reload = (): void => { this.dashboardStore.loadNetWorthHistory(HISTORY_MONTHS); };
  protected toggleTable = (): void => this.showTable.update(value => !value);

  protected onPointerMove = (event: PointerEvent): void => {
    const count = this.points().length;
    if (count === 0 || this.plotWidth() === 0) return;
    // Relativo al SVG (offsetX cambia según el elemento hijo que esté bajo el puntero)
    const left = (event.currentTarget as Element).getBoundingClientRect().left;
    const relative = (event.clientX - left - MARGIN.left) / this.plotWidth();
    this.hoverIndex.set(Math.min(Math.max(Math.round(relative * (count - 1)), 0), count - 1));
  };

  protected onPointerLeave = (): void => this.hoverIndex.set(null);

  // Teclado: flechas para recorrer los meses
  protected onKeydown = (event: KeyboardEvent): void => {
    const count = this.points().length;
    if (count === 0) return;
    const current = this.hoverIndex() ?? count - 1;
    if (event.key === 'ArrowLeft') this.hoverIndex.set(Math.max(current - 1, 0));
    else if (event.key === 'ArrowRight') this.hoverIndex.set(Math.min(current + 1, count - 1));
    else if (event.key === 'Escape') this.hoverIndex.set(null);
    else return;
    event.preventDefault();
  };

  protected getCurrencyCode = (currencyId: number): string =>
    this.currencyStore.getCurrencyById()(currencyId)?.currencyCode ?? String(currencyId);

  protected formatCurrency = (amount: number): string =>
    this.formatterService.formatCurrency(amount, this.current()?.currencyId ?? GUARANI_CURRENCY_ID);

  // Eje Y abreviado: "35 M", "500 mil"
  protected formatAxis = (value: number): string =>
    new Intl.NumberFormat(this.locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value);

  protected formatMonth = (month: string, style: 'short' | 'long'): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: style, year: style === 'long' ? 'numeric' : '2-digit' });
  };

  private niceStep = (raw: number): number => {
    const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
    const normalized = raw / magnitude;
    const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
    return nice * magnitude;
  };
}
