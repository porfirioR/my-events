import { RecurringExpenseDecisionAccessModel } from './recurring-expense-decision-access.model';

export interface IRecurringExpenseDecisionAccessService {
  getAll(userId: number): Promise<RecurringExpenseDecisionAccessModel[]>;
  // Crea o reemplaza la decisión del gasto
  upsert(userId: number, key: string, status: number, name: string | null): Promise<void>;
}
