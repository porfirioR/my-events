import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { IMPORT_TOKENS, RECURRING_EXPENSE_TOKENS } from '../../utility/constants/injection-tokens.const';
import {
  IImportedMovementAccessService,
  IMyMoneyCategoryMappingAccessService,
  IMyMoneyDescriptionRuleAccessService,
  MyMoneyCategoryMappingAccessModel,
} from '../../access/contract/mymoney';
import { IRecurringExpenseDecisionAccessService, RecurringExpenseDecisionAccessModel } from '../../access/contract/recurring-expenses';
import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../../utility/enums';
import { MyMoneyCashflowHelper } from '../../utility/helpers/mymoney-cashflow.helper';
import { RECURRING_HISTORY_MONTHS, RecurringCandidate, RecurringExpenseHelper } from '../../utility/helpers/recurring-expense.helper';
import { RecurringExpenseModel, RecurringExpenseStatus, RecurringExpensesSummaryModel } from '../models/recurring-expenses';

// Lo importado de MyMoney está en guaraníes
const RECURRING_CURRENCY_ID = 4;
// Meses anteriores al último importado que se promedian para el ingreso
const INCOME_MONTHS = 3;
const MAX_NAME_LENGTH = 100;
const MAX_KEY_LENGTH = 600;

const STATUS_CODE: Record<RecurringExpenseStatus, number> = { pending: 0, confirmed: 1, ignored: 2 };
const STATUS_BY_CODE: Record<number, RecurringExpenseStatus> = { 0: 'pending', 1: 'confirmed', 2: 'ignored' };

// Gastos recurrentes detectados en los movimientos importados de MyMoney (#312). Se detectan al vuelo;
// solo se guarda lo que el usuario decide (confirmar, renombrar o ignorar).
@Injectable()
export class RecurringExpenseManagerService {
  constructor(
    @Inject(RECURRING_EXPENSE_TOKENS.ACCESS_SERVICE)
    private readonly decisionAccessService: IRecurringExpenseDecisionAccessService,
    @Inject(IMPORT_TOKENS.IMPORTED_MOVEMENT_ACCESS_SERVICE)
    private readonly importedMovementAccessService: IImportedMovementAccessService,
    @Inject(IMPORT_TOKENS.CATEGORY_MAPPING_ACCESS_SERVICE)
    private readonly categoryMappingAccessService: IMyMoneyCategoryMappingAccessService,
    @Inject(IMPORT_TOKENS.DESCRIPTION_RULE_ACCESS_SERVICE)
    private readonly descriptionRuleAccessService: IMyMoneyDescriptionRuleAccessService,
  ) {}

  public getSummary = async (userId: number, today: string): Promise<RecurringExpensesSummaryModel> => {
    const lastImportedDate = await this.importedMovementAccessService.getLatestDate(userId, today);
    if (!lastImportedDate) {
      return new RecurringExpensesSummaryModel(RECURRING_CURRENCY_ID, null, [], 0, 0, 0, null, null, [], []);
    }

    const lastMonth = lastImportedDate.substring(0, 7);
    const months = RecurringExpenseHelper.monthsUntil(lastMonth, RECURRING_HISTORY_MONTHS);
    // Con una semana de margen, como el resumen mensual, para detectar la plata que solo cambia de lugar
    const range = MyMoneyCashflowHelper.range(months, 7);
    const [movements, mappings, rules, decisions] = await Promise.all([
      this.importedMovementAccessService.getBetween(userId, range.from, range.to),
      this.categoryMappingAccessService.getAll(userId),
      this.descriptionRuleAccessService.getAll(userId),
      this.decisionAccessService.getAll(userId),
    ]);

    const consumption = new Map(mappings.filter(this.isConsumption).map(m => [m.categoryExternalId, m] as const));
    const candidates = RecurringExpenseHelper.detect(
      movements
        .filter(m => m.movementType === MyMoneyMovementTypeEnum.Expense && consumption.has(m.categoryExternalId))
        .map(m => ({ date: m.date, amount: m.amount, categoryExternalId: m.categoryExternalId, note: m.note })),
      lastMonth,
    );

    const decisionOf = new Map(decisions.map(d => [d.key, d] as const));
    const all = candidates.map(c => this.toModel(c, consumption.get(c.categoryExternalId)!, decisionOf.get(c.key)));
    const items = all.filter(i => i.status !== 'ignored');
    const monthlyTotal = items.reduce((sum, i) => sum + i.averageAmount, 0);

    const inputs = MyMoneyCashflowHelper.inputs({ movements, mappings, rules });
    const incomeMonths = MyMoneyCashflowHelper.lastCompleteMonths(`${lastMonth}-01`, INCOME_MONTHS);
    const income = Math.round(MyMoneyCashflowHelper.summarize(inputs.movements, inputs.categories, inputs.rules, incomeMonths).monthlyNetIncome);

    return new RecurringExpensesSummaryModel(
      RECURRING_CURRENCY_ID,
      lastImportedDate,
      months,
      monthlyTotal,
      items.filter(i => i.status === 'confirmed').reduce((sum, i) => sum + i.averageAmount, 0),
      items.filter(i => i.status === 'pending').length,
      income > 0 ? income : null,
      income > 0 ? Math.round((monthlyTotal / income) * 100) : null,
      items,
      all.filter(i => i.status === 'ignored'),
    );
  };

  // Confirmar, ignorar o volver a "sin decidir", con nombre propio opcional (null = el sugerido)
  public saveDecision = async (userId: number, key: string, status: RecurringExpenseStatus, name: string | null): Promise<void> => {
    if (!(status in STATUS_CODE)) throw new BadRequestException('status must be pending, confirmed or ignored');
    if (!key || key.length > MAX_KEY_LENGTH || !key.includes('|')) throw new BadRequestException('Invalid recurring expense key');
    const cleanName = name?.trim() ? name.trim() : null;
    if (cleanName && cleanName.length > MAX_NAME_LENGTH) throw new BadRequestException(`name must be at most ${MAX_NAME_LENGTH} characters`);

    const categoryExternalId = key.substring(0, key.indexOf('|'));
    const mapping = (await this.categoryMappingAccessService.getAll(userId)).find(m => m.categoryExternalId === categoryExternalId);
    if (!mapping || !this.isConsumption(mapping)) {
      throw new BadRequestException('Only MyMoney consumption categories can have recurring expenses');
    }
    await this.decisionAccessService.upsert(userId, key, STATUS_CODE[status], cleanName);
  };

  private isConsumption = (mapping: MyMoneyCategoryMappingAccessModel): boolean =>
    mapping.movementType === MyMoneyMovementTypeEnum.Expense && mapping.kind === MyMoneyCategoryKind.Consumption;

  private toModel = (
    candidate: RecurringCandidate,
    mapping: MyMoneyCategoryMappingAccessModel,
    decision?: RecurringExpenseDecisionAccessModel,
  ): RecurringExpenseModel => new RecurringExpenseModel(
    candidate.key,
    candidate.categoryExternalId,
    mapping.categoryName,
    candidate.note,
    decision?.name ?? null,
    STATUS_BY_CODE[decision?.status ?? 0] ?? 'pending',
    candidate.averageAmount,
    candidate.lastAmount,
    candidate.lastDate,
    candidate.usualDay,
    candidate.monthsSeen,
    candidate.increase,
  );
}
