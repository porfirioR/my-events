import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  CreateOAuthAuthorizationCodeAccessRequest,
  IOAuthAuthorizationCodeAccessService,
  IOAuthClientAccessService,
  IOAuthGrantAccessService,
  OAuthClientAccessModel,
  OAuthGrantAccessModel,
} from '../../access/contract/oauth';
import { JWT_TOKEN, SPA_URL } from '../../utility/constants';
import { OAUTH_TOKENS } from '../../utility/constants/injection-tokens.const';
import { TokenGenerator } from '../../utility/helpers/token-generator.helper';
import {
  OAUTH_ACCESS_TOKEN_SECONDS,
  OAUTH_CODE_MINUTES,
  OAUTH_CONSENT_SPA_PATH,
  OAUTH_REFRESH_TOKEN_DAYS,
  OAUTH_SCOPE,
  OAuthAuthorizeParams,
  OAuthHelper,
} from '../../utility/helpers/oauth.helper';
import { OAuthAccessTokenUser, OAuthClientRegistrationModel, OAuthConnectionModel, OAuthConsentModel, OAuthError, OAuthTokenModel } from '../models/oauth';
import { UserManagerService } from './user-manager.service';

// Último uso de una conexión: se actualiza como mucho cada 10 minutos para no escribir en cada llamada
const TOUCH_EVERY_MS = 10 * 60 * 1000;

interface AccessTokenPayload {
  sub: string;
  email: string;
  gid: number;
  client_id: string;
}

// Servidor de autorización OAuth 2.1 del conector de Claude (#236).
// Lo usan la Function App del MCP (metadata, registro, /authorize, /token, /revoke y verificar el access
// token) y el API principal (pantalla de consentimiento, con la sesión del SPA). Comparten la base.
@Injectable()
export class OAuthManagerService {
  private readonly logger = new Logger(OAuthManagerService.name);
  // Sin configuración global: cada firma y verificación pasa la clave propia del MCP
  private readonly jwtService = new JwtService();

  constructor(
    @Inject(OAUTH_TOKENS.CLIENT_ACCESS_SERVICE)
    private readonly clientAccessService: IOAuthClientAccessService,
    @Inject(OAUTH_TOKENS.AUTHORIZATION_CODE_ACCESS_SERVICE)
    private readonly codeAccessService: IOAuthAuthorizationCodeAccessService,
    @Inject(OAUTH_TOKENS.GRANT_ACCESS_SERVICE)
    private readonly grantAccessService: IOAuthGrantAccessService,
    private readonly userManagerService: UserManagerService,
    private readonly configService: ConfigService,
  ) {}

  // ==================== REGISTRO DINÁMICO (RFC 7591) ====================

