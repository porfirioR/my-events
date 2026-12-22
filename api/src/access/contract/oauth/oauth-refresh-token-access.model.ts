export class OAuthRefreshTokenAccessModel {
  constructor(
    public readonly id: number,
    public readonly grantId: number,
    public readonly expiresAt: Date,
    public readonly usedAt: Date | null,
  ) {}
}
