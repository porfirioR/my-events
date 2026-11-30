import * as crypto from 'crypto';

export class TokenGenerator {
  /**
   * Genera un token seguro usando crypto
   */
  static generateSecureToken(length: number = 64): string {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Hash SHA-256 (hex) de un token: en la base se guarda el hash, el token en claro solo viaja en el email.
   * Si alguien lee la tabla no puede usar los tokens vigentes.
   */
  static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Calcula la fecha de expiración
   */
  static calculateExpiry(hours?: number, days?: number): Date {
    const expiry = new Date();
    if (hours) {
      expiry.setHours(expiry.getHours() + hours);
    }
    if (days) {
      expiry.setDate(expiry.getDate() + days);
    }
    return expiry;
  }

  /**
   * Verifica si un token ha expirado
   */
  static isTokenExpired(expiresAt: Date): boolean {
    return new Date() > new Date(expiresAt);
  }
}
