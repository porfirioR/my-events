// Fila de la tabla recurringexpensedecisions (#312)
export interface RecurringExpenseDecisionEntity {
  id: number;
  userid: number;
  recurringkey: string;
  status: number;
  name: string | null;
  datecreated: string;
  dateupdated: string;
}
