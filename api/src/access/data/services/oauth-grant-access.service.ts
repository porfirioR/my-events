import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService, DbContextService } from '.';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { OAuthHelper } from '../../../utility/helpers/oauth.helper';
import { IOAuthGrantAccessService, OAuthConnectionAccessModel, OAuthGrantAccessModel, OAuthRefreshTokenAccessModel } from '../../contract/oauth';
import { OAuthClientEntity, OAuthGrantEntity, OAuthRefreshTokenEntity } from '../entities/oauth.entity';

// Conexión con su cliente embebido (FK oauthgrants.clientid → oauthclients.id)
type OAuthConnectionRow = Pick<OAuthGrantEntity, 'id' | 'lastusedat' | 'datecreated'> & {
  oauthclients: Pick<OAuthClientEntity, 'clientname' | 'redirecturis'> | null;
};

// Conexiones (oauthgrants) y sus refresh tokens (oauthrefreshtokens)
@Injectable()
export class OAuthGrantAccessService extends BaseAccessService implements IOAuthGrantAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public create = async (userId: number, clientId: number): Promise<OAuthGrantAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthGrants)
      .insert({ userid: userId, clientid: clientId, lastusedat: new Date().toISOString() })
      .select()
      .single<OAuthGrantEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapGrant(data);
  };

  public getById = async (id: number): Promise<OAuthGrantAccessModel | null> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthGrants)
      .select()
      .eq(DatabaseColumns.EntityId, id)
      .maybeSingle<OAuthGrantEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return data ? this.mapGrant(data) : null;
  };

  public getActiveByUserId = async (userId: number): Promise<OAuthConnectionAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthGrants)
      .select(`id, lastusedat, datecreated, ${TableEnum.OAuthClients}(clientname, redirecturis)`)
      .eq(DatabaseColumns.UserId, userId)
      .is('revokedat', null)
      .order('lastusedat', { ascending: false, nullsFirst: false })
      .returns<OAuthConnectionRow[]>();

    if (error) throw new InternalServerErrorException(error.message);
    return (data ?? []).map(row => new OAuthConnectionAccessModel(
      row.id,
      row.oauthclients?.clientname ?? '',
      row.oauthclients?.redirecturis ?? [],
      row.lastusedat ? OAuthHelper.fromDbTimestamp(row.lastusedat) : null,
      OAuthHelper.fromDbTimestamp(row.datecreated),
    ));
  };

  public touch = async (id: number): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.OAuthGrants)
      .update({ lastusedat: new Date().toISOString() })
      .eq(DatabaseColumns.EntityId, id);

    if (error) throw new InternalServerErrorException(error.message);
  };

  public revoke = async (id: number): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.OAuthGrants)
      .update({ revokedat: new Date().toISOString() })
      .eq(DatabaseColumns.EntityId, id)
      .is('revokedat', null);

    if (error) throw new InternalServerErrorException(error.message);
  };

  public createRefreshToken = async (grantId: number, tokenHash: string, expiresAt: Date): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.OAuthRefreshTokens)
      .insert({ grantid: grantId, tokenhash: tokenHash, expiresat: expiresAt.toISOString() });

    if (error) throw new InternalServerErrorException(error.message);
  };

  // UPDATE ... WHERE usedat IS NULL: dos renovaciones con el mismo token no pueden ganar las dos
  public consumeRefreshToken = async (tokenHash: string): Promise<OAuthRefreshTokenAccessModel | null> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthRefreshTokens)
      .update({ usedat: new Date().toISOString() })
      .eq('tokenhash', tokenHash)
      .is('usedat', null)
      .select()
      .maybeSingle<OAuthRefreshTokenEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return data ? this.mapRefreshToken(data) : null;
  };

  public getRefreshToken = async (tokenHash: string): Promise<OAuthRefreshTokenAccessModel | null> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthRefreshTokens)
      .select()
      .eq('tokenhash', tokenHash)
      .maybeSingle<OAuthRefreshTokenEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return data ? this.mapRefreshToken(data) : null;
  };

  private mapGrant = (entity: OAuthGrantEntity): OAuthGrantAccessModel =>
    new OAuthGrantAccessModel(
      entity.id,
      entity.userid,
      entity.clientid,
      entity.lastusedat ? OAuthHelper.fromDbTimestamp(entity.lastusedat) : null,
      entity.revokedat ? OAuthHelper.fromDbTimestamp(entity.revokedat) : null,
      OAuthHelper.fromDbTimestamp(entity.datecreated),
    );

  private mapRefreshToken = (entity: OAuthRefreshTokenEntity): OAuthRefreshTokenAccessModel =>
    new OAuthRefreshTokenAccessModel(
      entity.id,
      entity.grantid,
      OAuthHelper.fromDbTimestamp(entity.expiresat),
      entity.usedat ? OAuthHelper.fromDbTimestamp(entity.usedat) : null,
    );
}
