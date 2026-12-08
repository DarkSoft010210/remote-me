const assert = require('node:assert/strict');
const test = require('node:test');
const { allowsGatewayNavigation, normalizeGateway } = require('../gateway.ts');

const origin = 'https://remote.example.ts.net';

test('normalizes the HTTPS origin before it is saved or first loaded', () => {
  assert.equal(normalizeGateway('  HTTPS://Remote.Example.TS.Net:443/  '), origin);
  assert.equal(normalizeGateway('https://remote.example.ts.net:8443'), origin + ':8443');
  assert.equal(normalizeGateway('https://[fd7a:115c:a1e0::1]:8443/'), 'https://[fd7a:115c:a1e0::1]:8443');
});

test('rejects invalid addresses, embedded credentials and non-root URLs', () => {
  for (const url of [
    '', 'remote.example.ts.net', 'http://remote.example.ts.net', 'https:///remote.example.ts.net',
    origin + '/login', origin + '/a/..', origin + '?', origin + '#', origin + '/?#',
    'https://name:secret@remote.example.ts.net', 'https://@remote.example.ts.net',
    'https://*.example.ts.net', 'https://%72emote.example.ts.net', 'https://bad\\host',
    origin + ':0', origin + ':65536', 'https://re\nmote.example.ts.net',
  ]) {
    assert.equal(normalizeGateway(url), null, JSON.stringify(url));
  }
});

test('allows same-origin login, desktop, redirects and fragment navigation', () => {
  for (const url of [
    origin, origin + '/login', origin + '/?viewmode=11', origin + '/#devices',
    'https://REMOTE.example.ts.net:443/?next=%2F',
  ]) {
    assert.equal(allowsGatewayNavigation(origin, url), true, url);
  }
  assert.equal(allowsGatewayNavigation(origin + ':8443', origin + ':8443/login'), true);
});

test('blocks scheme, host, port and authority changes before navigation', () => {
  for (const url of [
    'http://remote.example.ts.net', origin + ':8443', origin + '.other.test',
    'https://other.example.ts.net', 'https://remote.example.ts.net@other.test',
    'https://other.test@remote.example.ts.net', origin + '\\@other.test',
    'https://%72emote.example.ts.net/', 'https://remote.example.ts.net./',
    'about:blank', 'javascript:void(0)', 'data:text/html,test',
    'blob:' + origin + '/test', 'file:///test', 'intent://test', 'mailto:test@example.org',
    '//remote.example.ts.net/login', '/login', 'invalid',
  ]) {
    assert.equal(allowsGatewayNavigation(origin, url), false, url);
  }
});
