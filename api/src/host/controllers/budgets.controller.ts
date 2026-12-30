import { Body, Controller, Get, Inject, Param, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUserService } from '../services/current-user.service';
import { PrivateEndpointGuard } from '../guards/private-endpoint.guard';
import { BudgetManagerService } from '../../manager/services/budget-manager.service';
import { BUDGET_TOKENS } from '../../utility/constants/injection-tokens.const';
import { BudgetSummaryModel } from '../../manager/models/budgets';
import { SaveBudgetApiRequest } from '../models/budgets';
import { MessageModel } from '../models/message.model';

// Presupuesto mensual por categoría de MyMoney (#309). today = fecha local del usuario
@Controller('budgets')
@UseGuards(PrivateEndpointGuard)
export class BudgetsController {
  constructor(
    private readonly currentUserService: CurrentUserService,

    @Inject(BUDGET_TOKENS.MANAGER_SERVICE)
    private readonly budgetManagerService: BudgetManagerService,
  ) {}

  @Get('summary')
  async getSummary(@Query('today') today?: string, @Query('month') month?: string): Promise<BudgetSummaryModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.budgetManagerService.getSummary(userId, this.toToday(today), month || undefined);
  }

  @Put(':categoryExternalId')
  async setBudget(
    @Param('categoryExternalId') categoryExternalId: string,
    @Body() apiRequest: SaveBudgetApiRequest,
  ): Promise<MessageModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    const amount = apiRequest.amount === null || apiRequest.amount === undefined ? null : Number(apiRequest.amount);
    await this.budgetManagerService.setBudget(userId, categoryExternalId, amount, apiRequest.fromMonth);
    return new MessageModel('Budget saved successfully');
  }

  private toToday = (today?: string): string =>
    today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
}
