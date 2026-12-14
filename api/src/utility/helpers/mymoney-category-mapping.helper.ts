import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../enums';
import { MyMoneyCategory, MyMoneyMovement, MyMoneyMovementType } from './mymoney-export.helper';

// Clasificación de las categorías de MyMoney (#231). Las reglas por defecto usan el nombre con el que
// MyMoney guarda la categoría (clave en inglés para las predeterminadas, el texto del usuario para las propias).

export interface MyMoneyClassification {
  kind: MyMoneyCategoryKind;
  isEssential: boolean;
  isExtraordinary: boolean;
}

export interface MyMoneyMappingTarget {
  accountId: number | null;
  savingsGoalId: number | null;
  loanId: number | null;
}

// Lo que ya está guardado de una categoría, para comparar contra el export. La clasificación hace falta
// solo para heredarla a una categoría nueva (#286); sin ella no se hereda.
export interface MyMoneyExistingMapping {
  id: number;
  categoryExternalId: string;
  categoryName: string;
  movementType?: number;
  kind?: number;
  isEssential?: boolean;
  isExtraordinary?: boolean;
  target?: MyMoneyMappingTarget;
  needsReview?: boolean;
}

export interface MyMoneyNewMapping extends MyMoneyClassification {
  categoryExternalId: string;
  categoryName: string;
  movementType: MyMoneyMovementTypeEnum;
  needsReview: boolean;
  target: MyMoneyMappingTarget;
  // Nombres de las categorías de las que se copió el mapeo (vacío = default)
  inheritedFrom: string[];
}

export interface MyMoneyRename {
  id: number;
  categoryName: string;
}

export interface MyMoneySyncPlan {
  toCreate: MyMoneyNewMapping[];
  toRename: MyMoneyRename[];
}

// Los ahorros son un tipo aparte (siempre transferencia). Entre gastos e ingresos, lo que solo mueve plata
// es pagar o cobrar un préstamo ("Loan payments" es la categoría de sistema; "Loans" la de antes)
const EXPENSE_TRANSFERS = ['loans', 'loan payments'];
const INCOME_TRANSFERS = ['loans'];
const INCOME_REFUNDS = ['refunds'];
// Ingresos que no llegan todos los meses
const INCOME_EXTRAORDINARY = ['awards', 'bonus', 'christmas bonus', 'gifts received'];
const ESSENTIAL_EXPENSES = [
  'health', 'car', 'gas', 'house', 'food', 'super', 'dentist', 'tax', 'pets', 'telephone',
  // Categorías de sistema
  'supermarket', 'fuel', 'utilities', 'personal care', 'insurance', 'children', 'pharmacy', 'rent',
];

const EXPENSE_KINDS = [MyMoneyCategoryKind.Consumption, MyMoneyCategoryKind.Transfer];
const INCOME_KINDS = [MyMoneyCategoryKind.Income, MyMoneyCategoryKind.Transfer, MyMoneyCategoryKind.Refund];
// Un ahorro siempre es plata que cambia de lugar: lo único que se elige es a qué ahorro va
const SAVING_KINDS = [MyMoneyCategoryKind.Transfer];
const NO_TARGET: MyMoneyMappingTarget = { accountId: null, savingsGoalId: null, loanId: null };
// Una categoría nueva hereda el mapeo de la anterior que tenía al menos esta parte de sus movimientos:
// "Loan payments" recibió 80 de "Loans" y 1 de "Saving" (un movimiento mal cargado no tiene que impedirlo)
const DOMINANT_SHARE = 0.9;

export class MyMoneyCategoryMappingHelper {
  static toMovementType(type: MyMoneyMovementType): MyMoneyMovementTypeEnum {
    switch (type) {
      case 'income': return MyMoneyMovementTypeEnum.Income;
      case 'saving': return MyMoneyMovementTypeEnum.Saving;
      default: return MyMoneyMovementTypeEnum.Expense;
    }
  }

  static allowedKinds(movementType: MyMoneyMovementTypeEnum): MyMoneyCategoryKind[] {
    switch (movementType) {
      case MyMoneyMovementTypeEnum.Income: return INCOME_KINDS;
      case MyMoneyMovementTypeEnum.Saving: return SAVING_KINDS;
      default: return EXPENSE_KINDS;
    }
  }

  static isKindAllowed(movementType: MyMoneyMovementTypeEnum, kind: MyMoneyCategoryKind): boolean {
    return this.allowedKinds(movementType).includes(kind);
  }

