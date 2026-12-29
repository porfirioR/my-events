import { IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Crear o editar un bien (#308)
export class SaveAssetApiRequest {
  @IsInt()
  @Min(1)
  currencyId: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  // 1 Vehicle, 2 RealEstate, 3 Other
  @IsInt()
  @IsIn([1, 2, 3])
  assetType: number;

  @Matches(DATE_PATTERN)
  purchaseDate: string;

  @IsInt()
  @Min(1)
  purchasePrice: number;

  // 1 Manual, 2 Depreciation
  @IsInt()
  @IsIn([1, 2])
  valuationMethod: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  currentValue?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  annualDepreciationPercentage?: number | null;

  @IsOptional()
  @Matches(DATE_PATTERN)
  soldDate?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  salePrice?: number | null;

  @IsOptional()
  @IsString()
  notes?: string | null;
}
