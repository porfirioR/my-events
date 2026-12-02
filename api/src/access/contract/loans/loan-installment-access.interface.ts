import { CreateLoanInstallmentAccessRequest } from './create-loan-installment-access-request';
import { LoanInstallmentAccessModel } from './loan-installment-access.model';

export interface ILoanInstallmentAccessService {
  createMany(requests: CreateLoanInstallmentAccessRequest[]): Promise<LoanInstallmentAccessModel[]>;
  getByLoanId(loanId: number): Promise<LoanInstallmentAccessModel[]>;
  // Cuotas pendientes de varios préstamos en una sola consulta, ordenadas por vencimiento
  getPendingByLoanIds(loanIds: number[]): Promise<LoanInstallmentAccessModel[]>;
  // Cuotas pendientes o pagadas (no omitidas) que vencen entre from y to ('YYYY-MM-DD', inclusive)
  getDueBetweenByLoanIds(loanIds: number[], from: string, to: string): Promise<LoanInstallmentAccessModel[]>;
  // Cuotas pagadas de varios préstamos (paginado), para reconstruir el saldo de cada mes (#229)
  getPaidByLoanIds(loanIds: number[]): Promise<LoanInstallmentAccessModel[]>;
  markAsPaid(id: number, paidAmount: number, paymentDate?: Date | null): Promise<LoanInstallmentAccessModel>;
  markAsSkipped(id: number): Promise<LoanInstallmentAccessModel>;
}
