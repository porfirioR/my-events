// Tope propio desde un mes 'YYYY-MM' (#309). amount 0 = sin tope; null = volver a usar el de MyMoney
export interface SaveBudgetApiRequest {
  amount: number | null;
  fromMonth: string;
}
