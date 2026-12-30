import { IsInt, IsOptional, Matches, Min } from 'class-validator';

// Tope propio de una categoría desde un mes (#309). amount 0 = sin tope; null = usar el de MyMoney
export class SaveBudgetApiRequest {
  @IsOptional()
  @IsInt()
  @Min(0)
  amount: number | null;

  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  fromMonth: string;
}
