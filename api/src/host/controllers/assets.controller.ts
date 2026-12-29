import { Body, Controller, Delete, Get, Inject, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUserService } from '../services/current-user.service';
import { PrivateEndpointGuard } from '../guards/private-endpoint.guard';
import { AssetManagerService } from '../../manager/services/asset-manager.service';
import { ASSET_TOKENS } from '../../utility/constants/injection-tokens.const';
import { AssetModel, SaveAssetRequest } from '../../manager/models/assets';
import { SaveAssetApiRequest } from '../models/assets';
import { MessageModel } from '../models/message.model';

// Bienes no financieros (#308). today = fecha local del usuario para calcular el valor de hoy
@Controller('assets')
@UseGuards(PrivateEndpointGuard)
export class AssetsController {
  constructor(
    private readonly currentUserService: CurrentUserService,

    @Inject(ASSET_TOKENS.MANAGER_SERVICE)
    private readonly assetManagerService: AssetManagerService,
  ) {}

  @Get()
  async getAll(@Query('today') today?: string): Promise<AssetModel[]> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.assetManagerService.getAll(userId, this.toToday(today));
  }

  @Get(':id')
  async getById(@Param('id', ParseIntPipe) id: number, @Query('today') today?: string): Promise<AssetModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.assetManagerService.getById(id, userId, this.toToday(today));
  }

  @Post()
  async create(@Body() apiRequest: SaveAssetApiRequest, @Query('today') today?: string): Promise<AssetModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.assetManagerService.create(this.toRequest(null, userId, apiRequest), this.toToday(today));
  }

  @Put(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() apiRequest: SaveAssetApiRequest,
    @Query('today') today?: string,
  ): Promise<AssetModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return await this.assetManagerService.update(this.toRequest(id, userId, apiRequest), this.toToday(today));
  }

  @Delete(':id')
  async delete(@Param('id', ParseIntPipe) id: number): Promise<MessageModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    await this.assetManagerService.delete(id, userId);
    return new MessageModel('Asset deleted successfully');
  }

  private toRequest = (id: number | null, userId: number, apiRequest: SaveAssetApiRequest): SaveAssetRequest =>
    new SaveAssetRequest(
      id,
      userId,
      +apiRequest.currencyId,
      apiRequest.name,
      +apiRequest.assetType,
      apiRequest.purchaseDate,
      +apiRequest.purchasePrice,
      +apiRequest.valuationMethod,
      this.toNumberOrNull(apiRequest.currentValue),
      this.toNumberOrNull(apiRequest.annualDepreciationPercentage),
      apiRequest.soldDate || null,
      this.toNumberOrNull(apiRequest.salePrice),
      apiRequest.notes ?? null,
    );

  private toNumberOrNull = (value: unknown): number | null =>
    value === null || value === undefined || value === '' ? null : Number(value);

  private toToday = (today?: string): string =>
    today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
}
