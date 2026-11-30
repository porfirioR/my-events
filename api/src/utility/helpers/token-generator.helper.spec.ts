import { TokenGenerator } from './token-generator.helper';

describe('TokenGenerator.hashToken', () => {
  it('es determinístico: el mismo token da el mismo hash (permite buscarlo en la base)', () => {
    const token = TokenGenerator.generateSecureToken(64);
    expect(TokenGenerator.hashToken(token)).toBe(TokenGenerator.hashToken(token));
  });

  it('no guarda el token en claro y entra en la columna (sha256 hex = 64 caracteres)', () => {
    const token = TokenGenerator.generateSecureToken(64);
    const hash = TokenGenerator.hashToken(token);
    expect(hash).not.toBe(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('tokens distintos dan hashes distintos', () => {
    expect(TokenGenerator.hashToken('a')).not.toBe(TokenGenerator.hashToken('b'));
  });
});
