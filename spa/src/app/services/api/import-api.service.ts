import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { MyMoneyPreviewApiModel } from '../../models/api/imports/mymoney-preview-api.model';
import { MyMoneyImportResultApiModel } from '../../models/api/imports/mymoney-import-api.model';
import {
  ApplyMyMoneyPayoutApiRequest,
  ApplyMyMoneyReconciliationApiRequest,
  MyMoneyPayoutApplyResultApiModel,
  MyMoneyReconciliationApiModel,
  MyMoneyReconciliationApplyResultApiModel,
} from '../../models/api/imports/mymoney-reconciliation-api.model';
import {
  MyMoneyCategoryMappingApiModel,
  MyMoneyCategorySyncApiModel,
  MyMoneyDescriptionRuleApiModel,
  UpdateMyMoneyCategoryMappingApiRequest,
  UpsertMyMoneyDescriptionRuleApiRequest,
} from '../../models/api/imports/mymoney-mapping-api.model';

@Injectable({ providedIn: 'root' })
export class ImportApiService {
  private readonly section = 'imports';

  constructor(private readonly httpClient: HttpClient) {}

  // Sube el export de MyMoney y devuelve el resumen; no guarda nada (#230)
  previewMyMoney = (file: File): Observable<MyMoneyPreviewApiModel> =>
    this.httpClient.post<MyMoneyPreviewApiModel>(`${this.section}/mymoney/preview`, this.toFormData(file));

  // Guarda los movimientos del rango del archivo sin duplicar (#232)
  importMyMoney = (file: File): Observable<MyMoneyImportResultApiModel> =>
    this.httpClient.post<MyMoneyImportResultApiModel>(`${this.section}/mymoney`, this.toFormData(file));

  // ==================== CONCILIACIÓN (#233) ====================

  getReconciliation = (month: string): Observable<MyMoneyReconciliationApiModel> =>
    this.httpClient.get<MyMoneyReconciliationApiModel>(`${this.section}/mymoney/reconciliation`, { params: { month } });

  applyReconciliation = (request: ApplyMyMoneyReconciliationApiRequest): Observable<MyMoneyReconciliationApplyResultApiModel> =>
    this.httpClient.post<MyMoneyReconciliationApplyResultApiModel>(`${this.section}/mymoney/reconciliation`, request);

  // Concilia un retiro con el cobro de su ahorro; con registerPayout, antes registra el cobro (#286)
  applyPayout = (request: ApplyMyMoneyPayoutApiRequest): Observable<MyMoneyPayoutApplyResultApiModel> =>
    this.httpClient.post<MyMoneyPayoutApplyResultApiModel>(`${this.section}/mymoney/reconciliation/payout`, request);

  // "No corresponde": la transferencia no paga ninguna cuota; devuelve la conciliación del mes actualizada
  ignoreReconciliation = (month: string, importedMovementId: number): Observable<MyMoneyReconciliationApiModel> =>
    this.httpClient.post<MyMoneyReconciliationApiModel>(`${this.section}/mymoney/reconciliation/${importedMovementId}/ignore`, { month });

  unreconcile = (importedMovementId: number): Observable<unknown> =>
    this.httpClient.delete(`${this.section}/mymoney/reconciliation/${importedMovementId}`);

  // ==================== MAPEO (#231) ====================

  getCategoryMappings = (): Observable<MyMoneyCategoryMappingApiModel[]> =>
    this.httpClient.get<MyMoneyCategoryMappingApiModel[]>(`${this.section}/mymoney/category-mappings`);

  // Agrega las categorías nuevas del export y actualiza los nombres
  syncCategoryMappings = (file: File): Observable<MyMoneyCategorySyncApiModel> =>
    this.httpClient.post<MyMoneyCategorySyncApiModel>(`${this.section}/mymoney/category-mappings/sync`, this.toFormData(file));

  updateCategoryMapping = (id: number, request: UpdateMyMoneyCategoryMappingApiRequest): Observable<MyMoneyCategoryMappingApiModel> =>
    this.httpClient.put<MyMoneyCategoryMappingApiModel>(`${this.section}/mymoney/category-mappings/${id}`, request);

  // Solo categorías sin movimientos ni tope vigente
  deleteCategoryMapping = (id: number): Observable<unknown> =>
    this.httpClient.delete(`${this.section}/mymoney/category-mappings/${id}`);

  getDescriptionRules = (): Observable<MyMoneyDescriptionRuleApiModel[]> =>
    this.httpClient.get<MyMoneyDescriptionRuleApiModel[]>(`${this.section}/mymoney/description-rules`);

  createDescriptionRule = (request: UpsertMyMoneyDescriptionRuleApiRequest): Observable<MyMoneyDescriptionRuleApiModel> =>
    this.httpClient.post<MyMoneyDescriptionRuleApiModel>(`${this.section}/mymoney/description-rules`, request);

  updateDescriptionRule = (id: number, request: UpsertMyMoneyDescriptionRuleApiRequest): Observable<MyMoneyDescriptionRuleApiModel> =>
    this.httpClient.put<MyMoneyDescriptionRuleApiModel>(`${this.section}/mymoney/description-rules/${id}`, request);

  deleteDescriptionRule = (id: number): Observable<unknown> =>
    this.httpClient.delete(`${this.section}/mymoney/description-rules/${id}`);

  private toFormData(file: File): FormData {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return formData;
  }
}
