'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { isGatewayUrl, normalizeOrigin } = require('../src/origin.cjs');

test('accepts and canonicalizes HTTPS origins', () => {
  assert.equal(normalizeOrigin(' HTTPS://Gateway.Example.NET:443/ '), 'https://gateway.example.net');
  assert.equal(normalizeOrigin('https://gateway.example.net:8443'), 'https://gateway.example.net:8443');
  assert.equal(normalizeOrigin('https://[::1]:8443/'), 'https://[::1]:8443');
  assert.equal(normalizeOrigin('https://шлюз.example.net'), 'https://xn--g1ah2bza.example.net');
});

test('rejects invalid input and URLs with parts outside the origin', () => {
  for (const value of [
    null, {}, 123, '', 'gateway.example.net', 'http://gateway.example.net',
    'https://', 'https:///gateway.example.net', 'https://gateway.example.net:',
    'https://gateway.example.net:65536', 'https://gateway.example.net/login',
    'https://gateway.example.net/.', 'https://gateway.example.net/%2e',
    'https://gateway.example.net?', 'https://gateway.example.net/#',
    'https://user:pass@gateway.example.net', 'https://@gateway.example.net',
    'https://gateway.example.net\\other.example.net', 'https://gateway.\nexample.net',
    'https://%67ateway.example.net', 'https://' + 'a'.repeat(2048),
  ]) {
    assert.equal(normalizeOrigin(value), null, String(value));
  }
});

test('allows routes and redirects within the configured HTTPS origin', () => {
  const origin = 'https://gateway.example.net';
  assert.ok(isGatewayUrl(origin, origin));
  assert.ok(isGatewayUrl(origin + '/?viewmode=10#desktop', origin));
  assert.ok(isGatewayUrl('https://GATEWAY.example.net:443/login', origin));
});

test('blocks top-level destinations that leave the configured HTTPS origin', () => {
  const origin = 'https://gateway.example.net';
  for (const value of [
    'http://gateway.example.net', 'https://gateway.example.net:8443',
    'https://gateway.example.net.evil.example', 'https://child.gateway.example.net',
    'https://gateway.example.net@elsewhere.example', 'https://user@gateway.example.net',
    'file:///local.html', 'javascript:void(0)', 'about:blank', 'data:text/html,test',
    'blob:https://gateway.example.net/id', 'mailto:owner@example.net', '/', null,
  ]) {
    assert.equal(isGatewayUrl(value, origin), false, String(value));
  }
});
