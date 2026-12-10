import { IsBoolean, IsInt, Matches, Min } from 'class-validator';

// Conciliar un retiro de MyMoney con el cobro de su ahorro (#286)
export class ApplyMyMoneyPayoutApiRequest {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month: string;

  @IsInt()
  @Min(1)
  importedMovementId: number;

  @IsInt()
  @Min(1)
  savingsGoalId: number;

  // Registrar antes el cobro en my-events (ahorro cobrado en MyMoney y no en my-events)
  @IsBoolean()
  registerPayout: boolean;
}
