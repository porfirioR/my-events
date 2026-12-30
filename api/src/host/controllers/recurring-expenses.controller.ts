import { Body, Controller, Get, Inject, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUserService } from '../services/current-user.service';
import { PrivateEndpointGuard } from '../guards/private-endpoint.guard';
import { RecurringExpenseManagerService } from '../../manager/services/recurring-expense-manager.service';
import { RECURRING_EXPENSE_TOKENS } from '../../utility/constants/injection-tokens.const';
import { RecurringExpensesSummaryModel } from '../../manager/models/recurring-expenses';
import { SaveRecurringExpenseApiRequest } from '../models/recurring-expenses';
import { MessageModel } from '../models/message.model';

// Gastos recurrentes detectados en MyMoney (#312). today = fecha local del usuario
@Controller('imports/mymoney/recurring-expenses')
@UseGuards(PrivateEndpointGuard)
export class RecurringExpensesController {
  constructor(
    private readonly currentUserService: CurrentUserService,

    @Inject(RECURRING_EXPENSE_TOKENS.MANAGER_SERVICE)
    private readonly recurringExpenseManagerService: RecurringExpenseManagerService,
  ) {}

  @Get()
  async getSummary(@Query('today') today?: string): Promise<RecurringExpensesSummaryModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.recurringExpenseManagerService.getSummary(userId, this.toToday(today));
  }

  @Put()
  async saveDecision(@Body() apiRequest: SaveRecurringExpenseApiRequest): Promise<MessageModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    await this.recurringExpenseManagerService.saveDecision(userId, apiRequest.key, apiRequest.status, apiRequest.name ?? null);
    return new MessageModel('Recurring expense saved successfully');
  }

  private toToday = (today?: string): string =>
    today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
}
