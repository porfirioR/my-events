import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ACCOUNT_TOKENS, FINANCIAL_INSTITUTION_TOKENS, LOAN_TOKENS } from '../../utility/constants/injection-tokens.const';
import { AccountManagerService } from './account-manager.service';
import { IFinancialInstitutionAccessService } from '../../access/contract/financial-institutions';
import {
  ILoanAccessService,
  ILoanInstallmentAccessService,
  ILoanPaymentAccessService,
  ILoanEntityTermAccessService,
  CreateLoanAccessRequest,
  UpdateLoanAccessRequest,
  CreateLoanInstallmentAccessRequest,
  CreateLoanPaymentAccessRequest,
  LoanAccessModel,
} from '../../access/contract/loans';
import {
  LoanModel,
  LoanInstallmentModel,
  LoanPaymentModel,
  LoanEntityTermModel,
  CreateLoanRequest,
  UpdateLoanRequest,
  PayLoanInstallmentRequest,
  PayoffPlanExcludedLoanModel,
  PayoffPlanLoanModel,
  PayoffPlanModel,
  PayoffPlanMonthModel,
  PayoffPlanMonthPaymentModel,
  PayoffPlanStrategyLoanModel,
  PayoffPlanStrategyModel,
} from '../models/loans';
import { DebtPayoffHelper, DebtPayoffLoan, DebtPayoffResult, DebtPayoffStrategy } from '../../utility/helpers/debt-payoff.helper';
import { LoanCalculatorHelper } from '../../utility/helpers/loan-calculator.helper';
import { SavingsCalculatorHelper } from '../../utility/helpers/savings-calculator.helper';
import { AmortizationType } from '../../utility/enums/amortization-type.enum';
import { LoanDirection } from '../../utility/enums';

@Injectable()
export class LoanManagerService {
  constructor(
    @Inject(LOAN_TOKENS.LOAN_ACCESS_SERVICE)
    private readonly loanAccessService: ILoanAccessService,

    @Inject(LOAN_TOKENS.INSTALLMENT_ACCESS_SERVICE)
    private readonly installmentAccessService: ILoanInstallmentAccessService,

    @Inject(LOAN_TOKENS.PAYMENT_ACCESS_SERVICE)
    private readonly paymentAccessService: ILoanPaymentAccessService,

    @Inject(LOAN_TOKENS.ENTITY_TERM_ACCESS_SERVICE)
    private readonly loanEntityTermAccessService: ILoanEntityTermAccessService,

    @Inject(FINANCIAL_INSTITUTION_TOKENS.ACCESS_SERVICE)
    private readonly financialInstitutionAccessService: IFinancialInstitutionAccessService,

    @Inject(ACCOUNT_TOKENS.MANAGER_SERVICE)
    private readonly accountManagerService: AccountManagerService,
  ) {}

  // ==================== ENTITY TERMS ====================

  public getEntityTerms = async (): Promise<LoanEntityTermModel[]> => {
    const terms = await this.loanEntityTermAccessService.getAll();
    return terms.map(t => new LoanEntityTermModel(t.id, t.loanEntityId, t.termMonths, t.annualRatePercentage));
  };

  // ==================== LOANS ====================

