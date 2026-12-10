import { MyMoneyLinkTarget } from './mymoney-link-target';

export class CreateMyMoneyCategoryMappingAccessRequest {
  constructor(
    public readonly userId: number,
    public readonly categoryExternalId: string,
    public readonly categoryName: string,
    public readonly movementType: number,
    public readonly kind: number,
    public readonly isEssential: boolean,
    public readonly isExtraordinary: boolean,
    public readonly needsReview: boolean,
    // Destino heredado de la categoría anterior (#286); sin destino por defecto
    public readonly target: MyMoneyLinkTarget = new MyMoneyLinkTarget(null, null, null),
  ) {}
}
