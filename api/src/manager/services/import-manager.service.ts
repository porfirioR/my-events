import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { MyMoneyExport, MyMoneyExportHelper } from '../../utility/helpers/mymoney-export.helper';
import { MyMoneyCategoryMappingHelper, MyMoneySyncPlan } from '../../utility/helpers/mymoney-category-mapping.helper';
import { MyMoneyImportHelper, MyMoneyImportPlan } from '../../utility/helpers/mymoney-import.helper';
import { BudgetHelper, BudgetSource } from '../../utility/helpers/budget.helper';
import { ACCOUNT_TOKENS, BUDGET_TOKENS, IMPORT_TOKENS, LOAN_TOKENS, SAVINGS_TOKENS } from '../../utility/constants/injection-tokens.const';
import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../../utility/enums';
import {
  CreateMyMoneyCategoryMappingAccessRequest,
  IImportedMovementAccessService,
  IImportedMovementLinkAccessService,
  IMyMoneyCategoryMappingAccessService,
  IMyMoneyDescriptionRuleAccessService,
  ImportedMovementAccessModel,
  MyMoneyCategoryMappingAccessModel,
  MyMoneyDescriptionRuleAccessModel,
  MyMoneyLinkTarget,
  UpdateMyMoneyCategoryMappingAccessRequest,
  UpsertImportedMovementAccessRequest,
  UpsertMyMoneyDescriptionRuleAccessRequest,
} from '../../access/contract/mymoney';
import { IAccountAccessService } from '../../access/contract/accounts';
import { ISavingsGoalAccessService } from '../../access/contract/savings';
import { ILoanAccessService } from '../../access/contract/loans';
import { ICategoryBudgetAccessService } from '../../access/contract/budgets';
import {
  MyMoneyCategoryMappingModel,
  MyMoneyCategorySyncModel,
  MyMoneyDescriptionRuleModel,
  MyMoneyImportPlanModel,
  MyMoneyImportResultModel,
  MyMoneyPreviewModel,
  UpdateMyMoneyCategoryMappingRequest,
  UpsertMyMoneyDescriptionRuleRequest,
} from '../models/imports';

// Lo que haría importar un archivo, calculado contra lo ya guardado
interface MyMoneyImportAnalysis {
  categoryPlan: MyMoneySyncPlan;
  plan: MyMoneyImportPlan;
  model: MyMoneyImportPlanModel;
}

// Mes lejano: el tope vigente es el último cargado, aunque empiece en un mes futuro
const LATEST_MONTH = '9999-12';

// Importación de movimientos desde MyMoney (epic #213): lectura del archivo (#230), mapeo de
// categorías y descripciones (#231), guardado idempotente de movimientos (#232) y ahorros con
// cobros (#286).
@Injectable()
export class ImportManagerService {
  constructor(
    @Inject(IMPORT_TOKENS.CATEGORY_MAPPING_ACCESS_SERVICE)
    private readonly categoryMappingAccessService: IMyMoneyCategoryMappingAccessService,
    @Inject(IMPORT_TOKENS.DESCRIPTION_RULE_ACCESS_SERVICE)
    private readonly descriptionRuleAccessService: IMyMoneyDescriptionRuleAccessService,
    @Inject(IMPORT_TOKENS.IMPORTED_MOVEMENT_ACCESS_SERVICE)
    private readonly importedMovementAccessService: IImportedMovementAccessService,
    @Inject(IMPORT_TOKENS.IMPORTED_MOVEMENT_LINK_ACCESS_SERVICE)
    private readonly linkAccessService: IImportedMovementLinkAccessService,
    @Inject(ACCOUNT_TOKENS.ACCOUNT_ACCESS_SERVICE)
    private readonly accountAccessService: IAccountAccessService,
    @Inject(SAVINGS_TOKENS.GOAL_ACCESS_SERVICE)
    private readonly savingsGoalAccessService: ISavingsGoalAccessService,
    @Inject(LOAN_TOKENS.LOAN_ACCESS_SERVICE)
    private readonly loanAccessService: ILoanAccessService,
    @Inject(BUDGET_TOKENS.ACCESS_SERVICE)
    private readonly budgetAccessService: ICategoryBudgetAccessService,
  ) {}

