import { AssetValuationMethod } from '../enums';
import { AssetValueHelper, AssetValueInput } from './asset-value.helper';

const car = (overrides: Partial<AssetValueInput> = {}): AssetValueInput => ({
  purchaseDate: '2026-01-15',
  purchasePrice: 100_000_000,
  valuationMethod: AssetValuationMethod.Depreciation,
  currentValue: null,
  annualDepreciationPercentage: 10,
  soldDate: null,
  ...overrides,
});

describe('AssetValueHelper', () => {
  describe('fullMonthsBetween', () => {
    it('counts only complete months', () => {
      expect(AssetValueHelper.fullMonthsBetween('2026-03-15', '2026-04-14')).toBe(0);
      expect(AssetValueHelper.fullMonthsBetween('2026-03-15', '2026-04-15')).toBe(1);
      expect(AssetValueHelper.fullMonthsBetween('2026-01-31', '2027-01-31')).toBe(12);
    });

    it('never goes below zero', () => {
      expect(AssetValueHelper.fullMonthsBetween('2026-05-01', '2026-01-01')).toBe(0);
    });
  });

  describe('valueAt with depreciation', () => {
    it('is the purchase price on the purchase day', () => {
      expect(AssetValueHelper.valueAt(car(), '2026-01-15')).toBe(100_000_000);
    });

    it('loses the annual percentage after a year', () => {
      expect(AssetValueHelper.valueAt(car(), '2027-01-15')).toBe(90_000_000);
    });

    it('compounds over the years and uses fractions of a year', () => {
      expect(AssetValueHelper.valueAt(car(), '2028-01-15')).toBe(81_000_000);
      // 6 meses: 100 M × 0,9^0,5
      expect(AssetValueHelper.valueAt(car(), '2026-07-15')).toBe(Math.round(100_000_000 * Math.sqrt(0.9)));
    });

    it('reaches zero with 100 % and never goes negative', () => {
      expect(AssetValueHelper.valueAt(car({ annualDepreciationPercentage: 100 }), '2027-01-15')).toBe(0);
      expect(AssetValueHelper.depreciate(1000, 150, 24)).toBe(0);
    });

    it('keeps the price with 0 %', () => {
      expect(AssetValueHelper.valueAt(car({ annualDepreciationPercentage: 0 }), '2030-01-15')).toBe(100_000_000);
    });
  });

  describe('valueAt with a manual value', () => {
    const house = car({ valuationMethod: AssetValuationMethod.Manual, currentValue: 350_000_000, annualDepreciationPercentage: null });

    it('uses the estimated value', () => {
      expect(AssetValueHelper.valueAt(house, '2026-12-31')).toBe(350_000_000);
    });
  });

  describe('ownership', () => {
    it('is not counted before the purchase', () => {
      expect(AssetValueHelper.valueAt(car(), '2026-01-14')).toBeNull();
    });

    it('stops counting on the sale day', () => {
      const sold = car({ soldDate: '2026-06-10' });
      expect(AssetValueHelper.valueAt(sold, '2026-06-09')).not.toBeNull();
      expect(AssetValueHelper.valueAt(sold, '2026-06-10')).toBeNull();
    });
  });
});
