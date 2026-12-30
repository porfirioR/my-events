import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  ParseIntPipe,
  Inject,
  Query,
} from '@nestjs/common';
import { CurrentUserService } from '../services/current-user.service';
import { PrivateEndpointGuard } from '../guards/private-endpoint.guard';
import { LoanManagerService } from '../../manager/services/loan-manager.service';
import { LOAN_TOKENS } from '../../utility/constants/injection-tokens.const';
import {
  LoanModel,
  LoanInstallmentModel,
  LoanPaymentModel,
  LoanEntityTermModel,
  CreateLoanRequest,
  UpdateLoanRequest,
  PayLoanInstallmentRequest,
  PayoffPlanModel,
} from '../../manager/models/loans';
import {
  CreateLoanApiRequest,
  UpdateLoanApiRequest,
  PayLoanInstallmentApiRequest,
} from '../models/loans';
import { MessageModel } from '../models/message.model';
import { AmortizationType } from '../../utility/enums/amortization-type.enum';
import { LoanDirection } from '../../utility/enums';

@Controller('loans')
@UseGuards(PrivateEndpointGuard)
export class LoansController {
  constructor(
    private readonly currentUserService: CurrentUserService,

    @Inject(LOAN_TOKENS.MANAGER_SERVICE)
    private readonly loanManagerService: LoanManagerService,
  ) {}

  // ==================== ENTITY TERMS ====================

  @Get('entity-terms')
  async getEntityTerms(): Promise<LoanEntityTermModel[]> {
    return await this.loanManagerService.getEntityTerms();
  }

  // ==================== LOANS ====================

  @Get()
  async getAllLoans(): Promise<LoanModel[]> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.loanManagerService.getAllLoans(userId);
  }

  // Plan para salir de deudas (#310): simulación, no guarda nada. today = fecha local del usuario
  @Get('payoff-plan')
  async getPayoffPlan(
    @Query('extra') extra?: string,
    @Query('currencyId') currencyId?: string,
    @Query('today') today?: string,
  ): Promise<PayoffPlanModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    const day = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
    return await this.loanManagerService.getPayoffPlan(userId, day, extra ? Number(extra) : 0, currencyId ? Number(currencyId) : undefined);
  }

  @Get(':id')
  async getLoanById(@Param('id', ParseIntPipe) id: number): Promise<LoanModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.loanManagerService.getLoanById(id, userId);
  }

  @Post()
  async createLoan(@Body() apiRequest: CreateLoanApiRequest): Promise<LoanModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    const amortType = [AmortizationType.Simple, AmortizationType.Flat].includes(apiRequest.amortizationType as AmortizationType)
      ? apiRequest.amortizationType
      : AmortizationType.French;
    const direction = +apiRequest.direction === LoanDirection.Lent ? LoanDirection.Lent : LoanDirection.Borrowed;

    const request = new CreateLoanRequest(
      userId,
      +apiRequest.currencyId,
      +apiRequest.loanTypeId,
      +apiRequest.loanEntityId,
      apiRequest.lenderCustomName ?? null,
      apiRequest.name,
      apiRequest.description ?? null,
      +apiRequest.principalAmount,
      this.toNumberOrNull(apiRequest.annualRatePercentage) ?? 0,
      +apiRequest.numberOfInstallments,
      this.toNumberOrNull(apiRequest.actualInstallmentAmount),
      this.toNumberOrNull(apiRequest.actualTotalAmount),
      amortType,
      new Date(apiRequest.startDate),
      this.toNumberOrNull(apiRequest.administrativeFees),
      this.toNumberOrNull(apiRequest.ivaPercentage),
      this.toNumberOrNull(apiRequest.insuranceAmount),
      direction,
      this.toNumberOrNull(apiRequest.totalRatePercentage),
    );

    return await this.loanManagerService.createLoan(request);
  }

  @Put(':id')
  async updateLoan(
    @Param('id', ParseIntPipe) id: number,
    @Body() apiRequest: UpdateLoanApiRequest,
  ): Promise<LoanModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    const request = new UpdateLoanRequest(
      id,
      userId,
      apiRequest.name,
      apiRequest.description ?? null,
      +apiRequest.loanTypeId,
      +apiRequest.statusId,
      this.toNumberOrNull(apiRequest.administrativeFees),
      this.toNumberOrNull(apiRequest.ivaPercentage),
      this.toNumberOrNull(apiRequest.insuranceAmount),
      apiRequest.lenderCustomName ?? null,
    );
    return await this.loanManagerService.updateLoan(request);
  }

  @Delete(':id')
  async deleteLoan(@Param('id', ParseIntPipe) id: number): Promise<MessageModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    await this.loanManagerService.deleteLoan(id, userId);
    return new MessageModel('Loan deleted successfully');
  }

  // ==================== INSTALLMENTS ====================

  @Get(':loanId/installments')
  async getInstallmentsByLoanId(
    @Param('loanId', ParseIntPipe) loanId: number,
  ): Promise<LoanInstallmentModel[]> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.loanManagerService.getInstallmentsByLoanId(loanId, userId);
  }

  @Post(':loanId/installments/:installmentId/pay')
  async payInstallment(
    @Param('loanId', ParseIntPipe) loanId: number,
    @Param('installmentId', ParseIntPipe) installmentId: number,
    @Body() apiRequest: PayLoanInstallmentApiRequest,
  ): Promise<LoanPaymentModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    const request = new PayLoanInstallmentRequest(
      userId,
      loanId,
      installmentId,
      +apiRequest.amount,
      apiRequest.description ?? null,
      apiRequest.paymentDate ? new Date(apiRequest.paymentDate) : null,
      this.toNumberOrNull(apiRequest.accountId),
    );
    return await this.loanManagerService.payInstallment(request);
  }

  @Put(':loanId/installments/:installmentId/skip')
  async skipInstallment(
    @Param('loanId', ParseIntPipe) loanId: number,
    @Param('installmentId', ParseIntPipe) installmentId: number,
  ): Promise<LoanInstallmentModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.loanManagerService.skipInstallment(installmentId, loanId, userId);
  }

  // ==================== PAYMENTS ====================

  @Get(':loanId/payments')
  async getPaymentsByLoanId(
    @Param('loanId', ParseIntPipe) loanId: number,
  ): Promise<LoanPaymentModel[]> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.loanManagerService.getPaymentsByLoanId(loanId, userId);
  }

  // Sin ValidationPipe global los números pueden llegar como string ("3" → 9 + "3" = "93" meses)
  private toNumberOrNull = (value: number | string | null | undefined): number | null =>
    value === null || value === undefined || value === '' ? null : +value;
}