  // Resumen del archivo y lo que haría importarlo (crear, actualizar, borrar, categorías nuevas y
  // advertencias), sin guardar nada
  public previewMyMoney = async (userId: number, fileName: string, content: Buffer): Promise<MyMoneyPreviewModel> => {
    const result = MyMoneyExportHelper.parseText(content.toString('utf8'));
    if (!result.valid) {
      return new MyMoneyPreviewModel(fileName, false, result.errors, result.warnings, null);
    }
    const analysis = await this.analyze(userId, result.data);
    return new MyMoneyPreviewModel(
      fileName,
      true,
      [],
      result.warnings,
      MyMoneyExportHelper.summarize(result.data),
      analysis.model,
    );
  };

  // ==================== CATEGORÍAS ====================

  public getCategoryMappings = async (userId: number): Promise<MyMoneyCategoryMappingModel[]> => {
    const [mappings, counts, budgeted] = await Promise.all([
      this.categoryMappingAccessService.getAll(userId),
      this.importedMovementAccessService.countByCategory(userId),
      this.budgetedCategories(userId),
    ]);
    return mappings.map(mapping => this.mapCategoryToModel(mapping, counts, budgeted));
  };

  // Borra una categoría que ya no se usa (p. ej. una que se borró en MyMoney y cuyos movimientos se
  // pasaron a otra). No se puede si tiene movimientos importados o un tope vigente en Presupuesto.
  // Si todavía existe en MyMoney, vuelve a aparecer en el próximo import.
  public deleteCategoryMapping = async (userId: number, id: number): Promise<void> => {
    const mapping = await this.categoryMappingAccessService.getById(id, userId);
    const [counts, budgeted] = await Promise.all([
      this.importedMovementAccessService.countByCategory(userId),
      this.budgetedCategories(userId),
    ]);
    if ((counts.get(mapping.categoryExternalId) ?? 0) > 0) throw new BadRequestException('categoryHasMovements');
    if (budgeted.has(mapping.categoryExternalId)) throw new BadRequestException('categoryHasBudget');

    // Un tope que ya se quitó deja filas en 0 o vacías: se van con la categoría
    await this.budgetAccessService.deleteByCategory(userId, mapping.categoryExternalId);
    await this.categoryMappingAccessService.delete(id, userId);
  };

  // Categorías con un tope vigente (el último cargado, de my-events o de MyMoney)
  private budgetedCategories = async (userId: number): Promise<Set<string>> => {
    const rows = (await this.budgetAccessService.getAll(userId))
      .map(row => ({ categoryExternalId: row.categoryExternalId, source: row.source, validFrom: row.validFrom, amount: row.amount }));
    const ids = new Set(rows.map(row => row.categoryExternalId));
    return new Set([...ids].filter(id => BudgetHelper.effective(rows, id, LATEST_MONTH).amount !== null));
  };

  // Agrega las categorías nuevas del export (con su clasificación por defecto o heredada) y actualiza
  // los nombres que cambiaron en MyMoney. Un archivo inválido no guarda nada.
  public syncCategoryMappings = async (userId: number, fileName: string, content: Buffer): Promise<MyMoneyCategorySyncModel> => {
    const result = MyMoneyExportHelper.parseText(content.toString('utf8'));
    if (!result.valid) {
      return new MyMoneyCategorySyncModel(fileName, false, result.errors, 0, 0, await this.getCategoryMappings(userId));
    }

    const { categoryPlan } = await this.analyze(userId, result.data);
    await this.applyCategoryPlan(userId, categoryPlan);
    await this.syncMyMoneyBudgets(userId, result.data);

    return new MyMoneyCategorySyncModel(
      fileName,
      true,
      [],
      categoryPlan.toCreate.length,
      categoryPlan.toRename.length,
      await this.getCategoryMappings(userId),
    );
  };

  // ==================== MOVIMIENTOS (#232) ====================

