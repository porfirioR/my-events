import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

// Decisión sobre un gasto recurrente detectado (#312). name vacío o null = usar el nombre sugerido
export class SaveRecurringExpenseApiRequest {
  @IsString()
  @MaxLength(600)
  key: string;

  @IsIn(['pending', 'confirmed', 'ignored'])
  status: 'pending' | 'confirmed' | 'ignored';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string | null;
}
