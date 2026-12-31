// Avisos semanales ya enviados (#311): la clave identifica el aviso para no repetirlo
export interface ISentReminderAccessService {
  getKeys(userId: number): Promise<Set<string>>;
  // Registra los avisos enviados (los que ya estaban se ignoran)
  record(userId: number, keys: string[], sentAt: string): Promise<void>;
}