  // Guarda los movimientos del rango del archivo sin duplicar: crea los nuevos, actualiza lo editado
  // en MyMoney, reconoce los recreados con otro id y borra lo importado dentro del rango que ya no viene.
  // Antes suma las categorías nuevas al mapeo. Un archivo inválido no guarda nada.
  // Supabase no da transacciones desde el cliente: si algo falla a mitad, reimportar el mismo archivo
  // termina de dejarlo igual (todo es upsert/borrado por id de MyMoney).
  public importMyMoney = async (userId: number, fileName: string, content: Buffer): Promise<MyMoneyImportResultModel> => {
    const result = MyMoneyExportHelper.parseText(content.toString('utf8'));
    if (!result.valid) {
      return new MyMoneyImportResultModel(fileName, false, result.errors, null, null, 0, 0, 0, 0, 0, null);
    }

    const data = result.data;
    const { categoryPlan, plan, model } = await this.analyze(userId, data);
    await this.applyCategoryPlan(userId, categoryPlan);
    await this.syncMyMoneyBudgets(userId, data);

    // Primero los recreados: su id nuevo pasa a la fila existente antes del upsert por externalid
    for (const rematch of plan.toRematch) {
      await this.importedMovementAccessService.updateById(rematch.id, this.toUpsertRequest(userId, rematch.values));
    }
    await this.importedMovementAccessService.upsertMany([...plan.toCreate, ...plan.toUpdate].map(values => this.toUpsertRequest(userId, values)));
    await this.importedMovementAccessService.deleteMany(plan.toDelete, userId);

    return new MyMoneyImportResultModel(
      fileName,
      true,
      [],
      data.from,
      data.to,
      plan.toCreate.length,
      plan.toUpdate.length,
      plan.toDelete.length,
      plan.unchanged,
      categoryPlan.toCreate.length,
      model.classification,
      plan.toRematch.length,
      plan.skippedYields,
    );
  };

  // Plan de categorías y de movimientos contra lo guardado, con las advertencias del preview
  private analyze = async (userId: number, data: MyMoneyExport): Promise<MyMoneyImportAnalysis> => {
    const [mappings, existing, links, rules, loans] = await Promise.all([
      this.categoryMappingAccessService.getAll(userId),
      this.importedMovementAccessService.getAll(userId),
      this.linkAccessService.getAll(userId),
      this.descriptionRuleAccessService.getAll(userId),
      this.loanAccessService.getAll(userId),
    ]);

    // Los movimientos que cambiaron de categoría (p. ej. a una de sistema de v2) dicen de dónde heredar
    const previous = MyMoneyCategoryMappingHelper.previousCategories(data.movements, existing);
    const categoryPlan = MyMoneyCategoryMappingHelper.planSync(mappings, data.categories, previous);
    const plan = MyMoneyImportHelper.plan(
      existing.map(movement => ({ ...movement, movementType: movement.movementType as MyMoneyMovementTypeEnum })),
      data,
    );

    // Lo marcado como "No corresponde" no es una conciliación: no hay nada que avisar si cambia
    const linkedMovementIds = new Set(links.filter(link => !link.ignored).map(link => link.importedMovementId));
    const existingById = new Map(existing.map(movement => [movement.id, movement]));
    const toRef = (movement: Pick<ImportedMovementAccessModel, 'date' | 'amount' | 'note'>) =>
      ({ date: movement.date, amount: movement.amount, note: movement.note });

    // Aportes o retiros de ahorro cuyo patrón apunta a un préstamo: casi seguro un patrón mal elegido
    const loanIds = new Set(loans.map(loan => loan.id));
    const savingsToLoan = data.movements
      .filter(movement => movement.type === 'saving' && movement.direction !== 'yield')
      .map(movement => ({ movement, rule: MyMoneyCategoryMappingHelper.findDescriptionRule(rules, movement.memorandum) }))
      .filter(({ rule }) => !!rule && rule.target.loanId !== null && loanIds.has(rule.target.loanId))
      .map(({ movement, rule }) => ({ date: movement.date, amount: movement.amount, note: movement.memorandum, pattern: rule!.pattern }));

    const classification = MyMoneyImportHelper.classify(data.movements, [
      ...mappings.map(mapping => ({
        categoryExternalId: mapping.categoryExternalId,
        kind: mapping.kind as MyMoneyCategoryKind,
        needsReview: mapping.needsReview,
      })),
      ...categoryPlan.toCreate,
    ]);

    const model: MyMoneyImportPlanModel = {
      created: plan.toCreate.length,
      updated: plan.toUpdate.length,
      rematched: plan.toRematch.length,
      deleted: plan.toDelete.length,
      unchanged: plan.unchanged,
      skippedYields: plan.skippedYields,
      rematches: plan.toRematch.map(rematch => ({
        ...toRef(rematch.values),
        previousDate: existingById.get(rematch.id)!.date,
        reconciled: linkedMovementIds.has(rematch.id),
      })),
      reconciledToDelete: plan.toDelete
        .filter(id => linkedMovementIds.has(id))
        .map(id => toRef(existingById.get(id)!))
        .sort((a, b) => a.date.localeCompare(b.date)),
      savingsToLoan,
      newCategories: categoryPlan.toCreate.map(mapping => ({
        categoryExternalId: mapping.categoryExternalId,
        categoryName: mapping.categoryName,
        movementType: mapping.movementType,
        kind: mapping.kind,
        isEssential: mapping.isEssential,
        isExtraordinary: mapping.isExtraordinary,
        accountId: mapping.target.accountId,
        savingsGoalId: mapping.target.savingsGoalId,
        loanId: mapping.target.loanId,
        needsReview: mapping.needsReview,
        inheritedFrom: mapping.inheritedFrom,
      })),
      classification,
    };
    return { categoryPlan, plan, model };
  };

