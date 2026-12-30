import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { useCurrencyStore, useDebtPayoffStore } from '../../store';
import { FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { HelpTipComponent } from '../help-tip/help-tip.component';
import { TextComponent } from '../inputs/text/text.component';
import { SelectInputComponent } from '../inputs/select-input/select-input.component';
import { KeyValueViewModel } from '../../models/view';
import { DebtPayoffStrategy, PayoffPlanStrategyApiModel } from '../../models/api/loans';

// title: en palabras simples; name: el nombre "técnico" que se muestra chico debajo
const STRATEGY_VIEW: Record<DebtPayoffStrategy, { title: string; name: string | null; help: string; icon: string }> = {
  current: { title: 'debtPayoff.current', name: null, help: 'debtPayoff.currentHelp', icon: 'fa-calendar' },
  avalanche: { title: 'debtPayoff.avalancheTitle', name: 'debtPayoff.avalanche', help: 'glossary.terms.avalanche.definition', icon: 'fa-mountain' },
  snowball: { title: 'debtPayoff.snowballTitle', name: 'debtPayoff.snowball', help: 'glossary.terms.snowball.definition', icon: 'fa-snowflake' },
};

// Meses que se ven antes de "Ver todos los meses"
const MONTHS_PREVIEW = 6;

// Plan para salir de deudas (#310): cuánto antes se termina y cuánto interés se ahorra con un extra por
// mes, con avalancha y bola de nieve contra el cronograma actual. Solo es una simulación.
@Component({
  selector: 'app-debt-payoff-plan',
  templateUrl: './debt-payoff-plan.component.html',
  imports: [NgClass, RouterModule, ReactiveFormsModule, TranslateModule, HelpTipComponent, TextComponent, SelectInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block scroll-mt-4', id: 'payoff-plan' },
})
export class DebtPayoffPlanComponent {
  private store = useDebtPayoffStore();
  private currencyStore = useCurrencyStore();
  private formatterService = inject(FormatterHelperService);
  private translate = inject(TranslateService);

  protected form = new FormGroup({
    extra: new FormControl<number | null>(null),
    currencyId: new FormControl<number | null>(null),
  });
  private formValue = toSignal(this.form.valueChanges.pipe(startWith(this.form.value)), { initialValue: this.form.value });

  protected plan = this.store.plan;
  protected isLoading = computed(() => this.store.isLoading() && !this.plan());
  protected isRefreshing = this.store.isLoading;
  protected hasError = computed(() => !!this.store.error() && !this.plan());
  protected selected = signal<DebtPayoffStrategy>('avalanche');
  // Sin extra las tres estrategias dan lo mismo: solo se muestra el cronograma. Si avalancha y bola de
  // nieve dan lo mismo, solo hay una tarjeta "Con extra" (la avalancha)
  protected shownStrategy = computed<DebtPayoffStrategy>(() => {
    if (!this.hasExtra()) return 'current';
    return this.sameResult() && this.selected() === 'snowball' ? 'avalanche' : this.selected();
  });
  protected showAllMonths = signal(false);

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  protected extra = computed(() => Math.max(0, Number(this.formValue().extra ?? 0) || 0));

  protected currencyList = computed<KeyValueViewModel[]>(() => {
    this.currencyStore.currencies();
    return (this.plan()?.currencyIds ?? []).map(id => {
      const currency = this.formatterService.getCurrency(id);
      return new KeyValueViewModel(id, currency ? `${currency.symbol} · ${currency.name}` : String(id), '');
    });
  });

  protected strategies = computed(() => (this.plan()?.strategies ?? []).map(s => ({ ...s, view: STRATEGY_VIEW[s.strategy] })));

  // Tarjetas para comparar. Si avalancha y bola de nieve dan lo mismo, se muestran solo dos:
  // "Como venís pagando" y "Con X extra por mes", sin nombres de estrategias que confundan
  protected cards = computed(() => {
    const extra = this.formatCurrency(this.plan()?.extra ?? 0);
    if (!this.sameResult()) {
      return this.strategies().map(s => ({ ...s, titleKey: s.view.title, titleParams: {}, nameKey: s.view.name, helpKey: s.view.help }));
    }
    return this.strategies()
      .filter(s => s.strategy !== 'snowball')
      .map(s => s.strategy === 'current'
        ? { ...s, titleKey: s.view.title, titleParams: {}, nameKey: null, helpKey: s.view.help }
        : { ...s, titleKey: 'debtPayoff.withExtra', titleParams: { extra }, nameKey: null, helpKey: 'debtPayoff.withExtraHelp' });
  });

  private shownStrategyModel = computed(() => this.plan()?.strategies.find(s => s.strategy === this.shownStrategy()) ?? null);

  // Mes a mes: cuánto va a cada deuda con la forma de pagar elegida
  protected monthly = computed(() => {
    const strategy = this.shownStrategyModel();
    if (!strategy) return [];
    const names = new Map((this.plan()?.loans ?? []).map(l => [l.loanId, l.name]));
    return (strategy.schedule ?? []).map(m => ({
      ...m,
      payments: m.payments.map(p => ({ ...p, name: names.get(p.loanId) ?? '' })),
      beforeExtra: strategy.strategy !== 'current' && m.month < strategy.extraFromMonth,
    }));
  });
  protected visibleMonths = computed(() => (this.showAllMonths() ? this.monthly() : this.monthly().slice(0, MONTHS_PREVIEW)));
  protected hiddenMonths = computed(() => Math.max(0, this.monthly().length - MONTHS_PREVIEW));
  protected extraFromMonth = computed(() => this.avalanche()?.extraFromMonth ?? null);
  protected current = computed(() => this.plan()?.strategies.find(s => s.strategy === 'current') ?? null);
  protected avalanche = computed(() => this.plan()?.strategies.find(s => s.strategy === 'avalanche') ?? null);
  protected snowball = computed(() => this.plan()?.strategies.find(s => s.strategy === 'snowball') ?? null);
  protected hasExtra = computed(() => (this.plan()?.extra ?? 0) > 0);

  // Lo que conviene destacar de cada estrategia (solo con extra)
  protected badgeFor = (strategy: PayoffPlanStrategyApiModel): string | null => {
    const avalanche = this.avalanche();
    const snowball = this.snowball();
    if (!this.hasExtra() || !avalanche || !snowball) return null;
    if (strategy.strategy === 'avalanche' && avalanche.totalInterest < snowball.totalInterest) return 'debtPayoff.badgeLessInterest';
    if (strategy.strategy === 'snowball' && (snowball.firstPayoffMonth ?? '9999') < (avalanche.firstPayoffMonth ?? '9999')) return 'debtPayoff.badgeFirstSooner';
    return null;
  };

  // Montos para probar con un clic: un cuarto, la mitad y lo mismo que las cuotas del mes, redondeados
  protected extraSuggestions = computed<number[]>(() => {
    const monthly = (this.plan()?.loans ?? []).reduce((sum, l) => sum + l.monthlyPayment, 0);
    if (monthly <= 0) return [];
    const round = (value: number) => Math.max(50_000, Math.round(value / 50_000) * 50_000);
    return [...new Set([round(monthly / 4), round(monthly / 2), round(monthly)])];
  });

  // Con extra, avalancha y bola de nieve pueden dar lo mismo (ej. todas las deudas con la misma tasa)
  protected sameResult = computed(() => {
    const avalanche = this.avalanche();
    const snowball = this.snowball();
    return this.hasExtra() && !!avalanche && !!snowball
      && avalanche.totalInterest === snowball.totalInterest
      && avalanche.loans.map(l => l.loanId).join() === snowball.loans.map(l => l.loanId).join();
  });

  protected sameRate = computed(() => new Set((this.plan()?.loans ?? []).map(l => l.annualRatePercentage)).size <= 1);

  protected setExtra = (amount: number): void => this.form.controls.extra.setValue(amount);

  protected headline = computed<string | null>(() => {
    const plan = this.plan();
    const avalanche = this.avalanche();
    const current = this.current();
    if (!plan || !avalanche || !current || plan.loans.length === 0) return null;
    if (!this.hasExtra()) {
      return this.translate.instant('debtPayoff.headlineNoExtra', { month: this.formatMonth(current.debtFreeMonth).toLocaleLowerCase(this.locale()) });
    }
    const snowball = this.snowball()!;
    const best = snowball.totalInterest < avalanche.totalInterest ? snowball : avalanche;
    const text = this.translate.instant('debtPayoff.headline', {
      extra: this.formatCurrency(plan.extra),
      from: this.formatMonth(best.extraFromMonth).toLocaleLowerCase(this.locale()),
      month: this.formatMonth(best.debtFreeMonth).toLocaleLowerCase(this.locale()),
      months: best.monthsSaved,
      amount: this.formatCurrency(best.interestSaved),
    });
    return this.sameResult()
      ? text
      : `${text} ${this.translate.instant('debtPayoff.headlineBest', { strategy: this.translate.instant(STRATEGY_VIEW[best.strategy].title) })}`;
  });

  protected timeline = computed(() => {
    const plan = this.plan();
    const strategy = this.shownStrategyModel();
    const current = this.current();
    if (!plan || !strategy) return [];
    const currentMonthOf = new Map(current?.loans.map(l => [l.loanId, l.payoffMonth]) ?? []);
    return strategy.loans.map((l, index) => ({
      ...l,
      step: index + 1,
      before: currentMonthOf.get(l.loanId) ?? null,
      sooner: (currentMonthOf.get(l.loanId) ?? '') > l.payoffMonth,
    }));
  });

  private reload = effect(() => {
    const value = this.formValue();
    this.store.loadPlan({ extra: this.extra(), currencyId: value.currencyId ?? null });
  });

  // Al llegar el plan, la moneda elegida es la que simuló el API (la de más deuda por defecto)
  private syncCurrency = effect(() => {
    const plan = this.plan();
    if (plan && this.form.controls.currencyId.value !== plan.currencyId) {
      this.form.controls.currencyId.setValue(plan.currencyId, { emitEvent: false });
    }
  });

  constructor() {
    this.currencyStore.loadCurrencies();
    // Desde "Préstamos" se llega con #payoff-plan: la sección está al final de Deudas
    const element = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    if (inject(ActivatedRoute).snapshot.fragment === 'payoff-plan') {
      afterNextRender(() => element.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  protected selectStrategy = (strategy: DebtPayoffStrategy): void => this.selected.set(strategy);
  protected toggleMonths = (): void => this.showAllMonths.update(value => !value);
  protected reloadPlan = (): void => { this.store.loadPlan({ extra: this.extra(), currencyId: this.form.controls.currencyId.value }); };

  protected formatCurrency = (amount: number): string =>
    this.formatterService.formatCurrency(amount, this.plan()?.currencyId ?? 4);

  protected formatRate = (rate: number): string =>
    new Intl.NumberFormat(this.locale(), { maximumFractionDigits: 2 }).format(rate);

  protected formatMonth = (month: string | null): string => {
    if (!month) return '—';
    const [year, monthNumber] = month.split('-').map(Number);
    const label = new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: 'long', year: 'numeric' });
    return label.charAt(0).toLocaleUpperCase(this.locale()) + label.slice(1);
  };
}
