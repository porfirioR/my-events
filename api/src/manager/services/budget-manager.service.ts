import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { BUDGET_TOKENS, IMPORT_TOKENS } from '../../utility/constants/injection-tokens.const';
import { ICategoryBudgetAccessService } from '../../access/contract/budgets';
import {
  IImportedMovementAccessService,
  IMyMoneyCategoryMappingAccessService,
  IMyMoneyDescriptionRuleAccessService,
  MyMoneyCategoryMappingAccessModel,
} from '../../access/contract/mymoney';
import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../../utility/enums';
import { BudgetHelper, BudgetRow, BudgetSource } from '../../utility/helpers/budget.helper';
import { MyMoneyCashflowHelper } from '../../utility/helpers/mymoney-cashflow.helper';
import { BudgetCategoryModel, BudgetMonthState, BudgetSummaryModel } from '../models/budgets';

// Lo importado de MyMoney está en guaraníes
const BUDGET_CURRENCY_ID = 4;
// Meses anteriores que se miran para sugerir un tope
const SUGGESTION_MONTHS = 6;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

// Presupuesto mensual por categoría de consumo de MyMoney (#309). El tope viene del export de MyMoney
// o se carga acá; el de my-events gana. El consumo es el bruto del mes, igual que en el resumen mensual.
@Injectable()
export class BudgetManagerService {
  constructor(
    @Inject(BUDGET_TOKENS.ACCESS_SERVICE)
    private readonly budgetAccessService: ICategoryBudgetAccessService,
    @Inject(IMPORT_TOKENS.IMPORTED_MOVEMENT_ACCESS_SERVICE)
    private readonly importedMovementAccessService: IImportedMovementAccessService,
    @Inject(IMPORT_TOKENS.CATEGORY_MAPPING_ACCESS_SERVICE)
    private readonly categoryMappingAccessService: IMyMoneyCategoryMappingAccessService,
    @Inject(IMPORT_TOKENS.DESCRIPTION_RULE_ACCESS_SERVICE)
    private readonly descriptionRuleAccessService: IMyMoneyDescriptionRuleAccessService,
  ) {}

  // Sin month: el mes de today
  public getSummary = async (userId: number, today: string, month?: string): Promise<BudgetSummaryModel> => {
    const target = month ?? today.substring(0, 7);
    if (!MONTH_PATTERN.test(target)) throw new BadRequestException('month must be YYYY-MM');

    const previousMonths = MyMoneyCashflowHelper.lastCompleteMonths(`${target}-01`, SUGGESTION_MONTHS);
    const months = [...previousMonths, target];
    // Con una semana de margen, como el resumen mensual, para detectar la plata que solo cambia de lugar
    const range = MyMoneyCashflowHelper.range(months, 7);
    const [movements, mappings, rules, rows, lastImportedDate] = await Promise.all([
      this.importedMovementAccessService.getBetween(userId, range.from, range.to),
      this.categoryMappingAccessService.getAll(userId),
      this.descriptionRuleAccessService.getAll(userId),
      this.budgetAccessService.getAll(userId),
      this.importedMovementAccessService.getLatestDate(userId, today),
    ]);

    const inputs = MyMoneyCashflowHelper.inputs({ movements, mappings, rules });
    const summary = MyMoneyCashflowHelper.summarize(inputs.movements, inputs.categories, inputs.rules, months);
    const consumptionOf = (key: string) => new Map(
      MyMoneyCashflowHelper.monthDetail(inputs.movements, inputs.categories, key).consumptionByCategory
        .map(c => [c.categoryExternalId, c.amount] as const));

    const budgetable = mappings.filter(this.isBudgetable);
    // La sugerencia sale de los meses anteriores con algún movimiento importado
    const historyMonths = summary.months.slice(0, -1).filter(m => m.movementCount > 0).map(m => consumptionOf(m.month));
    const historyByCategory = new Map(budgetable.map(m =>
      [m.categoryExternalId, historyMonths.map(spent => spent.get(m.categoryExternalId) ?? 0)] as const));

    const result = BudgetHelper.build({
      month: target,
      categories: budgetable.map(m => ({ categoryExternalId: m.categoryExternalId, name: m.categoryName, isEssential: m.isEssential })),
      spentByCategory: consumptionOf(target),
      rows: rows.map(this.toRow),
      historyByCategory,
    });

    const current = summary.months[summary.months.length - 1];
    return new BudgetSummaryModel(
      target,
      BUDGET_CURRENCY_ID,
      this.monthState(movements.map(m => m.date), target, today, current.movementCount),
      lastImportedDate,
      this.monthProgress(target, today),
      result.totalBudget,
      result.budgetedSpent,
      result.unbudgetedSpent,
      result.totalSpent,
      current.refunds,
      result.overBudgetCount,
      result.status,
      result.categories.map(c => new BudgetCategoryModel(
        c.categoryExternalId, c.name, c.isEssential, c.amount, c.origin, c.myMoneyAmount,
        c.spent, c.remaining, c.percentage, c.status, c.suggestion,
      )),
    );
  };

  // Tope propio desde fromMonth en adelante. amount 0 = sin tope (aunque MyMoney tenga uno);
  // null = volver a usar el de MyMoney. Solo categorías de consumo
  public setBudget = async (
    userId: number,
    categoryExternalId: string,
    amount: number | null,
    fromMonth: string,
  ): Promise<void> => {
    if (!MONTH_PATTERN.test(fromMonth)) throw new BadRequestException('fromMonth must be YYYY-MM');
    if (amount !== null && (!Number.isInteger(amount) || amount < 0)) {
      throw new BadRequestException('amount must be an integer >= 0 or null');
    }
    const mapping = (await this.categoryMappingAccessService.getAll(userId))
      .find(m => m.categoryExternalId === categoryExternalId);
    if (!mapping || !this.isBudgetable(mapping)) {
      throw new BadRequestException('Only MyMoney consumption categories can have a budget');
    }
    await this.budgetAccessService.upsert(userId, [{
      categoryExternalId,
      source: BudgetSource.MyEvents,
      validFrom: `${fromMonth}-01`,
      amount,
    }]);
  };

  private isBudgetable = (mapping: MyMoneyCategoryMappingAccessModel): boolean =>
    mapping.movementType === MyMoneyMovementTypeEnum.Expense && mapping.kind === MyMoneyCategoryKind.Consumption;

  private toRow = (row: { categoryExternalId: string; source: number; validFrom: string; amount: number | null }): BudgetRow => ({
    categoryExternalId: row.categoryExternalId,
    source: row.source as BudgetSource,
    validFrom: row.validFrom,
    amount: row.amount,
  });

  private monthState = (dates: string[], month: string, today: string, movementCount: number): BudgetMonthState => {
    if (month === today.substring(0, 7)) return 'inProgress';
    if (movementCount === 0) return 'empty';
    return MyMoneyCashflowHelper.isMonthFullyImported(dates, month, today) ? 'complete' : 'partial';
  };

  private monthProgress = (month: string, today: string): number => {
    const current = today.substring(0, 7);
    if (month < current) return 100;
    if (month > current) return 0;
    const [year, monthNumber] = month.split('-').map(Number);
    const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    return Math.round((Number(today.substring(8, 10)) / days) * 1000) / 10;
  };
}
