import { requestOrigin } from './request-origin.helper';

describe('requestOrigin', () => {
  it('usa x-forwarded-host y x-forwarded-proto detrás de Static Web Apps', () => {
    expect(requestOrigin({ host: 'interno:7071', 'x-forwarded-host': 'app.example.net', 'x-forwarded-proto': 'https' }))
      .toBe('https://app.example.net');
  });

  it('toma el primer valor cuando hay varios proxies', () => {
    expect(requestOrigin({ 'x-forwarded-host': 'app.example.net, otro', 'x-forwarded-proto': 'https,http' }))
      .toBe('https://app.example.net');
  });

  it('en local usa host con http', () => {
    expect(requestOrigin({ host: 'localhost:3000' })).toBe('http://localhost:3000');
  });

  it('un host público sin proto informado se asume https', () => {
    expect(requestOrigin({ host: 'app.example.net' })).toBe('https://app.example.net');
  });
});