  // Agrega las categorías nuevas (con su clasificación por defecto o heredada) y actualiza los nombres
  private applyCategoryPlan = async (userId: number, plan: MyMoneySyncPlan): Promise<void> => {
    await this.categoryMappingAccessService.createMany(plan.toCreate.map(mapping =>
      new CreateMyMoneyCategoryMappingAccessRequest(
        userId,
        mapping.categoryExternalId,
        mapping.categoryName,
        mapping.movementType,
        mapping.kind,
        mapping.isEssential,
        mapping.isExtraordinary,
        mapping.needsReview,
        new MyMoneyLinkTarget(mapping.target.accountId, mapping.target.savingsGoalId, mapping.target.loanId),
      )));
    await Promise.all(plan.toRename.map(rename =>
      this.categoryMappingAccessService.rename(rename.id, userId, rename.categoryName)));
  };

  // Topes mensuales de MyMoney (#309): se guarda una fila desde el mes del export solo cuando el tope
  // cambió. Un export sin el campo no toca nada; el tope cargado en my-events sigue ganando.
  private syncMyMoneyBudgets = async (userId: number, data: MyMoneyExport): Promise<void> => {
    const incoming = data.categories
      .filter(category => category.type === 'expense')
      .map(category => ({ categoryExternalId: category.id, budget: category.budget }));
    if (!incoming.some(item => item.budget !== undefined)) return;

    const rows = (await this.budgetAccessService.getAll(userId))
      .map(row => ({ categoryExternalId: row.categoryExternalId, source: row.source, validFrom: row.validFrom, amount: row.amount }));
    const month = this.exportMonth(data.exportedAt, data.timezone);
    const changes = BudgetHelper.planMyMoneySync(rows, incoming, month);
    await this.budgetAccessService.upsert(userId, changes.map(change => ({ ...change, source: BudgetSource.MyMoney })));
  };

