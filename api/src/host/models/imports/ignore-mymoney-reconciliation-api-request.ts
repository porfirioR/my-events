import { Matches } from 'class-validator';

// Marcar una transferencia de MyMoney como "No corresponde" a ninguna cuota: el mes es el que muestra la pantalla
export class IgnoreMyMoneyReconciliationApiRequest {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month: string;
}