  public createLoan = async (request: CreateLoanRequest): Promise<LoanModel> => {
    // La entidad tiene que ser del sistema o propia del usuario (NotFound si no)
    await this.financialInstitutionAccessService.getById(request.loanEntityId, request.userId);

    if (request.direction === LoanDirection.Lent && !request.lenderCustomName?.trim()) {
      throw new BadRequestException('Debtor name is required for a lent loan');
    }

    const isFlat = request.amortizationType === AmortizationType.Flat;
    if (isFlat && (request.totalRatePercentage === null || request.totalRatePercentage < 0)) {
      throw new BadRequestException('Total rate percentage is required for flat amortization');
    }
    // En 'flat' la tasa anual es la equivalente de la total (columna DECIMAL(5,2): tope 999,99)
    const annualRatePercentage = isFlat
      ? Math.min(LoanCalculatorHelper.toEquivalentAnnualRate(request.totalRatePercentage!, request.numberOfInstallments), 999.99)
      : request.annualRatePercentage;
    const totalRatePercentage = isFlat ? request.totalRatePercentage : null;

    const calc = LoanCalculatorHelper.calculate(
      request.principalAmount,
      annualRatePercentage,
      request.numberOfInstallments,
      request.amortizationType,
      request.startDate,
      totalRatePercentage,
      request.currencyId,
    );

    const actualInstallment = request.actualInstallmentAmount ?? calc.calculatedInstallmentAmount;
    const actualTotal = request.actualTotalAmount ?? calc.calculatedTotalAmount;

    const expectedEndDate = SavingsCalculatorHelper.addMonths(request.startDate, request.numberOfInstallments);

    const accessRequest = new CreateLoanAccessRequest(
      request.userId,
      request.currencyId,
      request.loanTypeId,
      request.loanEntityId,
      request.lenderCustomName,
      request.name,
      request.description,
      request.principalAmount,
      annualRatePercentage,
      request.numberOfInstallments,
      calc.calculatedInstallmentAmount,
      calc.calculatedTotalInterest,
      calc.calculatedTotalAmount,
      actualInstallment,
      actualTotal,
      request.principalAmount,
      request.amortizationType,
      request.startDate,
      expectedEndDate,
      request.administrativeFees,
      request.ivaPercentage,
      request.insuranceAmount,
      request.direction,
      totalRatePercentage,
    );

    const loan = await this.loanAccessService.create(accessRequest);

    // Si el banco informa una cuota distinta a la calculada, las cuotas usan la real
    const schedule = LoanCalculatorHelper.applyActualAmounts(
      calc.schedule,
      request.actualInstallmentAmount ?? null,
      request.actualTotalAmount ?? null,
    );
    const installmentRequests = schedule.map(s =>
      new CreateLoanInstallmentAccessRequest(
        loan.id,
        s.installmentNumber,
        s.dueDate,
        s.totalAmount,
        s.principalAmount,
        s.interestAmount,
        s.remainingBalance,
      )
    );
    await this.installmentAccessService.createMany(installmentRequests);

    return this.mapToModel(loan);
  };

  public getAllLoans = async (userId: number): Promise<LoanModel[]> => {
    const loans = await this.loanAccessService.getAll(userId);
    return loans.map(this.mapToModel);
  };

  public getLoanById = async (id: number, userId: number): Promise<LoanModel> => {
    const loan = await this.loanAccessService.getById(id, userId);
    return this.mapToModel(loan);
  };

  public updateLoan = async (request: UpdateLoanRequest): Promise<LoanModel> => {
    // El nombre solo aplica a préstamos que lo usan (otorgados o de entidad "Otros"); en los demás queda null
    const current = await this.loanAccessService.getById(request.id, request.userId);
    const isLent = current.direction === LoanDirection.Lent;
    const lenderCustomName = request.lenderCustomName?.trim() || null;
    if (isLent && !lenderCustomName) {
      throw new BadRequestException('Debtor name is required for a lent loan');
    }
    const accessRequest = new UpdateLoanAccessRequest(
      request.id,
      request.userId,
      request.name,
      request.description,
      request.loanTypeId,
      request.statusId,
      request.administrativeFees,
      request.ivaPercentage,
      request.insuranceAmount,
      isLent || current.lenderCustomName ? lenderCustomName ?? current.lenderCustomName : null,
    );
    const loan = await this.loanAccessService.update(accessRequest);
    return this.mapToModel(loan);
  };

  public deleteLoan = async (id: number, userId: number): Promise<void> => {
    await this.loanAccessService.delete(id, userId);
  };

  // ==================== PLAN PARA SALIR DE DEUDAS (#310) ====================

