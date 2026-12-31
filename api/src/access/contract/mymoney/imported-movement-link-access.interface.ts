import { ImportedMovementLinkAccessModel } from './imported-movement-link-access.model';

// Exactamente uno de los tres, o ninguno con ignored
export interface InstallmentLinkRequest {
  savingsInstallmentId: number | null;
  loanInstallmentId: number | null;
  // Cobro del ahorro (retiro de MyMoney, #286)
  savingsGoalId?: number | null;
  // La transferencia no corresponde a ninguna cuota
  ignored?: boolean;
}

export interface IImportedMovementLinkAccessService {
  getAll(userId: number): Promise<ImportedMovementLinkAccessModel[]>;
  // Reemplaza lo conciliado con el movimiento (lista vacía = deshacer la conciliación)
  replaceForMovement(userId: number, importedMovementId: number, links: InstallmentLinkRequest[]): Promise<void>;
}
