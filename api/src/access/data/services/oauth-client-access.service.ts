import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService, DbContextService } from '.';
import { TableEnum } from '../../../utility/enums';
import { OAuthHelper } from '../../../utility/helpers/oauth.helper';
import { IOAuthClientAccessService, OAuthClientAccessModel } from '../../contract/oauth';
import { OAuthClientEntity } from '../entities/oauth.entity';

@Injectable()
export class OAuthClientAccessService extends BaseAccessService implements IOAuthClientAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public create = async (clientId: string, clientName: string, redirectUris: string[]): Promise<OAuthClientAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthClients)
      .insert({ clientid: clientId, clientname: clientName, redirecturis: redirectUris })
      .select()
      .single<OAuthClientEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToModel(data);
  };

  public getByClientId = async (clientId: string): Promise<OAuthClientAccessModel | null> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.OAuthClients)
      .select()
      .eq('clientid', clientId)
      .maybeSingle<OAuthClientEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return data ? this.mapEntityToModel(data) : null;
  };

  private mapEntityToModel = (entity: OAuthClientEntity): OAuthClientAccessModel =>
    new OAuthClientAccessModel(entity.id, entity.clientid, entity.clientname, entity.redirecturis ?? [], OAuthHelper.fromDbTimestamp(entity.datecreated));
}
