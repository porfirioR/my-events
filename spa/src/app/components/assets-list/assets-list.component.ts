import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { useAssetsStore, useCurrencyStore } from '../../store';
import { AlertService, FormatterHelperService } from '../../services';
import { AssetApiModel } from '../../models/api/assets';
import { AssetType, AssetTypeIcons, AssetTypeLabels, AssetValuationMethod } from '../../models/enums';
import { ConfirmDialogComponent, ConfirmDialogResult } from '../confirm-dialog/confirm-dialog.component';
import { LanguageLocales } from '../../constants';

// Bienes no financieros (#308): vehículos, inmuebles y otros que suman al patrimonio como "no líquido"
@Component({
  selector: 'app-assets-list',
  templateUrl: './assets-list.component.html',
  styleUrls: ['./assets-list.component.css'],
  imports: [CommonModule, RouterModule, TranslateModule, ConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetsListComponent implements OnInit {
  @ViewChild(ConfirmDialogComponent) confirmDialog!: ConfirmDialogComponent;
  private pendingCallback: ((result: ConfirmDialogResult) => void) | null = null;

  private router = inject(Router);
  private alertService = inject(AlertService);
  private formatterService = inject(FormatterHelperService);
  private translate = inject(TranslateService);

  private assetsStore = useAssetsStore();
  private currencyStore = useCurrencyStore();

  protected isLoading = this.assetsStore.needsLoadingAssets;
  protected valuationMethod = AssetValuationMethod;
  // true = los que tengo, false = vendidos, null = todos
  protected filterOwned = signal<boolean | null>(true);

  protected assets = computed(() => {
    const owned = this.filterOwned();
    return this.assetsStore.sortedAssets().filter(a => owned === null || !a.soldDate === owned);
  });

  protected hasSold = computed(() => this.assetsStore.assets().some(a => !!a.soldDate));

  // Lo que valen hoy los bienes que sigo teniendo, por moneda (no se suman monedas distintas)
  protected totalsByCurrency = computed(() => {
    const totals = new Map<number, number>();
    this.assetsStore.assets().forEach(asset => {
      if (asset.soldDate) return;
      totals.set(asset.currencyId, (totals.get(asset.currencyId) ?? 0) + asset.value);
    });
    return [...totals.entries()].map(([currencyId, total]) => ({ currencyId, total }));
  });

  ngOnInit(): void {
    this.assetsStore.loadAssets();
    this.currencyStore.loadCurrencies();
  }

  protected setOwnedFilter(owned: boolean | null): void {
    this.filterOwned.set(owned);
  }

  protected create(): void {
    this.router.navigate(['/assets/create']);
  }

  protected editAsset(asset: AssetApiModel): void {
    this.router.navigate(['/assets', asset.id, 'edit']);
  }

  protected onConfirmResult(result: ConfirmDialogResult): void {
    this.pendingCallback?.(result);
    this.pendingCallback = null;
  }

  protected deleteAsset(asset: AssetApiModel): void {
    this.pendingCallback = (result) => {
      if (result.confirmed) {
        this.assetsStore.deleteAsset(asset.id);
        this.alertService.showSuccess(this.translate.instant('assets.deletedSuccess'));
      }
    };
    this.confirmDialog.open({
      title: this.translate.instant('assets.deleteTitle'),
      message: this.translate.instant('assets.deleteMessage', { name: asset.name }),
      type: 'warning',
    });
  }

  protected getTypeLabel = (type: number): string => AssetTypeLabels[type as AssetType] ?? '';
  protected getTypeIcon = (type: number): string => AssetTypeIcons[type as AssetType] ?? 'fa-box';

  protected getCurrencyName = (currencyId: number): string =>
    this.currencyStore.getCurrencyById()(currencyId)?.name ?? '';

  protected formatCurrency = this.formatterService.formatCurrency;

  // Cambio con signo: "+1.000.000" / "-1.000.000"
  protected formatChange = (amount: number, currencyId: number): string =>
    `${amount > 0 ? '+' : ''}${this.formatCurrency(amount, currencyId)}`;

  // 'YYYY-MM-DD' → "15 mar 2025"
  protected formatDate = (date: string): string => {
    const [year, month, day] = date.split('-').map(Number);
    const locale = LanguageLocales[this.translate.getCurrentLang()] ?? 'en-US';
    return new Date(year, month - 1, day).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  };
}
