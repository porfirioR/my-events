import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, effect, computed, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { preventUnsavedUnload } from '../../guards/prevent-unsaved-unload';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TextComponent } from '../inputs/text/text.component';
import { SelectInputComponent } from '../inputs/select-input/select-input.component';
import { TextAreaInputComponent } from '../inputs/text-area-input/text-area-input.component';
import { CheckBoxInputComponent } from '../inputs/check-box-input/check-box-input.component';
import { DateInputComponent } from '../inputs/date-input/date-input.component';
import { AlertService, FormatterHelperService } from '../../services';
import { useAssetsStore } from '../../store/assets.store';
import { useCurrencyStore } from '../../store/currency.store';
import { localToday } from '../../store/local-today';
import { KeyValueViewModel } from '../../models/view/key-value-view-model';
import { AssetType, AssetTypeLabels, AssetValuationMethod, AssetValuationMethodLabels, Configurations } from '../../models/enums';
import { SaveAssetApiRequest } from '../../models/api/assets';

const GUARANI_CURRENCY_ID = 4;
// Sugerencia para un vehículo: pierde valor más rápido que un inmueble
const DEFAULT_DEPRECIATION: Record<AssetType, number> = {
  [AssetType.Vehicle]: 10,
  [AssetType.RealEstate]: 0,
  [AssetType.Other]: 10,
};

interface AssetFormGroup {
  id: FormControl<number | null>;
  name: FormControl<string | null>;
  assetType: FormControl<number | null>;
  currencyId: FormControl<number | null>;
  purchaseDate: FormControl<string | null>;
  purchasePrice: FormControl<number | null>;
  valuationMethod: FormControl<number | null>;
  currentValue: FormControl<number | null>;
  annualDepreciationPercentage: FormControl<number | null>;
  isSold: FormControl<boolean>;
  soldDate: FormControl<string | null>;
  salePrice: FormControl<number | null>;
  notes: FormControl<string | null>;
}

// Meses completos entre dos fechas 'YYYY-MM-DD' (igual que la api: el mes cuenta cuando llega el mismo día)
const fullMonthsBetween = (from: string, to: string): number => {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
};