  // Default: ahorros → Transfer; pagos de préstamos → Transfer, resto de los gastos → Consumption;
  // cobros de préstamos → Transfer, Refunds → Refund, premios y bonos → Income extraordinario, resto → Income.
  static defaultClassification(name: string, movementType: MyMoneyMovementTypeEnum): MyMoneyClassification {
    const key = name.trim().toLowerCase();
    if (movementType === MyMoneyMovementTypeEnum.Saving) {
      return { kind: MyMoneyCategoryKind.Transfer, isEssential: false, isExtraordinary: false };
    }
    if (movementType === MyMoneyMovementTypeEnum.Expense) {
      if (EXPENSE_TRANSFERS.includes(key)) {
        return { kind: MyMoneyCategoryKind.Transfer, isEssential: false, isExtraordinary: false };
      }
      return { kind: MyMoneyCategoryKind.Consumption, isEssential: ESSENTIAL_EXPENSES.includes(key), isExtraordinary: false };
    }

    if (INCOME_TRANSFERS.includes(key)) {
      return { kind: MyMoneyCategoryKind.Transfer, isEssential: false, isExtraordinary: false };
    }
    if (INCOME_REFUNDS.includes(key)) {
      return { kind: MyMoneyCategoryKind.Refund, isEssential: false, isExtraordinary: false };
    }
    return { kind: MyMoneyCategoryKind.Income, isEssential: false, isExtraordinary: INCOME_EXTRAORDINARY.includes(key) };
  }

  // Esencial solo tiene sentido en consumo y extraordinario solo en ingreso: se apagan en el resto
  static normalize(kind: MyMoneyCategoryKind, isEssential: boolean, isExtraordinary: boolean): MyMoneyClassification {
    return {
      kind,
      isEssential: kind === MyMoneyCategoryKind.Consumption && isEssential,
      isExtraordinary: kind === MyMoneyCategoryKind.Income && isExtraordinary,
    };
  }

  // Categorías en las que estaban guardados los movimientos que ahora vienen en otra categoría:
  // MyMoney movió p. ej. los de "Gas" a la categoría de sistema "Fuel" con los mismos ids.
  // Clave: id de la categoría nueva; valor: cuántos movimientos vienen de cada categoría anterior.
  static previousCategories(
    movements: Pick<MyMoneyMovement, 'id' | 'categoryId'>[],
    imported: { externalId: string; categoryExternalId: string }[],
  ): Map<string, Map<string, number>> {
    const importedCategory = new Map(imported.map(m => [m.externalId, m.categoryExternalId]));
    const result = new Map<string, Map<string, number>>();
    movements.forEach(movement => {
      const previous = importedCategory.get(movement.id);
      if (!previous || previous === movement.categoryId) return;
      if (!result.has(movement.categoryId)) result.set(movement.categoryId, new Map());
      const counts = result.get(movement.categoryId)!;
      counts.set(previous, (counts.get(previous) ?? 0) + 1);
    });
    return result;
  }

  // Compara las categorías del export con las ya guardadas (por id de MyMoney).
  // - Nueva: se clasifica con el default. En la primera sincronización (sin nada guardado) no se marca
  //   "a revisar" porque los defaults son la clasificación inicial; después, toda categoría nueva sí
  //   (menos las de ahorro: siempre son transferencia, no hay nada que revisar).
  // - Nueva que recibió movimientos ya importados en otra categoría (previousCategories): hereda el
  //   mapeo de esa categoría y no queda "a revisar" (#286). Ver inherit.
  // - Renombrada en MyMoney: se actualiza el nombre y se conserva la clasificación.
  // - Las que ya no vienen en el export no se tocan (pueden volver a aparecer en otro rango).
  static planSync(
    existing: MyMoneyExistingMapping[],
    categories: MyMoneyCategory[],
    previousCategories: Map<string, Map<string, number>> = new Map(),
  ): MyMoneySyncPlan {
    const byExternalId = new Map(existing.map(mapping => [mapping.categoryExternalId, mapping]));
    const isFirstSync = existing.length === 0;
    const toCreate: MyMoneyNewMapping[] = [];
    const toRename: MyMoneyRename[] = [];

    categories.forEach(category => {
      const name = category.name.trim();
      const current = byExternalId.get(category.id);
      if (current) {
        if (current.categoryName !== name) toRename.push({ id: current.id, categoryName: name });
        return;
      }

      const movementType = this.toMovementType(category.type);
      const sources = [...(previousCategories.get(category.id) ?? new Map<string, number>())]
        .map(([id, count]) => ({ mapping: byExternalId.get(id)!, count }))
        .filter(source => !!source.mapping)
        .sort((a, b) => b.count - a.count || a.mapping.categoryName.localeCompare(b.mapping.categoryName));
      const inherited = this.inherit(movementType, sources);
      toCreate.push({
        categoryExternalId: category.id,
        categoryName: name,
        movementType,
        ...(inherited ?? {
          ...this.defaultClassification(name, movementType),
          needsReview: !isFirstSync && movementType !== MyMoneyMovementTypeEnum.Saving,
          target: NO_TARGET,
          inheritedFrom: [],
        }),
      });
    });

    return { toCreate, toRename };
  }

