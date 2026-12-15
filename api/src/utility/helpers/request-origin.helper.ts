// Origen público (https://host) con el que el cliente llamó al API. Detrás de Static Web Apps el host real
// llega en x-forwarded-host; en local alcanza con host.
export const requestOrigin = (headers: Record<string, string | string[] | undefined>): string => {
  const first = (value: string | string[] | undefined): string | undefined =>
    (Array.isArray(value) ? value[0] : value)?.split(',')[0].trim() || undefined;

  const host = first(headers['x-forwarded-host']) ?? first(headers['host']) ?? 'localhost';
  const proto = first(headers['x-forwarded-proto']) ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
};

