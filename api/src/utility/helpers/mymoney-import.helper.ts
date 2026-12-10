import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../enums';
import { MyMoneyCategoryMappingHelper } from './mymoney-category-mapping.helper';
import { MyMoneyExport, MyMoneyMovement } from './mymoney-export.helper';

// Importación idempotente de movimientos de MyMoney (#232). Todo lo que decide qué guardar está acá,
// sin base de datos, para poder probarlo.

// Lo que ya está guardado de un movimiento importado
export interface ImportedMovementSnapshot {
  id: number;
  externalId: string;
  categoryExternalId: string;
  date: string;
  movementType: MyMoneyMovementTypeEnum;
  amount: number;
  note: string;
}

export interface ImportedMovementValues {
  externalId: string;
  categoryExternalId: string;
  date: string;
  movementType: MyMoneyMovementTypeEnum;
  amount: number;
  note: string;
}

// Movimiento que MyMoney borró y volvió a crear con otro id (#286): se actualiza la fila existente con el
// id nuevo en lugar de borrarla y crear otra, así no se pierde su conciliación
export interface ImportedMovementRematch {
  id: number;
  previousExternalId: string;
  values: ImportedMovementValues;
}

export interface MyMoneyImportPlan {
  toCreate: ImportedMovementValues[];
  toUpdate: ImportedMovementValues[];
  toRematch: ImportedMovementRematch[];
  // Ids (de my-events) de lo importado dentro del rango que ya no viene en el archivo
  toDelete: number[];
  unchanged: number;
  // Rendimientos de ahorros: no se guardan (quedan en el ahorro y llegan con el retiro)
  skippedYields: number;
}

// Clasificación de una categoría de MyMoney, tal como está en el mapeo (#231)
export interface CategoryClassification {
  categoryExternalId: string;
  kind: MyMoneyCategoryKind;
  needsReview: boolean;
}

export interface KindTotal {
  count: number;
  amount: number;
}

export interface MyMoneySavingTotals {
  deposit: KindTotal;
  withdrawal: KindTotal;
  yield: KindTotal;
}

export interface MyMoneyImportClassificationSummary {
  consumption: KindTotal;
  // Incluye los aportes y retiros de ahorros (v2)
  transfer: KindTotal;
  income: KindTotal;
  refund: KindTotal;
  // Categoría nueva sin revisar (o sin mapeo): no se suma en ningún grupo hasta clasificarla
  unclassified: KindTotal;
  // Movimientos de ahorro por dirección; los rendimientos solo se cuentan acá
  saving: MyMoneySavingTotals;
}

// La nota se guarda con el mismo largo que la columna
export const IMPORTED_NOTE_MAX_LENGTH = 500;
// Un movimiento recreado en MyMoney puede haber cambiado de fecha (p. ej. del 1/11 al 1/12)
const REMATCH_MAX_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;

const emptyTotal = (): KindTotal => ({ count: 0, amount: 0 });

export class MyMoneyImportHelper {
  // Un aporte a un ahorro se guarda como gasto y un retiro como ingreso: es lo que eran en v1 (gasto
  // "Saving", ingreso "Ahorros") y así la conciliación y el flujo de caja siguen igual.
  // Un rendimiento no se guarda: devuelve null.
  static toValues(movement: MyMoneyMovement): ImportedMovementValues | null {
    if (movement.type === 'saving' && movement.direction === 'yield') return null;
    const isIncome = movement.type === 'income' || (movement.type === 'saving' && movement.direction === 'withdrawal');
    return {
      externalId: movement.id,
      categoryExternalId: movement.categoryId,
      date: movement.date,
      movementType: isIncome ? MyMoneyMovementTypeEnum.Income : MyMoneyMovementTypeEnum.Expense,
      amount: movement.amount,
      note: movement.memorandum.slice(0, IMPORTED_NOTE_MAX_LENGTH),
    };
  }

