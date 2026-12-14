import { MyMoneyImportClassificationSummary } from '../../../utility/helpers/mymoney-import.helper';

// Movimiento tal como se muestra en una advertencia
export interface MyMoneyMovementRefModel {
  date: string;
  amount: number;
  note: string;
}

// Movimiento recreado en MyMoney con otro id que se reconoce y conserva su fila (#286)
export interface MyMoneyRematchModel extends MyMoneyMovementRefModel {
  previousDate: string;
  // Tenía conciliación (se conserva)
  reconciled: boolean;
}

// Aporte o retiro de ahorro cuyo patrón de descripción apunta a un préstamo
export interface MyMoneySavingToLoanModel extends MyMoneyMovementRefModel {
  pattern: string;
}

// Categoría que el import va a agregar al mapeo, con la clasificación que va a tener
export interface MyMoneyNewCategoryModel {
  categoryExternalId: string;
  categoryName: string;
  // MyMoneyMovementTypeEnum: 1 gasto, 2 ingreso, 3 ahorro
  movementType: number;
  kind: number;
  isEssential: boolean;
  isExtraordinary: boolean;
  accountId: number | null;
  savingsGoalId: number | null;
  loanId: number | null;
  needsReview: boolean;
  // Categorías de las que copia el mapeo (vacío = clasificación por defecto)
  inheritedFrom: string[];
}

// Lo que haría importar el archivo, sin guardar nada (#286)
export interface MyMoneyImportPlanModel {
  created: number;
  updated: number;
  rematched: number;
  deleted: number;
  unchanged: number;
  // Rendimientos de ahorros: no se guardan
  skippedYields: number;
  rematches: MyMoneyRematchModel[];
  // Movimientos conciliados que se van a borrar (se pierde su conciliación)
  reconciledToDelete: MyMoneyMovementRefModel[];
  savingsToLoan: MyMoneySavingToLoanModel[];
  newCategories: MyMoneyNewCategoryModel[];
  classification: MyMoneyImportClassificationSummary;
}
