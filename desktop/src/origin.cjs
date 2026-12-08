'use strict';

function parseHttpsUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function normalizeOrigin(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  const input = value.trim();
  // Require a literal HTTPS authority, with only an optional port and root slash.
  if (!/^https:\/\/(?:\[[0-9a-f:.]+\]|[^/:?#@%\s\\[\]\x00-\x1f\x7f]+)(?::[0-9]+)?\/?$/i.test(input)) {
    return null;
  }
  return parseHttpsUrl(input)?.origin ?? null;
}

function isGatewayUrl(value, origin) {
  const url = parseHttpsUrl(value);
  return url !== null && url.origin === origin;
}

module.exports = { normalizeOrigin, isGatewayUrl };