  // Simula avalancha y bola de nieve con un extra mensual contra el cronograma actual, para los préstamos
  // recibidos en curso de una moneda. Los que tienen cuotas atrasadas o no tienen cronograma van aparte.
  // No modifica nada.
  public getPayoffPlan = async (userId: number, today: string, extra: number, currencyId?: number): Promise<PayoffPlanModel> => {
    if (!Number.isFinite(extra) || extra < 0) throw new BadRequestException('extra must be a number >= 0');
    const loans = (await this.loanAccessService.getAll(userId)).filter(l =>
      l.direction !== LoanDirection.Lent && (l.statusId === 1 || l.statusId === 3) && Number(l.currentBalance) > 0);
    const currencyIds = [...new Set(loans.map(l => l.currencyId))].sort((a, b) => a - b);
    // Por defecto la moneda con más deuda
    const debtOf = (id: number) => loans.filter(l => l.currencyId === id).reduce((sum, l) => sum + Number(l.currentBalance), 0);
    const target = currencyId && currencyIds.includes(currencyId)
      ? currencyId
      : [...currencyIds].sort((a, b) => debtOf(b) - debtOf(a))[0] ?? currencyId ?? 0;
    const inCurrency = loans.filter(l => l.currencyId === target);

    const pending = await this.installmentAccessService.getPendingByLoanIds(inCurrency.map(l => l.id));
    const dateKey = (date: Date | null) => (date ? new Date(date).toISOString().slice(0, 10) : null);
    const included: { loan: (typeof inCurrency)[number]; input: DebtPayoffLoan; next: number }[] = [];
    const excluded: PayoffPlanExcludedLoanModel[] = [];

    inCurrency.forEach(loan => {
      const installments = pending
        .filter(i => i.loanId === loan.id && dateKey(i.dueDate))
        .map(i => ({ dueDate: dateKey(i.dueDate)!, principal: Number(i.principalAmount), interest: Number(i.interestAmount), remainingBalance: Number(i.remainingBalance), total: Number(i.totalAmount) }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const overdue = installments.filter(i => i.dueDate < today);
      if (overdue.length > 0) {
        excluded.push(new PayoffPlanExcludedLoanModel(loan.id, loan.name, 'overdue', Number(loan.currentBalance), overdue.length, overdue.reduce((sum, i) => sum + i.total, 0)));
      } else if (installments.length === 0) {
        excluded.push(new PayoffPlanExcludedLoanModel(loan.id, loan.name, 'noSchedule', Number(loan.currentBalance), 0, 0));
      } else {
        included.push({
          loan,
          input: { loanId: loan.id, name: loan.name, annualRatePercentage: Number(loan.annualRatePercentage) || 0, installments },
          next: installments[0].total,
        });
      }
    });

    const month = today.slice(0, 7);
    const inputs = included.map(i => i.input);
    const results = (['current', 'avalanche', 'snowball'] as DebtPayoffStrategy[])
      .map(strategy => DebtPayoffHelper.simulate(inputs, extra, strategy, month));
    const current = results[0];

    return new PayoffPlanModel(
      target,
      currencyIds,
      extra,
      included.map(i => {
        const first = i.input.installments[0];
        return new PayoffPlanLoanModel(
          i.loan.id, i.loan.name, Math.round(first.remainingBalance + first.principal), i.input.annualRatePercentage, i.next,
          i.input.installments.at(-1)!.dueDate.slice(0, 7),
        );
      }).sort((a, b) => b.annualRatePercentage - a.annualRatePercentage || a.balance - b.balance),
      excluded,
      results.map(r => this.toPayoffStrategyModel(r, current)),
    );
  };

  private toPayoffStrategyModel = (result: DebtPayoffResult, current: DebtPayoffResult): PayoffPlanStrategyModel =>
    new PayoffPlanStrategyModel(
      result.strategy,
      result.debtFreeMonth,
      result.months,
      result.totalInterest,
      result.totalPaid,
      Math.max(0, current.totalInterest - result.totalInterest),
      Math.max(0, current.months - result.months),
      result.loans[0]?.payoffMonth ?? null,
      result.loans.map(l => new PayoffPlanStrategyLoanModel(l.loanId, l.name, l.payoffMonth, l.interest)),
      result.extraFromMonth,
      result.schedule.map(m => new PayoffPlanMonthModel(m.month, m.total, m.payments.map(p => new PayoffPlanMonthPaymentModel(p.loanId, p.amount, p.paidOff)))),
    );

  // ==================== INSTALLMENTS ====================

  public getInstallmentsByLoanId = async (loanId: number, userId: number): Promise<LoanInstallmentModel[]> => {
    await this.loanAccessService.getById(loanId, userId);
    const installments = await this.installmentAccessService.getByLoanId(loanId);
    return installments.map(this.mapInstallmentToModel);
  };

  public payInstallment = async (request: PayLoanInstallmentRequest): Promise<LoanPaymentModel> => {
    const loan = await this.loanAccessService.getById(request.loanId, request.userId);
    const installments = await this.installmentAccessService.getByLoanId(request.loanId);
    const installment = installments.find(i => i.id === request.installmentId);

    if (!installment) throw new NotFoundException(`Installment ${request.installmentId} not found`);
    if (installment.statusId !== 1) throw new BadRequestException('Installment is not in pending status');
    if (request.amount < 1) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    // Con cuenta, el saldo se ajusta antes de registrar el pago: si la cuenta no es válida no se marca nada.
    // Un otorgado es plata que entra (+); un recibido, plata que sale (−).
    if (request.accountId) {
      const delta = loan.direction === LoanDirection.Lent ? request.amount : -request.amount;
      await this.accountManagerService.applyMovement(request.userId, request.accountId, loan.currencyId, delta);
    }

    await this.installmentAccessService.markAsPaid(request.installmentId, request.amount, request.paymentDate);

    const newTotalPaid = loan.totalPaid + request.amount;
    const newBalance = Math.max(loan.currentBalance - installment.principalAmount, 0);
    await this.loanAccessService.updateBalance(request.loanId, request.userId, newBalance, newTotalPaid);

    const paymentAccessRequest = new CreateLoanPaymentAccessRequest(
      request.loanId,
      request.installmentId,
      request.amount,
      request.description,
      request.paymentDate,
      request.accountId,
    );
    const payment = await this.paymentAccessService.create(paymentAccessRequest);
    return this.mapPaymentToModel(payment);
  };

  public skipInstallment = async (installmentId: number, loanId: number, userId: number): Promise<LoanInstallmentModel> => {
    await this.loanAccessService.getById(loanId, userId);
    const updated = await this.installmentAccessService.markAsSkipped(installmentId);
    return this.mapInstallmentToModel(updated);
  };

  // ==================== PAYMENTS ====================

  public getPaymentsByLoanId = async (loanId: number, userId: number): Promise<LoanPaymentModel[]> => {
    await this.loanAccessService.getById(loanId, userId);
    const payments = await this.paymentAccessService.getByLoanId(loanId);
    return payments.map(this.mapPaymentToModel);
  };

  // ==================== MAPPERS ====================

  private mapToModel = (loan: LoanAccessModel): LoanModel =>
    new LoanModel(
      loan.id,
      loan.userId,
      loan.currencyId,
      loan.loanTypeId,
      loan.loanEntityId,
      loan.lenderCustomName,
      loan.name,
      loan.description,
      loan.principalAmount,
      loan.annualRatePercentage,
      loan.numberOfInstallments,
      loan.calculatedInstallmentAmount,
      loan.actualInstallmentAmount,
      loan.calculatedTotalInterest,
      loan.calculatedTotalAmount,
      loan.actualTotalAmount,
      loan.currentBalance,
      loan.totalPaid,
      loan.amortizationType,
      loan.statusId,
      loan.startDate,
      loan.expectedEndDate,
      loan.completedDate,
      loan.paidInstallmentsCount,
      loan.administrativeFees,
      loan.ivaPercentage,
      loan.insuranceAmount,
      loan.direction,
      loan.totalRatePercentage,
    );

  private mapInstallmentToModel = (i: any): LoanInstallmentModel =>
    new LoanInstallmentModel(
      i.id, i.loanId, i.installmentNumber, i.dueDate,
      i.totalAmount, i.principalAmount, i.interestAmount,
      i.remainingBalance, i.statusId, i.paidDate, i.paidAmount,
    );

  private mapPaymentToModel = (p: any): LoanPaymentModel =>
    new LoanPaymentModel(p.id, p.loanId, p.installmentId, p.amount, p.description, p.paymentDate, p.accountId ?? null);
}