  public register = async (body: unknown): Promise<OAuthClientRegistrationModel> => {
    const parsed = OAuthHelper.parseRegistration(body);
    if ('error' in parsed) throw new OAuthError(parsed.error, parsed.description);

    const client = await this.clientAccessService.create(OAuthHelper.randomToken(), parsed.registration.clientName, parsed.registration.redirectUris);
    return {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(client.dateCreated.getTime() / 1000),
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  };

  // ==================== AUTORIZACIÓN ====================

  // /authorize (Function del MCP): valida el pedido y manda al usuario a la pantalla de consentimiento del
  // SPA con los mismos parámetros. Hasta saber que la redirect_uri es del cliente, los errores se muestran
  // acá (OAuthError) y no se redirige: si no, cualquiera podría usar my-events para redirigir a otro sitio.
  public authorize = async (query: URLSearchParams, origin: string): Promise<string> => {
    const { params } = await this.validateAuthorizeRequest(query);
    if (params.resource !== null && params.resource !== OAuthHelper.mcpResource(origin)) {
      return OAuthHelper.redirectUrl(params.redirectUri, { error: 'invalid_target', error_description: 'unknown resource', state: params.state });
    }

    const spaUrl = this.configService.get<string>(SPA_URL);
    if (!spaUrl) throw new OAuthError('server_error', 'SPA URL is not configured', 500);
    const consent = new URL(OAUTH_CONSENT_SPA_PATH, spaUrl);
    query.forEach((value, key) => consent.searchParams.set(key, value));
    return consent.toString();
  };

  // Pantalla de consentimiento (API principal): qué cliente pide acceso
  public getConsent = async (query: URLSearchParams): Promise<OAuthConsentModel> => {
    const { client, params } = await this.validateAuthorizeRequest(query);
    return new OAuthConsentModel(client.clientName, new URL(params.redirectUri).host);
  };

  // El usuario tocó Permitir o Cancelar: devuelve a dónde redirigir. Permitir emite un código de un solo uso.
  public decideConsent = async (userId: number, query: URLSearchParams, approved: boolean): Promise<string> => {
    const { client, params } = await this.validateAuthorizeRequest(query);
    if (!approved) {
      return OAuthHelper.redirectUrl(params.redirectUri, { error: 'access_denied', state: params.state });
    }

    const code = OAuthHelper.randomToken();
    await this.codeAccessService.create(new CreateOAuthAuthorizationCodeAccessRequest(
      TokenGenerator.hashToken(code),
      client.id,
      userId,
      params.redirectUri,
      params.codeChallenge,
      params.resource,
      new Date(Date.now() + OAUTH_CODE_MINUTES * 60 * 1000),
    ));
    this.logger.log(`OAuth consent granted: user ${userId}, client ${client.id}`);
    return OAuthHelper.redirectUrl(params.redirectUri, { code, state: params.state });
  };

  // ==================== TOKENS ====================

  public token = async (form: URLSearchParams, origin: string): Promise<OAuthTokenModel> => {
    const grantType = form.get('grant_type');
    if (grantType === 'authorization_code') return this.exchangeCode(form, origin);
    if (grantType === 'refresh_token') return this.refresh(form, origin);
    throw new OAuthError('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token');
  };

  // RFC 7009: responde bien aunque el token no exista, para no revelar cuáles son válidos
  public revoke = async (form: URLSearchParams, origin: string): Promise<void> => {
    const token = form.get('token');
    if (!token) throw new OAuthError('invalid_request', 'token is required');

    const refreshToken = await this.grantAccessService.getRefreshToken(TokenGenerator.hashToken(token));
    if (refreshToken) {
      await this.grantAccessService.revoke(refreshToken.grantId);
      return;
    }
    const payload = await this.verifyAccessToken(token, origin);
    if (payload) await this.grantAccessService.revoke(payload.gid);
  };

  // Cada llamada al MCP: token firmado con la clave del MCP, para este recurso, de una conexión vigente
  public authenticate = async (authorization: string | null | undefined, origin: string): Promise<OAuthAccessTokenUser | null> => {
    if (typeof authorization !== 'string') return null;
    const [type, token] = authorization.split(' ');
    if (type !== 'Bearer' || !token) return null;

    const payload = await this.verifyAccessToken(token, origin);
    if (!payload) return null;
    const userId = Number(payload.sub);
    const grant = await this.grantAccessService.getById(payload.gid);
    if (!grant || grant.revokedAt || grant.userId !== userId) return null;

    if (!grant.lastUsedAt || Date.now() - grant.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
      await this.grantAccessService.touch(grant.id);
    }
    return { id: userId, email: payload.email, grantId: grant.id };
  };

  // ==================== APLICACIONES CONECTADAS (#291) ====================

  // Conexiones que todavía pueden usarse: sin revocar y con un refresh token que no venció. Cada renovación
  // actualiza lastusedat y emite un refresh de 30 días, así que si el último uso es más viejo que eso la
  // conexión ya no sirve (pasa con los "Authenticate" repetidos de Claude Code) y no se muestra.
  public getConnections = async (userId: number): Promise<OAuthConnectionModel[]> => {
    const minLastUse = Date.now() - OAUTH_REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000;
    const connections = await this.grantAccessService.getActiveByUserId(userId);
    return connections
      .filter(c => (c.lastUsedAt ?? c.dateCreated).getTime() >= minLastUse)
      .map(c => new OAuthConnectionModel(c.id, c.clientName, this.redirectHost(c.redirectUris), c.dateCreated, c.lastUsedAt));
  };

  // Revocar corta el acceso al instante: authenticate y refresh comprueban revokedat en cada pedido.
  // Una conexión de otro usuario responde igual que una que no existe, para no revelar ids ajenos.
  public revokeConnection = async (userId: number, grantId: number): Promise<void> => {
    const grant = await this.grantAccessService.getById(grantId);
    if (!grant || grant.userId !== userId || grant.revokedAt) {
      throw new NotFoundException('connectedApps.notFound');
    }
    await this.grantAccessService.revoke(grant.id);
    this.logger.log(`OAuth connection revoked by user ${userId}: grant ${grant.id}`);
  };

  // ==================== PRIVADOS ====================

  // Primer redirect_uri del cliente → su host sin puerto (Claude Code usa un puerto distinto cada vez)
  private redirectHost = (redirectUris: string[]): string => {
    try {
      return redirectUris.length ? new URL(redirectUris[0]).hostname : '';
    } catch {
      return '';
    }
  };

  private validateAuthorizeRequest = async (query: URLSearchParams): Promise<{ client: OAuthClientAccessModel; params: OAuthAuthorizeParams }> => {
    const parsed = OAuthHelper.parseAuthorizeParams(query);
    if ('error' in parsed) throw new OAuthError(parsed.error, parsed.description);

    const client = await this.clientAccessService.getByClientId(parsed.params.clientId);
    if (!client) throw new OAuthError('invalid_client', 'unknown client_id', 401);
    if (!client.redirectUris.includes(parsed.params.redirectUri)) throw new OAuthError('invalid_request', 'redirect_uri is not registered for this client');
    return { client, params: parsed.params };
  };

  private exchangeCode = async (form: URLSearchParams, origin: string): Promise<OAuthTokenModel> => {
    const code = form.get('code');
    const clientId = form.get('client_id');
    if (!code || !clientId) throw new OAuthError('invalid_request', 'code and client_id are required');

    // Se marca usado antes de comprobar nada: un código que falló una vez no se puede volver a probar
    const stored = await this.codeAccessService.consume(TokenGenerator.hashToken(code));
    if (!stored) throw new OAuthError('invalid_grant', 'invalid or already used code');
    if (stored.expiresAt.getTime() < Date.now()) throw new OAuthError('invalid_grant', 'expired code');

    const client = await this.requireClient(clientId);
    if (client.id !== stored.clientId) throw new OAuthError('invalid_grant', 'code was issued to another client');
    if (form.get('redirect_uri') !== stored.redirectUri) throw new OAuthError('invalid_grant', 'redirect_uri does not match');
    if (!OAuthHelper.verifyPkce(form.get('code_verifier'), stored.codeChallenge)) throw new OAuthError('invalid_grant', 'invalid code_verifier');
    this.requireResource(form.get('resource'), origin);
    this.requireResource(stored.resource, origin);

    const grant = await this.grantAccessService.create(stored.userId, client.id);
    return this.issueTokens(grant, client, origin);
  };

  private refresh = async (form: URLSearchParams, origin: string): Promise<OAuthTokenModel> => {
    const refreshToken = form.get('refresh_token');
    const clientId = form.get('client_id');
    if (!refreshToken || !clientId) throw new OAuthError('invalid_request', 'refresh_token and client_id are required');
    this.requireResource(form.get('resource'), origin);

    const tokenHash = TokenGenerator.hashToken(refreshToken);
    const stored = await this.grantAccessService.consumeRefreshToken(tokenHash);
    if (!stored) {
      // Un refresh ya usado que vuelve a aparecer: alguien tiene una copia. Se corta la conexión entera.
      const reused = await this.grantAccessService.getRefreshToken(tokenHash);
      if (reused) {
        await this.grantAccessService.revoke(reused.grantId);
        this.logger.warn(`OAuth refresh token reused: grant ${reused.grantId} revoked`);
      }
      throw new OAuthError('invalid_grant', 'invalid refresh_token');
    }
    if (stored.expiresAt.getTime() < Date.now()) throw new OAuthError('invalid_grant', 'expired refresh_token');

    const [client, grant] = await Promise.all([this.requireClient(clientId), this.grantAccessService.getById(stored.grantId)]);
    if (!grant || grant.revokedAt) throw new OAuthError('invalid_grant', 'connection revoked');
    if (grant.clientId !== client.id) throw new OAuthError('invalid_grant', 'refresh_token was issued to another client');

    await this.grantAccessService.touch(grant.id);
    return this.issueTokens(grant, client, origin);
  };

  private issueTokens = async (grant: OAuthGrantAccessModel, client: OAuthClientAccessModel, origin: string): Promise<OAuthTokenModel> => {
    const user = await this.userManagerService.getUserById(grant.userId);
    if (!user) throw new OAuthError('invalid_grant', 'user not found');

    const payload: AccessTokenPayload = { sub: String(user.id), email: user.email, gid: grant.id, client_id: client.clientId };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.accessTokenKey(),
      algorithm: 'HS256',
      expiresIn: OAUTH_ACCESS_TOKEN_SECONDS,
      audience: OAuthHelper.mcpResource(origin),
      issuer: origin,
    });

