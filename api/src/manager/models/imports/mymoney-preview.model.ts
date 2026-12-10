import { MyMoneyIssue, MyMoneySummary } from '../../../utility/helpers/mymoney-export.helper';
import { MyMoneyImportPlanModel } from './mymoney-import-plan.model';

// Resultado de leer un export de MyMoney sin guardar nada (#230).
// valid = false → errors explica por qué se rechaza; summary e importPlan son null.
export class MyMoneyPreviewModel {
  constructor(
    public readonly fileName: string,
    public readonly valid: boolean,
    public readonly errors: MyMoneyIssue[],
    public readonly warnings: MyMoneyIssue[],
    public readonly summary: MyMoneySummary | null,
    // Qué haría importarlo contra lo ya importado (#286)
    public readonly importPlan: MyMoneyImportPlanModel | null = null,
    public readonly version: number | null = null,
  ) {}
}
