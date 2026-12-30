// Fila de la tabla categorybudgets (#309). Supabase devuelve NUMERIC como string o number según el valor.
export interface CategoryBudgetEntity {
  id: number;
  userid: number;
  categoryexternalid: string;
  source: number;
  currencyid: number;
  amount: number | string | null;
  validfrom: string;
  datecreated: string;
  dateupdated: string;
}
