import { MyMoneyIssueApiModel } from './mymoney-preview-api.model';

export interface MyMoneyKindTotalApiModel {
  count: number;
  amount: number;
}

export interface MyMoneyImportClassificationApiModel {
  consumption: MyMoneyKindTotalApiModel;
  transfer: MyMoneyKindTotalApiModel;
  income: MyMoneyKindTotalApiModel;
  refund: MyMoneyKindTotalApiModel;
  unclassified: MyMoneyKindTotalApiModel;
  // Ahorros por dirección; los rendimientos solo se cuentan acá (#286)
  saving: {
    deposit: MyMoneyKindTotalApiModel;
    withdrawal: MyMoneyKindTotalApiModel;
    yield: MyMoneyKindTotalApiModel;
  };
}

export interface MyMoneyMovementRefApiModel {
  date: string;
  amount: number;
  note: string;
}

export interface MyMoneyRematchApiModel extends MyMoneyMovementRefApiModel {
  previousDate: string;
  reconciled: boolean;
}

export interface MyMoneySavingToLoanApiModel extends MyMoneyMovementRefApiModel {
  pattern: string;
}

// Categoría que el import va a agregar al mapeo, con la clasificación que va a tener
export interface MyMoneyNewCategoryApiModel {
  categoryExternalId: string;
  categoryName: string;
  movementType: number;
  kind: number;
  isEssential: boolean;
  isExtraordinary: boolean;
  accountId: number | null;
  savingsGoalId: number | null;
  loanId: number | null;
  needsReview: boolean;
  // Vacío = clasificación por defecto
  inheritedFrom: string[];
}

// Lo que haría importar el archivo, sin guardar nada (#286)
export interface MyMoneyImportPlanApiModel {
  created: number;
  updated: number;
  rematched: number;
  deleted: number;
  unchanged: number;
  skippedYields: number;
  rematches: MyMoneyRematchApiModel[];
  reconciledToDelete: MyMoneyMovementRefApiModel[];
  savingsToLoan: MyMoneySavingToLoanApiModel[];
  newCategories: MyMoneyNewCategoryApiModel[];
  classification: MyMoneyImportClassificationApiModel;
}

// Resultado de importar el export de MyMoney (#232)
export interface MyMoneyImportResultApiModel {
  fileName: string;
  valid: boolean;
  errors: MyMoneyIssueApiModel[];
  from: string | null;
  to: string | null;
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  newCategories: number;
  classification: MyMoneyImportClassificationApiModel | null;
  rematched: number;
  skippedYields: number;
}