  // sources: categorías anteriores con la cantidad de movimientos que vienen de cada una, de más a menos.
  // - Gasto o ingreso: copia la clasificación y el destino de la categoría de la que vienen casi todos
  //   (90 %) sus movimientos, si es del mismo tipo y ya está revisada. Si no, no se adivina: default y
  //   "a revisar".
  // - Ahorro: siempre transferencia; copia el ahorro (solo ahorro: una categoría de ahorro no va a una
  //   cuenta ni a un préstamo) si todas las categorías anteriores que tienen uno apuntan al mismo.
  private static inherit(
    movementType: MyMoneyMovementTypeEnum,
    sources: { mapping: MyMoneyExistingMapping; count: number }[],
  ): (MyMoneyClassification & Pick<MyMoneyNewMapping, 'needsReview' | 'target' | 'inheritedFrom'>) | null {
    if (!sources.length) return null;

    if (movementType === MyMoneyMovementTypeEnum.Saving) {
      const goals = [...new Set(sources
        .map(source => source.mapping.target?.savingsGoalId ?? null)
        .filter((id): id is number => id !== null))];
      return {
        kind: MyMoneyCategoryKind.Transfer,
        isEssential: false,
        isExtraordinary: false,
        needsReview: false,
        target: { ...NO_TARGET, savingsGoalId: goals.length === 1 ? goals[0] : null },
        inheritedFrom: sources.map(source => source.mapping.categoryName).sort((a, b) => a.localeCompare(b)),
      };
    }

    const total = sources.reduce((sum, source) => sum + source.count, 0);
    const source = sources[0].mapping;
    const inheritedFrom = [source.categoryName];
    if (sources[0].count / total < DOMINANT_SHARE || source.movementType !== movementType || source.kind === undefined || source.needsReview !== false) return null;
    const kind = source.kind as MyMoneyCategoryKind;
    if (!this.isKindAllowed(movementType, kind)) return null;
    return {
      ...this.normalize(kind, source.isEssential ?? false, source.isExtraordinary ?? false),
      needsReview: false,
      target: kind === MyMoneyCategoryKind.Transfer && source.target ? { ...source.target } : NO_TARGET,
      inheritedFrom,
    };
  }

  // El memorándum empieza con el patrón como palabra completa, sin distinguir mayúsculas ni espacios
  // de más: "Ña 12" toma "Ña 12 13/15" pero no "Ña 1 3/12"; "Rueda" toma "Rueda cu 37/60".
  static matchesDescription(pattern: string, memorandum: string): boolean {
    const normalizedPattern = this.normalizeText(pattern);
    const normalizedMemo = this.normalizeText(memorandum);
    if (!normalizedPattern || !normalizedMemo.startsWith(normalizedPattern)) return false;

    const next = normalizedMemo.charAt(normalizedPattern.length);
    return next === '' || !/[\p{L}\p{N}]/u.test(next);
  }

  // Regla que aplica a un memorándum: si varias coinciden gana el patrón más largo (el más específico),
  // así "Mbarete Porã ju 3/15" va a "Mbarete Porã ju" y no a "Mbarete Porã".
  static findDescriptionRule<T extends { pattern: string }>(rules: T[], memorandum: string): T | null {
    let best: T | null = null;
    let bestLength = 0;
    rules.forEach(rule => {
      const length = this.normalizeText(rule.pattern).length;
      if (length > bestLength && this.matchesDescription(rule.pattern, memorandum)) {
        best = rule;
        bestLength = length;
      }
    });
    return best;
  }

  static normalizeText(text: string): string {
    return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
  }
}
