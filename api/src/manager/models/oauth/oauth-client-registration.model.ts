// Respuesta del registro dinámico (RFC 7591 §3.2.1)
export interface OAuthClientRegistrationModel {
  client_id: string;
  client_id_issued_at: number;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: 'none';
}
