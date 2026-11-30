import { createParamDecorator, ExecutionContext } from '@nestjs/common';

// IP del cliente sin depender de req.ip: bajo Azure Functions (@nestjs/azure-func-http) el request
// no tiene socket y el getter de Express revienta ("reading 'remoteAddress'"). Detrás del proxy de
// Azure la IP real viene en x-forwarded-for / x-azure-clientip.
export const getClientIp = (request: { headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }): string | null => {
  const header = (name: string): string | null => {
    const value = request.headers?.[name];
    const first = Array.isArray(value) ? value[0] : value;
    return first ? first.split(',')[0].trim() || null : null;
  };
  return header('x-forwarded-for') ?? header('x-azure-clientip') ?? request.socket?.remoteAddress ?? null;
};

export const ClientIp = createParamDecorator((_: unknown, context: ExecutionContext): string | null =>
  getClientIp(context.switchToHttp().getRequest()));
