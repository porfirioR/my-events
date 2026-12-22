import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService, DbContextService } from '.';
import { TableEnum } from '../../../utility/enums';
import { OAuthHelper } from '../../../utility/helpers/oauth.helper';
import {
  CreateOAuthAuthorizationCodeAccessRequest,
  IOAuthAuthorizationCodeAccessService,
  OAuthAuthorizationCodeAccessModel,
} from '../../contract/oauth';
import { OAuthAuthorizationCodeEntity } from '../entities/oauth.entity';

@Injectable()
export class OAuthAuthorizationCodeAccessService extends BaseAccessService implements IOAuthAuthorizationCodeAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public create = async (request: CreateOAuthAuthorizationCodeAccessRequest): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.OAuthAuthorizationCodes)
      .insert({
        codehash: request.codeHash,
        clientid: request.clientId,
        userid: request.userId,
        redirecturi: request.redirectUri,
        codechallenge: request.codeChallenge,
        resource: request.resource,
        expiresat: request.expiresAt.toISOString(),
      });

    if (error) throw new InternalServerErrorException(error.message);
  };

  // UPDATE ... WHERE usedat IS NULL: la base garantiza que solo un canje lo consigue
  public consume = async (codeHash: string): Promise<OAuthAuthorizationCodeAccessModel | null> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthAuthorizationCodes)
      .update({ usedat: new Date().toISOString() })
      .eq('codehash', codeHash)
      .is('usedat', null)
      .select()
      .maybeSingle<OAuthAuthorizationCodeEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return data ? this.mapEntityToModel(data) : null;
  };

  private mapEntityToModel = (entity: OAuthAuthorizationCodeEntity): OAuthAuthorizationCodeAccessModel =>
    new OAuthAuthorizationCodeAccessModel(
      entity.id,
      entity.clientid,
      entity.userid,
      entity.redirecturi,
      entity.codechallenge,
      entity.resource,
      OAuthHelper.fromDbTimestamp(entity.expiresat),
    );
}
