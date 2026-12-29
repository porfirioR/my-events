// Tipos de bien no financiero (#308)
export enum AssetType {
  Vehicle = 1,
  RealEstate = 2,
  Other = 3,
}

export const AssetTypeLabels: Record<AssetType, string> = {
  [AssetType.Vehicle]: 'assets.typeVehicle',
  [AssetType.RealEstate]: 'assets.typeRealEstate',
  [AssetType.Other]: 'assets.typeOther',
};

export const AssetTypeIcons: Record<AssetType, string> = {
  [AssetType.Vehicle]: 'fa-car',
  [AssetType.RealEstate]: 'fa-house',
  [AssetType.Other]: 'fa-box',
};