@Component({
  selector: 'app-upsert-asset',
  templateUrl: './upsert-asset.component.html',
  styleUrls: ['./upsert-asset.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, RouterModule, ReactiveFormsModule, TranslateModule,
    TextComponent, SelectInputComponent, TextAreaInputComponent, CheckBoxInputComponent, DateInputComponent,
  ],
})
export class UpsertAssetComponent implements OnInit {
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);
  private alertService = inject(AlertService);
  private formatterService = inject(FormatterHelperService);
  private translate = inject(TranslateService);
  private assetsStore = useAssetsStore();
  private currencyStore = useCurrencyStore();

  protected isEditMode = false;
  protected saving = signal(false);
  public ignorePreventUnsavedChanges = false;
  private assetId = signal<number | null>(null);
  private isLoaded = false;
  protected valuationMethod = AssetValuationMethod;

  protected currencyList: KeyValueViewModel[] = [];

  private translations = toSignal(
    this.translate.stream([...Object.values(AssetTypeLabels), ...Object.values(AssetValuationMethodLabels)]),
    { initialValue: {} as Record<string, string> }
  );

  protected typeList = computed(() => {
    const t = this.translations();
    return [AssetType.Vehicle, AssetType.RealEstate, AssetType.Other].map(type =>
      new KeyValueViewModel(type, t[AssetTypeLabels[type]] ?? AssetTypeLabels[type], '')
    );
  });

  protected methodList = computed(() => {
    const t = this.translations();
    return [AssetValuationMethod.Depreciation, AssetValuationMethod.Manual].map(method =>
      new KeyValueViewModel(method, t[AssetValuationMethodLabels[method]] ?? AssetValuationMethodLabels[method], '')
    );
  });

  public formGroup = new FormGroup<AssetFormGroup>({
    id: new FormControl(null),
    name: new FormControl(null, [Validators.required, Validators.maxLength(100)]),
    assetType: new FormControl(AssetType.Vehicle, [Validators.required]),
    currencyId: new FormControl(GUARANI_CURRENCY_ID, [Validators.required]),
    purchaseDate: new FormControl(null, [Validators.required]),
    purchasePrice: new FormControl(null, [Validators.required, Validators.min(1)]),
    valuationMethod: new FormControl(AssetValuationMethod.Depreciation, [Validators.required]),
    currentValue: new FormControl(null),
    annualDepreciationPercentage: new FormControl(DEFAULT_DEPRECIATION[AssetType.Vehicle], [Validators.required, Validators.min(0), Validators.max(100)]),
    isSold: new FormControl(false, { nonNullable: true }),
    soldDate: new FormControl(null),
    salePrice: new FormControl(null),
    notes: new FormControl(null),
  });
  // Valores del formulario como signal para la vista previa
  private formValue = toSignal(this.formGroup.valueChanges, { initialValue: this.formGroup.getRawValue() });

  constructor() {
    preventUnsavedUnload(this);

    this.formGroup.controls.valuationMethod.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(method => this.applyMethodValidators(+(method ?? 0)));
    this.formGroup.controls.isSold.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(isSold => this.applySoldValidators(isSold));
    // Al cambiar el tipo en un bien nuevo se sugiere el % de depreciación (un inmueble no se deprecia)
    this.formGroup.controls.assetType.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(type => {
        const control = this.formGroup.controls.annualDepreciationPercentage;
        if (this.isEditMode || control.dirty) return;
        control.setValue(DEFAULT_DEPRECIATION[+(type ?? 0) as AssetType] ?? 0);
      });

    effect(() => {
      const currencies = this.currencyStore.getAllCurrencies();
      if (currencies.length > 0) {
        this.currencyList = this.formatterService.convertToList(currencies, Configurations.Currencies);
      }
    });

    // Edición: carga el bien cuando llega del store (una sola vez, para no pisar lo que se edita)
    effect(() => {
      const id = this.assetId();
      const asset = id ? this.assetsStore.assetsById().get(id) : undefined;
      if (!asset || this.isLoaded) return;
      this.isLoaded = true;
      this.formGroup.patchValue({
        id: asset.id,
        name: asset.name,
        assetType: asset.assetType,
        currencyId: asset.currencyId,
        purchaseDate: asset.purchaseDate,
        purchasePrice: asset.purchasePrice,
        valuationMethod: asset.valuationMethod,
        currentValue: asset.currentValue,
        annualDepreciationPercentage: asset.annualDepreciationPercentage,
        isSold: !!asset.soldDate,
        soldDate: asset.soldDate,
        salePrice: asset.salePrice,
        notes: asset.notes,
      });
    });
  }

  ngOnInit(): void {
    const id = this.activatedRoute.snapshot.params['id'];
    if (id) {
      this.isEditMode = true;
      this.assetId.set(+id);
    }
    this.assetsStore.loadAssets();
    this.currencyStore.loadCurrencies();
  }

  protected method = computed(() => +(this.formValue().valuationMethod ?? 0));
  protected isSold = computed(() => !!this.formValue().isSold);

  // Vista previa: cuánto suma hoy al patrimonio con lo que está cargado (misma fórmula que la api)
  protected preview = computed(() => {
    const v = this.formGroup.getRawValue();
    this.formValue();
    const price = +(v.purchasePrice ?? 0);
    const currencyId = +(v.currencyId ?? GUARANI_CURRENCY_ID);
    if (!v.purchaseDate || price <= 0) return null;
    const today = localToday();
    if (v.isSold) {
      if (!v.soldDate || v.salePrice === null || v.salePrice === undefined || `${v.salePrice}` === '') return null;
      return { sold: true, value: 0, change: +v.salePrice - price, currencyId, years: 0 };
    }
    let value: number;
    if (+(v.valuationMethod ?? 0) === AssetValuationMethod.Manual) {
      if (v.currentValue === null || `${v.currentValue}` === '') return null;
      value = +v.currentValue;
    } else {
      const rate = +(v.annualDepreciationPercentage ?? 0) / 100;
      value = Math.max(0, Math.round(price * Math.pow(1 - rate, fullMonthsBetween(v.purchaseDate, today) / 12)));
    }
    return { sold: false, value, change: value - price, currencyId, years: Math.floor(fullMonthsBetween(v.purchaseDate, today) / 12) };
  });

  protected formatCurrency = this.formatterService.formatCurrency;
  protected formatChange = (amount: number, currencyId: number): string =>
    `${amount > 0 ? '+' : ''}${this.formatCurrency(amount, currencyId)}`;

  private applyMethodValidators(method: number): void {
    const { currentValue, annualDepreciationPercentage } = this.formGroup.controls;
    if (method === AssetValuationMethod.Manual) {
      currentValue.setValidators([Validators.required, Validators.min(0)]);
      annualDepreciationPercentage.clearValidators();
    } else {
      currentValue.clearValidators();
      annualDepreciationPercentage.setValidators([Validators.required, Validators.min(0), Validators.max(100)]);
    }
    currentValue.updateValueAndValidity({ emitEvent: false });
    annualDepreciationPercentage.updateValueAndValidity({ emitEvent: false });
  }

  private applySoldValidators(isSold: boolean): void {
    const { soldDate, salePrice } = this.formGroup.controls;
    if (isSold) {
      soldDate.setValidators([Validators.required]);
      salePrice.setValidators([Validators.required, Validators.min(0)]);
      if (!soldDate.value) soldDate.setValue(localToday());
    } else {
      soldDate.clearValidators();
      salePrice.clearValidators();
    }
    soldDate.updateValueAndValidity({ emitEvent: false });
    salePrice.updateValueAndValidity({ emitEvent: false });
  }

  // La venta no puede ser antes de la compra (la api también lo valida)
  protected saleBeforePurchase = computed(() => {
    const v = this.formValue();
    return !!v.isSold && !!v.soldDate && !!v.purchaseDate && v.soldDate < v.purchaseDate;
  });

  protected save = (event?: Event): void => {
    event?.preventDefault();
    if (this.formGroup.invalid || this.saleBeforePurchase()) { this.formGroup.markAllAsTouched(); return; }
    this.saving.set(true);
    const v = this.formGroup.getRawValue();
    this.formGroup.disable({ emitEvent: false });

    // app-text devuelve string: convertir antes de enviar; el campo del otro método va en null
    const isManual = +v.valuationMethod! === AssetValuationMethod.Manual;
    const request = new SaveAssetApiRequest(
      +v.currencyId!,
      v.name!.trim(),
      +v.assetType!,
      v.purchaseDate!,
      Math.round(+v.purchasePrice!),
      +v.valuationMethod!,
      isManual ? Math.round(+v.currentValue!) : null,
      isManual ? null : +v.annualDepreciationPercentage!,
      v.isSold ? v.soldDate : null,
      v.isSold ? Math.round(+v.salePrice!) : null,
      v.notes || null,
    );
    const request$ = this.isEditMode
      ? this.assetsStore.updateAsset(v.id!, request)
      : this.assetsStore.createAsset(request);
    const messagePrefix = this.isEditMode ? 'upsertAsset.updated' : 'upsertAsset.created';

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.ignorePreventUnsavedChanges = true;
        this.alertService.showSuccess(this.translate.instant(`${messagePrefix}Success`));
        this.exit();
      },
      error: (e) => {
        this.formGroup.enable({ emitEvent: false });
        this.saving.set(false);
        this.alertService.showError(this.translate.instant(`${messagePrefix}Error`));
        throw e;
      },
    });
  };

  protected cancel = (): void => { this.exit(); };
  protected exit = (): void => { this.router.navigate(['/assets']); };
}
