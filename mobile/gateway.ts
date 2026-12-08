import { URL } from 'whatwg-url-without-unicode';

const HTTPS_AUTHORITY = /^https:\/\/[^/?#%\\@\s\u0000-\u001f\u007f]+/i;
const DNS_OR_IP = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const IPV6 = /^\[[a-f0-9:]+\]$/;

function parseHttpsUrl(value: string) {
  const authority = HTTPS_AUTHORITY.exec(value)?.[0];
  if (!authority || /[\s\\\u0000-\u001f\u007f]/.test(value)) return null;
  if (!/^[/?#]?$/.test(value.slice(authority.length, authority.length + 1))) return null;

  try {
    const url = new URL(authority.toLowerCase() + value.slice(authority.length));
    if (url.protocol !== 'https:' || url.username || url.password || url.port === '0') return null;
    if (!DNS_OR_IP.test(url.hostname) && !IPV6.test(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function normalizeGateway(value: string): string | null {
  const input = value.trim();
  const authority = HTTPS_AUTHORITY.exec(input)?.[0];
  if (!authority || !['', '/'].includes(input.slice(authority.length))) return null;
  return parseHttpsUrl(input)?.origin ?? null;
}

export function allowsGatewayNavigation(origin: string, url: string): boolean {
  return parseHttpsUrl(url)?.origin === origin;
}
