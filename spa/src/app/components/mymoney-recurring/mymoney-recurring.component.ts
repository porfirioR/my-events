import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { map, startWith } from 'rxjs';
import { useCurrencyStore, useRecurringExpensesStore } from '../../store';
import { AlertService, FormatterHelperService } from '../../services';
import { LanguageLocales } from '../../constants';
import { HelpTipComponent } from '../help-tip/help-tip.component';
import { TextComponent } from '../inputs/text/text.component';
import { RecurringExpenseApiModel, RecurringExpenseStatus } from '../../models/api/recurring-expenses';

const GUARANI_CURRENCY_ID = 4;

// Gastos recurrentes detectados en MyMoney (#312): lo que se paga todos los meses (suscripciones,
// servicios, gimnasio…). El usuario confirma los suyos, les cambia el nombre o ignora los que no son.
@Component({
  selector: 'app-mymoney-recurring',
  templateUrl: './mymoney-recurring.component.html',
  imports: [NgClass, NgTemplateOutlet, RouterModule, ReactiveFormsModule, TranslateModule, HelpTipComponent, TextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyMoneyRecurringComponent {
  private store = useRecurringExpensesStore();
  private currencyStore = useCurrencyStore();
  private formatterService = inject(FormatterHelperService);
  private alertService = inject(AlertService);
  private translate = inject(TranslateService);

  protected summary = this.store.summary;
  protected pending = this.store.pending;
  protected confirmed = this.store.confirmed;
  protected ignored = this.store.ignored;
  protected isLoading = computed(() => this.store.isLoading() && !this.summary());
  protected isRefreshing = this.store.isLoading;
  protected hasError = computed(() => !!this.store.error() && !this.summary());
  protected showIgnored = signal(false);
  // Gasto al que se le está cambiando el nombre
  protected editingKey = signal<string | null>(null);
  protected savingKey = signal<string | null>(null);

  protected nameForm = new FormGroup({
    name: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
  });

  private language = toSignal(
    this.translate.onLangChange.pipe(map(event => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );
  private locale = computed(() => LanguageLocales[this.language() ?? 'en'] ?? 'en-US');

  // MyMoney guarda las categorías predeterminadas con su clave en inglés (igual que en el import)
  private categoryNames = computed<Record<string, string>>(() => {
    this.language();
    const names = this.translate.instant('myMoneyImport.categoryNames');
    return typeof names === 'object' && names ? names : {};
  });

  protected categoryName = (name: string): string => this.categoryNames()[name] ?? name;

  // Nombre que se muestra: el del usuario, si no el sugerido por la descripción, si no la categoría
  protected displayName = (item: RecurringExpenseApiModel): string =>
    item.name || item.note || this.categoryName(item.categoryName);

  // Los últimos 6 meses con una marca en los que se pagó
  protected monthDots = (item: RecurringExpenseApiModel) => {
    const seen = new Set(item.monthsSeen);
    return (this.summary()?.months ?? []).map(month => ({ month, label: this.formatShortMonth(month), paid: seen.has(month) }));
  };

  protected lastImported = computed(() => {
    const date = this.summary()?.lastImportedDate;
    if (!date) return null;
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(this.locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  });

  constructor() {
    this.currencyStore.loadCurrencies();
    this.store.load();
  }

  protected reload = (): void => { this.store.load(); };

  protected confirm = (item: RecurringExpenseApiModel): void => this.save(item, 'confirmed', item.name);
  protected ignore = (item: RecurringExpenseApiModel): void => this.save(item, 'ignored', item.name);
  protected restore = (item: RecurringExpenseApiModel): void => this.save(item, 'pending', item.name);

  protected startRename = (item: RecurringExpenseApiModel): void => {
    this.nameForm.reset({ name: this.displayName(item) });
    this.editingKey.set(item.key);
  };

  protected cancelRename = (): void => this.editingKey.set(null);

  // Guardar el nombre no cambia si está confirmado o no; vacío o igual al sugerido = volver al sugerido
  protected saveRename = (item: RecurringExpenseApiModel): void => {
    if (this.nameForm.invalid) return;
    const name = this.nameForm.controls.name.value.trim();
    const suggested = item.note || this.categoryName(item.categoryName);
    this.save(item, item.status, name && name !== suggested ? name : null, () => this.editingKey.set(null));
  };

  private save = (item: RecurringExpenseApiModel, status: RecurringExpenseStatus, name: string | null, done?: () => void): void => {
    this.savingKey.set(item.key);
    this.store.save({ key: item.key, status, name }).subscribe({
      next: () => {
        this.savingKey.set(null);
        done?.();
      },
      error: () => {
        this.savingKey.set(null);
        this.alertService.showError(this.translate.instant('myMoneyRecurring.saveError'));
      },
    });
  };

  protected formatCurrency = (amount: number): string =>
    this.formatterService.formatCurrency(amount, this.summary()?.currencyId ?? GUARANI_CURRENCY_ID);

  protected formatMonth = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: 'long' });
  };

  private formatShortMonth = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    const label = new Date(year, monthNumber - 1, 1).toLocaleDateString(this.locale(), { month: 'short' }).replace('.', '');
    return label.charAt(0).toLocaleUpperCase(this.locale()) + label.slice(1);
  };
}
