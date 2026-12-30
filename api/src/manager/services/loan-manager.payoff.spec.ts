import { BadRequestException } from '@nestjs/common';
import { LoanManagerService } from './loan-manager.service';
import { LoanAccessModel, LoanInstallmentAccessModel } from '../../access/contract/loans';

const loan = (id: number, name: string, currencyId: number, balance: number, rate: number, direction = 1, statusId = 1) =>
  new LoanAccessModel(id, 7, currencyId, 1, 1, null, name, null, balance, rate, 12, 0, 0, 0, 0, 0, balance, 0, 'french',
    statusId, new Date('2026-01-01'), null, null, 0, null, null, null, direction, null);

let nextId = 1;
// Cuotas de capital fijo, sin interés para que las cuentas sean simples
const installments = (loanId: number, balance: number, firstDue: string, count: number): LoanInstallmentAccessModel[] => {
  const [year, month, day] = firstDue.split('-').map(Number);
  const capital = balance / count;
  return Array.from({ length: count }, (_, i) => new LoanInstallmentAccessModel(
    nextId++, loanId, i + 1, new Date(Date.UTC(year, month - 1 + i, day)), capital, capital, 0, balance - capital * (i + 1), 1, null, null));
};

const setup = (loans: LoanAccessModel[], pending: LoanInstallmentAccessModel[]) => {
  const loanAccess = { getAll: jest.fn().mockResolvedValue(loans) };
  const installmentAccess = { getPendingByLoanIds: jest.fn((ids: number[]) => Promise.resolve(pending.filter(i => ids.includes(i.loanId)))) };
  return new LoanManagerService(loanAccess as any, installmentAccess as any, {} as any, {} as any, {} as any, {} as any);
};

describe('LoanManagerService.getPayoffPlan', () => {
  it('simula solo lo que debo en curso de la moneda con más deuda; atrasados y sin cronograma van aparte', async () => {
    const service = setup([
      loan(1, 'Auto', 4, 1_200_000, 12),
      loan(2, 'Atrasado', 4, 500_000, 20),
      loan(3, 'Informal', 4, 300_000, 0),
      loan(4, 'Le presté', 4, 9_000_000, 0, 2),
      loan(5, 'Terminado', 4, 100_000, 0, 1, 2),
      loan(6, 'Dólares', 2, 1_000, 5),
    ], [
      ...installments(1, 1_200_000, '2027-01-10', 12),
      ...installments(2, 500_000, '2026-11-10', 5),
      ...installments(6, 1_000, '2027-01-10', 10),
    ]);

    const plan = await service.getPayoffPlan(7, '2026-12-30', 100_000);

    expect(plan.currencyId).toBe(4);
    expect(plan.currencyIds).toEqual([2, 4]);
    expect(plan.loans.map(l => [l.name, l.balance, l.monthlyPayment, l.lastDueMonth])).toEqual([['Auto', 1_200_000, 100_000, '2027-12']]);
    expect(plan.excluded.map(e => [e.name, e.reason, e.overdueCount, e.overdueAmount])).toEqual([
      ['Atrasado', 'overdue', 2, 200_000],
      ['Informal', 'noSchedule', 0, 0],
    ]);
    const [current, avalanche] = plan.strategies;
    expect(current).toMatchObject({ strategy: 'current', debtFreeMonth: '2027-12', monthsSaved: 0 });
    // El extra empieza en enero: 100.000 + 100.000 por mes
    expect(avalanche).toMatchObject({ strategy: 'avalanche', debtFreeMonth: '2027-06', monthsSaved: 6, firstPayoffMonth: '2027-06', extraFromMonth: '2027-01' });
    expect(avalanche.schedule[0]).toEqual({ month: '2027-01', total: 200_000, payments: [{ loanId: 1, amount: 200_000, paidOff: false }] });
  });

  it('se puede elegir otra moneda y rechaza un extra negativo', async () => {
    const service = setup([loan(1, 'Auto', 4, 1_200_000, 12), loan(6, 'Dólares', 2, 1_000, 5)], installments(6, 1_000, '2027-01-10', 10));
    expect((await service.getPayoffPlan(7, '2026-12-30', 0, 2)).loans.map(l => l.name)).toEqual(['Dólares']);
    await expect(service.getPayoffPlan(7, '2026-12-30', -1)).rejects.toBeInstanceOf(BadRequestException);
  });
});