    const refreshToken = OAuthHelper.randomToken();
    await this.grantAccessService.createRefreshToken(
      grant.id,
      TokenGenerator.hashToken(refreshToken),
      new Date(Date.now() + OAUTH_REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000),
    );

    return { access_token: accessToken, token_type: 'Bearer', expires_in: OAUTH_ACCESS_TOKEN_SECONDS, refresh_token: refreshToken, scope: OAUTH_SCOPE };
  };

  private verifyAccessToken = async (token: string, origin: string): Promise<AccessTokenPayload | null> => {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.accessTokenKey(),
        algorithms: ['HS256'],
        audience: OAuthHelper.mcpResource(origin),
        issuer: origin,
      });
      return typeof payload.gid === 'number' && /^\d+$/.test(payload.sub ?? '') && typeof payload.email === 'string' ? payload : null;
    } catch {
      return null;
    }
  };

  private requireClient = async (clientId: string): Promise<OAuthClientAccessModel> => {
    const client = await this.clientAccessService.getByClientId(clientId);
    if (!client) throw new OAuthError('invalid_client', 'unknown client_id', 401);
    return client;
  };

  // RFC 8707: si el cliente dice para qué recurso quiere el token, tiene que ser este MCP
  private requireResource = (resource: string | null, origin: string): void => {
    if (resource !== null && resource !== OAuthHelper.mcpResource(origin)) throw new OAuthError('invalid_target', 'unknown resource');
  };

  private accessTokenKey = (): Buffer => {
    const secret = this.configService.get<string>(JWT_TOKEN);
    if (!secret) throw new OAuthError('server_error', 'token secret is not configured', 500);
    return OAuthHelper.accessTokenKey(secret);
  };
}
