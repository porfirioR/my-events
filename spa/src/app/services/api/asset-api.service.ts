import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AssetApiModel, SaveAssetApiRequest } from '../../models/api/assets';

// Bienes no financieros (#308). today = fecha local: el valor de hoy se calcula a ese día
@Injectable({ providedIn: 'root' })
export class AssetApiService {
  private readonly section = 'assets';

  constructor(private readonly httpClient: HttpClient) {}

  getAll = (today: string): Observable<AssetApiModel[]> =>
    this.httpClient.get<AssetApiModel[]>(`${this.section}`, { params: { today } });

  create = (request: SaveAssetApiRequest, today: string): Observable<AssetApiModel> =>
    this.httpClient.post<AssetApiModel>(`${this.section}`, request, { params: { today } });

  update = (id: number, request: SaveAssetApiRequest, today: string): Observable<AssetApiModel> =>
    this.httpClient.put<AssetApiModel>(`${this.section}/${id}`, request, { params: { today } });

  delete = (id: number): Observable<void> =>
    this.httpClient.delete<void>(`${this.section}/${id}`);
}
