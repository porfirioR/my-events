import { AssetValuationMethod } from '../enums';

// Valor de un bien no financiero a una fecha (#308)
export interface AssetValueInput {
  purchaseDate: string; // 'YYYY-MM-DD'
  purchasePrice: number;
  valuationMethod: number;
  currentValue: number | null;
  annualDepreciationPercentage: number | null;
  soldDate: string | null; // 'YYYY-MM-DD'; desde ese día deja de ser del usuario
}

export class AssetValueHelper {
  // El bien es del usuario desde la compra y hasta el día anterior a la venta
  static isOwnedAt(asset: AssetValueInput, date: string): boolean {
    return asset.purchaseDate <= date && (asset.soldDate === null || asset.soldDate > date);
  }

  /**
   * Valor a una fecha ('YYYY-MM-DD'), o null si ese día el bien no era del usuario.
   * - Manual: el valor estimado cargado (no hay historial de valores: vale lo mismo desde la compra)
   * - Depreciación: precio × (1 − %)^(años), contando meses completos desde la compra; nunca negativo
   */
  static valueAt(asset: AssetValueInput, date: string): number | null {
    if (!AssetValueHelper.isOwnedAt(asset, date)) return null;
    if (asset.valuationMethod === AssetValuationMethod.Depreciation) {
      return AssetValueHelper.depreciate(asset.purchasePrice, asset.annualDepreciationPercentage ?? 0, AssetValueHelper.fullMonthsBetween(asset.purchaseDate, date));
    }
    return Math.max(Math.round(Number(asset.currentValue ?? 0)), 0);
  }

  static depreciate(price: number, annualPercentage: number, months: number): number {
    const rate = Math.min(Math.max(annualPercentage, 0), 100) / 100;
    return Math.max(Math.round(Number(price) * Math.pow(1 - rate, Math.max(months, 0) / 12)), 0);
  }

  // Meses completos entre dos fechas 'YYYY-MM-DD' (del 15/3 al 14/4 es 0; al 15/4, 1)
  static fullMonthsBetween(from: string, to: string): number {
    const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
    const [toYear, toMonth, toDay] = to.split('-').map(Number);
    const months = (toYear - fromYear) * 12 + (toMonth - fromMonth) - (toDay < fromDay ? 1 : 0);
    return Math.max(months, 0);
  }
}
