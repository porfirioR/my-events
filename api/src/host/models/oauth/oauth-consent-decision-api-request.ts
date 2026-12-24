import { IsBoolean, IsString, MaxLength } from 'class-validator';

// Permitir o Cancelar en la pantalla de consentimiento (#236). query: la query de /oauth/consent tal cual
// llegó desde /authorize (client_id, redirect_uri, code_challenge, state, resource...)
export class OAuthConsentDecisionApiRequest {
  @IsString()
  @MaxLength(4000)
  query: string;

  @IsBoolean()
  approved: boolean;
}
