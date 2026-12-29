import { FinancialInstitutionType } from '../enums';
import { FrozenFundsHelper } from './frozen-funds.helper';

describe('FrozenFundsHelper', () => {
  it('permite retener plata en bancos y cooperativas', () => {
    expect(FrozenFundsHelper.canFreeze(FinancialInstitutionType.Bank)).toBe(true);
    expect(FrozenFundsHelper.canFreeze(FinancialInstitutionType.Cooperative)).toBe(true);
  });

  it('no permite efectivo, personas, otros ni sin entidad', () => {
    expect(FrozenFundsHelper.canFreeze(FinancialInstitutionType.Cash)).toBe(false);
    expect(FrozenFundsHelper.canFreeze(FinancialInstitutionType.Person)).toBe(false);
    expect(FrozenFundsHelper.canFreeze(FinancialInstitutionType.Other)).toBe(false);
    expect(FrozenFundsHelper.canFreeze(null)).toBe(false);
    expect(FrozenFundsHelper.canFreeze(undefined)).toBe(false);
  });

  it('está retenida desde su fecha (inclusive) en adelante', () => {
    expect(FrozenFundsHelper.isFrozenAt('2026-12-10', '2026-12-09')).toBe(false);
    expect(FrozenFundsHelper.isFrozenAt('2026-12-10', '2026-12-10')).toBe(true);
    expect(FrozenFundsHelper.isFrozenAt('2026-12-10', '2027-01-01')).toBe(true);
    expect(FrozenFundsHelper.isFrozenAt(null, '2027-01-01')).toBe(false);
  });

  it('valida fechas YYYY-MM-DD reales', () => {
    expect(FrozenFundsHelper.isValidDate('2026-12-29')).toBe(true);
    expect(FrozenFundsHelper.isValidDate('2026-02-30')).toBe(false);
    expect(FrozenFundsHelper.isValidDate('2026-12')).toBe(false);
    expect(FrozenFundsHelper.isValidDate(null)).toBe(false);
  });
});
