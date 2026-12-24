import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { PrivateEndpointGuard } from '../guards/private-endpoint.guard';
import { CurrentUserService } from '../services/current-user.service';
import { OAuthManagerService } from '../../manager/services/oauth-manager.service';
import { OAuthConsentModel, OAuthError } from '../../manager/models/oauth';
import { OAuthConsentDecisionApiRequest, OAuthConsentDecisionApiResponse } from '../models/oauth';
import { OAUTH_TOKENS } from '../../utility/constants/injection-tokens.const';

// Pantalla de consentimiento del conector de Claude (#236), con la sesión del SPA. El resto del servidor
// OAuth (registro, /authorize, /token) vive en la Function App del MCP; comparten la base.
@Controller('oauth')
@UseGuards(PrivateEndpointGuard)
export class OAuthController {
  constructor(
    private readonly currentUserService: CurrentUserService,
    @Inject(OAUTH_TOKENS.MANAGER_SERVICE)
    private readonly oauthManagerService: OAuthManagerService,
  ) {}

  // Qué cliente pide acceso, con los mismos parámetros que recibió la pantalla
  @Get('consent')
  async getConsent(@Query() query: Record<string, string>): Promise<OAuthConsentModel> {
    return this.mapOAuthError(() => this.oauthManagerService.getConsent(this.toParams(query)));
  }

  @Post('consent')
  @HttpCode(200)
  async decideConsent(@Body() apiRequest: OAuthConsentDecisionApiRequest): Promise<OAuthConsentDecisionApiResponse> {
    const userId = await this.currentUserService.getCurrentUserId();
    const redirectUrl = await this.mapOAuthError(() =>
      this.oauthManagerService.decideConsent(userId, new URLSearchParams(apiRequest.query), apiRequest.approved),
    );
    return new OAuthConsentDecisionApiResponse(redirectUrl);
  }

  // Un pedido inválido (cliente desconocido, redirect_uri no registrada) se muestra en la pantalla. Siempre
  // 400 y nunca 401: el SPA trata cualquier 401 como sesión vencida y cerraría la sesión del usuario.
  private mapOAuthError = async <T>(action: () => Promise<T>): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      if (error instanceof OAuthError) {
        throw new HttpException({ error: error.error, description: error.description }, error.status >= 500 ? error.status : HttpStatus.BAD_REQUEST);
      }
      throw error;
    }
  };

  private toParams = (query: Record<string, string>): URLSearchParams => {
    const params = new URLSearchParams();
    Object.entries(query ?? {}).forEach(([key, value]) => typeof value === 'string' && params.set(key, value));
    return params;
  };
}
