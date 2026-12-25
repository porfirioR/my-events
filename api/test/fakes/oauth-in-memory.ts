import {
  CreateOAuthAuthorizationCodeAccessRequest,
  IOAuthAuthorizationCodeAccessService,
  IOAuthClientAccessService,
  IOAuthGrantAccessService,
  OAuthAuthorizationCodeAccessModel,
  OAuthClientAccessModel,
  OAuthConnectionAccessModel,
  OAuthGrantAccessModel,
  OAuthRefreshTokenAccessModel,
} from '../../src/access/contract/oauth';

// Tablas OAuth en memoria para los tests (#236): mismas reglas que los servicios de Supabase,
// incluido el "marcar usado solo si no estaba usado" de códigos y refresh tokens.
export class OAuthInMemoryStore {
  clients: OAuthClientAccessModel[] = [];
  codes: ({ -readonly [K in keyof CreateOAuthAuthorizationCodeAccessRequest]: CreateOAuthAuthorizationCodeAccessRequest[K] } & { id: number; usedAt: Date | null })[] = [];
  grants: { id: number; userId: number; clientId: number; lastUsedAt: Date | null; revokedAt: Date | null; dateCreated: Date }[] = [];
  refreshTokens: { id: number; grantId: number; tokenHash: string; expiresAt: Date; usedAt: Date | null }[] = [];
  private nextId = 1;

  readonly clientAccess: IOAuthClientAccessService = {
    create: async (clientId, clientName, redirectUris) => {
      const client = new OAuthClientAccessModel(this.nextId++, clientId, clientName, redirectUris, new Date());
      this.clients.push(client);
      return client;
    },
    getByClientId: async clientId => this.clients.find(c => c.clientId === clientId) ?? null,
  };

  readonly codeAccess: IOAuthAuthorizationCodeAccessService = {
    create: async request => {
      this.codes.push({ ...request, id: this.nextId++, usedAt: null });
    },
    consume: async codeHash => {
      const code = this.codes.find(c => c.codeHash === codeHash && !c.usedAt);
      if (!code) return null;
      code.usedAt = new Date();
      return new OAuthAuthorizationCodeAccessModel(code.id, code.clientId, code.userId, code.redirectUri, code.codeChallenge, code.resource, code.expiresAt);
    },
  };

  readonly grantAccess: IOAuthGrantAccessService = {
    create: async (userId, clientId) => {
      const grant = { id: this.nextId++, userId, clientId, lastUsedAt: new Date(), revokedAt: null, dateCreated: new Date() };
      this.grants.push(grant);
      return this.grantModel(grant);
    },
    getById: async id => {
      const grant = this.grants.find(g => g.id === id);
      return grant ? this.grantModel(grant) : null;
    },
    getActiveByUserId: async userId =>
      this.grants
        .filter(g => g.userId === userId && !g.revokedAt)
        .sort((a, b) => (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0))
        .map(g => {
          const client = this.clients.find(c => c.id === g.clientId);
          return new OAuthConnectionAccessModel(g.id, client?.clientName ?? '', client?.redirectUris ?? [], g.lastUsedAt, g.dateCreated);
        }),
    touch: async id => {
      const grant = this.grants.find(g => g.id === id);
      if (grant) grant.lastUsedAt = new Date();
    },
    revoke: async id => {
      const grant = this.grants.find(g => g.id === id);
      if (grant && !grant.revokedAt) grant.revokedAt = new Date();
    },
    createRefreshToken: async (grantId, tokenHash, expiresAt) => {
      this.refreshTokens.push({ id: this.nextId++, grantId, tokenHash, expiresAt, usedAt: null });
    },
    consumeRefreshToken: async tokenHash => {
      const token = this.refreshTokens.find(t => t.tokenHash === tokenHash && !t.usedAt);
      if (!token) return null;
      token.usedAt = new Date();
      return new OAuthRefreshTokenAccessModel(token.id, token.grantId, token.expiresAt, token.usedAt);
    },
    getRefreshToken: async tokenHash => {
      const token = this.refreshTokens.find(t => t.tokenHash === tokenHash);
      return token ? new OAuthRefreshTokenAccessModel(token.id, token.grantId, token.expiresAt, token.usedAt) : null;
    },
  };

  private grantModel = (grant: OAuthInMemoryStore['grants'][number]): OAuthGrantAccessModel =>
    new OAuthGrantAccessModel(grant.id, grant.userId, grant.clientId, grant.lastUsedAt, grant.revokedAt, grant.dateCreated);
}
