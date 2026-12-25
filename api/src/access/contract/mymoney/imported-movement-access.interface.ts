import { ImportedMovementAccessModel } from './imported-movement-access.model';
import { UpsertImportedMovementAccessRequest } from './upsert-imported-movement-access-request';

export interface IImportedMovementAccessService {
  getAll(userId: number): Promise<ImportedMovementAccessModel[]>;
  // Movimientos con fecha entre from y to ('YYYY-MM-DD', inclusive)
  getBetween(userId: number, from: string, to: string): Promise<ImportedMovementAccessModel[]>;
  // Fecha ('YYYY-MM-DD') del movimiento importado más reciente hasta until, o null si no hay ninguno
  getLatestDate(userId: number, until: string): Promise<string | null>;
  // Cantidad de movimientos importados por categoría (id de MyMoney)
  countByCategory(userId: number): Promise<Map<string, number>>;
  upsertMany(requests: UpsertImportedMovementAccessRequest[]): Promise<void>;
  // Reescribe una fila existente (también su externalid): un movimiento recreado en MyMoney con otro id
  // conserva la fila y su conciliación (#286)
  updateById(id: number, request: UpsertImportedMovementAccessRequest): Promise<void>;
  deleteMany(ids: number[], userId: number): Promise<void>;
}