  // - Viene en el archivo y no estaba: se crea.
  // - Viene y estaba (por id de MyMoney, aunque se haya movido de fecha o de categoría): se actualiza
  //   si cambió algo. La fila es la misma, así que su conciliación queda.
  // - Estaba importado con fecha dentro del rango del archivo y no viene: se borró en MyMoney.
  //   Lo que está fuera del rango no se toca, así importar un mes no borra el resto.
  // - Salvo que sea el mismo movimiento recreado con otro id (ver findRematches).
  static plan(existing: ImportedMovementSnapshot[], data: Pick<MyMoneyExport, 'from' | 'to' | 'movements'>): MyMoneyImportPlan {
    const byExternalId = new Map(existing.map(movement => [movement.externalId, movement]));
    const incomingIds = new Set<string>();
    let toCreate: ImportedMovementValues[] = [];
    const toUpdate: ImportedMovementValues[] = [];
    let unchanged = 0;
    let skippedYields = 0;

    data.movements.forEach(movement => {
      const values = this.toValues(movement);
      if (!values) {
        skippedYields++;
        return;
      }
      incomingIds.add(values.externalId);
      const current = byExternalId.get(values.externalId);
      if (!current) {
        toCreate.push(values);
      } else if (this.hasChanges(current, values)) {
        toUpdate.push(values);
      } else {
        unchanged++;
      }
    });

    let missing = existing.filter(movement => movement.date >= data.from && movement.date <= data.to && !incomingIds.has(movement.externalId));
    const toRematch = this.findRematches(missing, toCreate);
    const rematchedIds = new Set(toRematch.map(r => r.id));
    const rematchedExternalIds = new Set(toRematch.map(r => r.values.externalId));
    missing = missing.filter(movement => !rematchedIds.has(movement.id));
    toCreate = toCreate.filter(values => !rematchedExternalIds.has(values.externalId));

    return { toCreate, toUpdate, toRematch, toDelete: missing.map(movement => movement.id), unchanged, skippedYields };
  }

  // Un movimiento que ya no viene y uno nuevo son el mismo si tienen el mismo tipo, monto y nota (sin
  // distinguir mayúsculas ni espacios) y están a menos de 31 días. Solo se toma cuando el par es único
  // en los dos sentidos: ante la duda se borra y se crea, como antes.
  static findRematches(missing: ImportedMovementSnapshot[], created: ImportedMovementValues[]): ImportedMovementRematch[] {
    const same = (old: ImportedMovementSnapshot, values: ImportedMovementValues): boolean =>
      old.movementType === values.movementType
      && old.amount === values.amount
      && MyMoneyCategoryMappingHelper.normalizeText(old.note) === MyMoneyCategoryMappingHelper.normalizeText(values.note)
      && Math.abs(this.time(old.date) - this.time(values.date)) <= REMATCH_MAX_DAYS * DAY_MS;

    const result: ImportedMovementRematch[] = [];
    missing.forEach(old => {
      const candidates = created.filter(values => same(old, values));
      if (candidates.length !== 1) return;
      const values = candidates[0];
      if (missing.filter(other => same(other, values)).length !== 1) return;
      result.push({ id: old.id, previousExternalId: old.externalId, values });
    });
    return result;
  }

  // Totales del archivo según el mapeo de categorías: lo que el resumen muestra como consumo,
  // transferencias, ingresos, reembolsos y sin clasificar, más los ahorros por dirección
  static classify(movements: MyMoneyMovement[], classifications: CategoryClassification[]): MyMoneyImportClassificationSummary {
    const byCategory = new Map(classifications.map(c => [c.categoryExternalId, c]));
    const summary: MyMoneyImportClassificationSummary = {
      consumption: emptyTotal(),
      transfer: emptyTotal(),
      income: emptyTotal(),
      refund: emptyTotal(),
      unclassified: emptyTotal(),
      saving: { deposit: emptyTotal(), withdrawal: emptyTotal(), yield: emptyTotal() },
    };

    movements.forEach(movement => {
      if (movement.type === 'saving') {
        const savingTotal = summary.saving[movement.direction ?? 'deposit'];
        savingTotal.count++;
        savingTotal.amount += movement.amount;
        // El rendimiento no se guarda: no entra en ningún grupo
        if (movement.direction === 'yield') return;
      }

      const classification = byCategory.get(movement.categoryId);
      const total = !classification || classification.needsReview
        ? summary.unclassified
        : this.totalFor(summary, classification.kind);
      total.count++;
      total.amount += movement.amount;
    });

    return summary;
  }

  private static totalFor(summary: MyMoneyImportClassificationSummary, kind: MyMoneyCategoryKind): KindTotal {
    switch (kind) {
      case MyMoneyCategoryKind.Consumption: return summary.consumption;
      case MyMoneyCategoryKind.Transfer: return summary.transfer;
      case MyMoneyCategoryKind.Income: return summary.income;
      case MyMoneyCategoryKind.Refund: return summary.refund;
      default: return summary.unclassified;
    }
  }

  private static hasChanges(current: ImportedMovementSnapshot, values: ImportedMovementValues): boolean {
    return current.categoryExternalId !== values.categoryExternalId
      || current.date !== values.date
      || current.movementType !== values.movementType
      || current.amount !== values.amount
      || current.note !== values.note;
  }

  private static time(date: string): number {
    const [year, month, day] = date.slice(0, 10).split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  }
}
