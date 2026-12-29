import { IsBoolean, IsOptional, Matches } from 'class-validator';

// Marca o libera una cuenta o un ahorro retenido en una entidad intervenida (#316)
export class SetFrozenApiRequest {
  @IsBoolean()
  isFrozen: boolean;

  // Desde cuándo está retenida ('YYYY-MM-DD'); si no viene, desde hoy
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  frozenSince?: string;
}

// isFrozen puede llegar como string sin ValidationPipe global; today = fecha local del usuario
export const toFrozenSince = (apiRequest: SetFrozenApiRequest, today: string): string | null => {
  const isFrozen = apiRequest.isFrozen === true || (apiRequest.isFrozen as unknown) === 'true';
  return isFrozen ? apiRequest.frozenSince || today : null;
};
