import { getClientIp } from './client-ip.decorator';

describe('getClientIp', () => {
  it('usa el primer valor de x-forwarded-for', () => {
    expect(getClientIp({ headers: { 'x-forwarded-for': '190.1.2.3:5000, 10.0.0.1' } })).toBe('190.1.2.3:5000');
  });

  it('usa x-azure-clientip si no hay x-forwarded-for', () => {
    expect(getClientIp({ headers: { 'x-azure-clientip': '190.1.2.3' } })).toBe('190.1.2.3');
  });

  it('cae al socket en local', () => {
    expect(getClientIp({ headers: {}, socket: { remoteAddress: '::1' } })).toBe('::1');
  });

  it('no revienta sin socket ni headers (Azure Functions)', () => {
    expect(getClientIp({})).toBeNull();
  });
});
