import { BadRequestException } from '@nestjs/common';
import { AssetManagerService } from './asset-manager.service';
import { AssetAccessModel, IAssetAccessService, SaveAssetAccessRequest } from '../../access/contract/assets';
import { SaveAssetRequest } from '../models/assets';
import { AssetType, AssetValuationMethod } from '../../utility/enums';

const TODAY = '2027-01-15';

const request = (overrides: Partial<SaveAssetRequest> = {}): SaveAssetRequest => ({
  id: null,
  userId: 10,
  currencyId: 4,
  name: '  Auto  ',
  assetType: AssetType.Vehicle,
  purchaseDate: '2026-01-15',
  purchasePrice: 100_000_000,
  valuationMethod: AssetValuationMethod.Depreciation,
  currentValue: 95_000_000,
  annualDepreciationPercentage: 10,
  soldDate: null,
  salePrice: 70_000_000,
  notes: ' ',
  ...overrides,
});

const fromRequest = (r: SaveAssetAccessRequest, id = 1): AssetAccessModel =>
  new AssetAccessModel(
    r.id ?? id, r.userId, r.currencyId, r.name, r.assetType, r.purchaseDate, r.purchasePrice, r.valuationMethod,
    r.currentValue, r.annualDepreciationPercentage, r.soldDate, r.salePrice, r.notes,
  );

describe('AssetManagerService', () => {
  let access: jest.Mocked<IAssetAccessService>;
  let service: AssetManagerService;

  beforeEach(() => {
    access = {
      create: jest.fn(async r => fromRequest(r)),
      update: jest.fn(async r => fromRequest(r)),
      getById: jest.fn(),
      getAll: jest.fn(),
      delete: jest.fn(),
    };
    service = new AssetManagerService(access);
  });

  it('keeps only the value field of the chosen method and trims texts', async () => {
    const result = await service.create(request(), TODAY);
    const saved = access.create.mock.calls[0][0];
    expect(saved.name).toBe('Auto');
    expect(saved.notes).toBeNull();
    expect(saved.currentValue).toBeNull();
    expect(saved.annualDepreciationPercentage).toBe(10);
    // sin venta no se guarda el precio de venta
    expect(saved.salePrice).toBeNull();
    expect(result.value).toBe(90_000_000);
    expect(result.valueChange).toBe(-10_000_000);
  });

  it('uses the estimated value with the manual method', async () => {
    const result = await service.create(request({ valuationMethod: AssetValuationMethod.Manual, assetType: AssetType.RealEstate }), TODAY);
    expect(access.create.mock.calls[0][0].annualDepreciationPercentage).toBeNull();
    expect(result.value).toBe(95_000_000);
  });

  it('a sold asset is worth 0 today and compares the sale price with the purchase', async () => {
    const result = await service.create(request({ soldDate: '2026-12-01' }), TODAY);
    expect(result.value).toBe(0);
    expect(result.valueChange).toBe(-30_000_000);
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['an unknown type', { assetType: 9 }],
    ['an unknown method', { valuationMethod: 7 }],
    ['a zero purchase price', { purchasePrice: 0 }],
    ['a decimal purchase price', { purchasePrice: 10.5 }],
    ['an invalid purchase date', { purchaseDate: '2026-13-01' }],
    ['a depreciation over 100 %', { annualDepreciationPercentage: 120 }],
    ['a missing depreciation', { annualDepreciationPercentage: null }],
    ['a manual method without value', { valuationMethod: AssetValuationMethod.Manual, currentValue: null }],
    ['a sale before the purchase', { soldDate: '2025-12-31' }],
  ])('rejects %s', async (_label, overrides) => {
    await expect(service.create(request(overrides as Partial<SaveAssetRequest>), TODAY)).rejects.toBeInstanceOf(BadRequestException);
    expect(access.create).not.toHaveBeenCalled();
  });

  it('requires the id to update', async () => {
    await expect(service.update(request(), TODAY)).rejects.toBeInstanceOf(BadRequestException);
  });
});
