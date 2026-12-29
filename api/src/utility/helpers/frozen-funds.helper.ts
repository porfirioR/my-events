import { FinancialInstitutionType } from '../enums';

// Plata retenida en una entidad intervenida o en quiebra (#316).
// Solo bancos y cooperativas pueden ser intervenidos: efectivo, personas u "otros" no.
const FREEZABLE_INSTITUTION_TYPES: number[] = [FinancialInstitutionType.Bank, FinancialInstitutionType.Cooperative];

export class FrozenFundsHelper {
  static canFreeze(institutionType: number | null | undefined): boolean {
    return institutionType !== null && institutionType !== undefined && FREEZABLE_INSTITUTION_TYPES.includes(institutionType);
  }

  // Retenida a una fecha: desde frozenSince (inclusive) en adelante
  static isFrozenAt(frozenSince: string | null | undefined, date: string): boolean {
    return !!frozenSince && frozenSince <= date;
  }

  // 'YYYY-MM-DD' válida (para la fecha desde la que está retenida)
  static isValidDate(date: string | null | undefined): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
    if (!match) return false;
    const parsed = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
    return parsed.toISOString().slice(0, 10) === date;
  }
}
