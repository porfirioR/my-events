// Error del protocolo OAuth (RFC 6749 §5.2): el host lo responde como { error, error_description }
export class OAuthError extends Error {
  constructor(
    public readonly error: string,
    public readonly description: string,
    public readonly status = 400,
  ) {
    super(`${error}: ${description}`);
  }
}
