// Lo que el usuario decidió sobre un gasto recurrente detectado (#312). key = categoría|descripción
// normalizada. status 0 = sin decidir (solo renombrado), 1 = confirmado, 2 = ignorado (no vuelve a aparecer).
export class RecurringExpenseDecisionAccessModel {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly key: string,
    public readonly status: number,
    public readonly name: string | null,
  ) {}
}