  // Mes 'YYYY-MM' en que se generó el export, en la zona horaria del archivo
  private exportMonth = (exportedAt: string, timezone: string): string => {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit' })
        .format(new Date(exportedAt))
        .slice(0, 7);
    } catch {
      return exportedAt.slice(0, 7);
    }
  };

  // Guardar la clasificación la saca de "a revisar". El destino (cuenta, ahorro o préstamo) solo se
  // guarda en transferencias; una categoría de ahorro solo puede ir a un ahorro. Esencial y
  // extraordinario solo donde tienen sentido.
  public updateCategoryMapping = async (request: UpdateMyMoneyCategoryMappingRequest): Promise<MyMoneyCategoryMappingModel> => {
    const current = await this.categoryMappingAccessService.getById(request.id, request.userId);
    const kind = request.kind as MyMoneyCategoryKind;
    const movementType = current.movementType as MyMoneyMovementTypeEnum;
    if (!MyMoneyCategoryMappingHelper.isKindAllowed(movementType, kind)) {
      throw new BadRequestException('The kind is not valid for this category type');
    }
    if (movementType === MyMoneyMovementTypeEnum.Saving && (request.accountId !== null || request.loanId !== null)) {
      throw new BadRequestException('A savings category can only be linked to a savings goal');
    }

    const classification = MyMoneyCategoryMappingHelper.normalize(kind, request.isEssential, request.isExtraordinary);
    const target = kind === MyMoneyCategoryKind.Transfer
      ? await this.validateTarget(request.userId, request.accountId, request.savingsGoalId, request.loanId, false)
      : new MyMoneyLinkTarget(null, null, null);

    const [mapping, counts, budgeted] = await Promise.all([
      this.categoryMappingAccessService.update(new UpdateMyMoneyCategoryMappingAccessRequest(
        request.id,
        request.userId,
        classification.kind,
        classification.isEssential,
        classification.isExtraordinary,
        target,
      )),
      this.importedMovementAccessService.countByCategory(request.userId),
      this.budgetedCategories(request.userId),
    ]);
    return this.mapCategoryToModel(mapping, counts, budgeted);
  };

  // ==================== DESCRIPCIONES ====================

  public getDescriptionRules = async (userId: number): Promise<MyMoneyDescriptionRuleModel[]> => {
    const rules = await this.descriptionRuleAccessService.getAll(userId);
    return rules.map(this.mapRuleToModel);
  };

  public upsertDescriptionRule = async (request: UpsertMyMoneyDescriptionRuleRequest): Promise<MyMoneyDescriptionRuleModel> => {
    const pattern = request.pattern.trim().replace(/\s+/g, ' ');
    if (!pattern) throw new BadRequestException('Pattern is required');

    const target = await this.validateTarget(request.userId, request.accountId, request.savingsGoalId, request.loanId, true);
    const accessRequest = new UpsertMyMoneyDescriptionRuleAccessRequest(request.id, request.userId, pattern, target);
    const rule = request.id === null
      ? await this.descriptionRuleAccessService.create(accessRequest)
      : await this.descriptionRuleAccessService.update(accessRequest);
    return this.mapRuleToModel(rule);
  };

  public deleteDescriptionRule = async (id: number, userId: number): Promise<void> => {
    await this.descriptionRuleAccessService.delete(id, userId);
  };

  // A lo sumo un destino (exactamente uno si required) y tiene que ser del usuario: getById responde
  // NotFound si la cuenta, el ahorro o el préstamo no existe o es de otro usuario.
  private validateTarget = async (
    userId: number,
    accountId: number | null,
    savingsGoalId: number | null,
    loanId: number | null,
    required: boolean,
  ): Promise<MyMoneyLinkTarget> => {
    const count = [accountId, savingsGoalId, loanId].filter(id => id !== null).length;
    if (count > 1) throw new BadRequestException('Only one of account, savings goal or loan can be linked');
    if (required && count === 0) throw new BadRequestException('An account, savings goal or loan is required');

    if (accountId !== null) await this.accountAccessService.getById(accountId, userId);
    if (savingsGoalId !== null) await this.savingsGoalAccessService.getById(savingsGoalId, userId);
    if (loanId !== null) await this.loanAccessService.getById(loanId, userId);
    return new MyMoneyLinkTarget(accountId, savingsGoalId, loanId);
  };

  private toUpsertRequest = (userId: number, values: MyMoneyImportPlan['toCreate'][number]): UpsertImportedMovementAccessRequest =>
    new UpsertImportedMovementAccessRequest(
      userId,
      values.externalId,
      values.categoryExternalId,
      values.date,
      values.movementType,
      values.amount,
      values.note,
    );

  private mapCategoryToModel = (
    mapping: MyMoneyCategoryMappingAccessModel,
    counts: Map<string, number>,
    budgeted: Set<string> = new Set(),
  ): MyMoneyCategoryMappingModel =>
    new MyMoneyCategoryMappingModel(
      mapping.id,
      mapping.categoryExternalId,
      mapping.categoryName,
      mapping.movementType,
      mapping.kind,
      mapping.isEssential,
      mapping.isExtraordinary,
      mapping.target.accountId,
      mapping.target.savingsGoalId,
      mapping.target.loanId,
      mapping.needsReview,
      counts.get(mapping.categoryExternalId) ?? 0,
      budgeted.has(mapping.categoryExternalId),
    );

  private mapRuleToModel = (rule: MyMoneyDescriptionRuleAccessModel): MyMoneyDescriptionRuleModel =>
    new MyMoneyDescriptionRuleModel(
      rule.id,
      rule.pattern,
      rule.target.accountId,
      rule.target.savingsGoalId,
      rule.target.loanId,
    );
}
