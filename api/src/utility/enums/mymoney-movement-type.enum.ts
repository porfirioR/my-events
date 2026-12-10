// Tipo de una categoría o movimiento de MyMoney, guardado como SMALLINT.
// Saving (export v2, #286) solo existe en categorías: un movimiento de ahorro se guarda como Expense
// (aporte) o Income (retiro), así el resto del flujo no cambia.
export enum MyMoneyMovementTypeEnum {
  Expense = 1,
  Income = 2,
  Saving = 3,
}
