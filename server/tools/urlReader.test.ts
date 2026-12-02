import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedIp, validatePublicHttpUrl } from './urlReader';

const blocked = [
  'http://127.0.0.1/', 'http://localhost/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/',
  'http://0.0.0.0/', 'http://[::]/', 'http://[::1]/', 'http://169.254.169.254/', 'http://2130706433/',
  'http://10.0.0.5/', 'http://172.20.1.1/', 'http://192.168.1.1/', 'http://[fd00::1]/', 'http://[fe80::1]/',
  'http://[64:ff9b::7f00:1]/', 'http://user:pw@example.com/', 'ftp://example.com/',
];
for (const u of blocked) {
  test(`SSRF: blocks ${u}`, () => assert.throws(() => validatePublicHttpUrl(u, false)));
}

test('SSRF: allows normal public addresses', () => {
  assert.equal(isBlockedIp('8.8.8.8'), false);
  assert.equal(isBlockedIp('2606:4700:4700::1111'), false);
  assert.equal(validatePublicHttpUrl('https://api.openai.com/v1', false).hostname, 'api.openai.com');
});

test('SSRF: cloud metadata blocked even when localhost is allowed', () => {
  assert.throws(() => validatePublicHttpUrl('http://169.254.169.254/latest', true), /metadata/);
});
