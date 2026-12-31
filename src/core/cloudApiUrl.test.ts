import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCloudApiUrl,
  isStaticGithubPagesHost,
  normalizeCloudApiBaseUrl,
  parseAllowedOrigins,
} from './cloudApiUrl';

test('normalizeCloudApiBaseUrl allows HTTPS and loopback HTTP, rejects insecure HTTP and garbage', () => {
  assert.equal(normalizeCloudApiBaseUrl('https://api.kosh.example///'), 'https://api.kosh.example');
  assert.equal(normalizeCloudApiBaseUrl('https://api.kosh.example/v1/'), 'https://api.kosh.example/v1');
  assert.equal(normalizeCloudApiBaseUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(normalizeCloudApiBaseUrl('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.equal(normalizeCloudApiBaseUrl('http://evil.example.com'), '');
  assert.equal(normalizeCloudApiBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeCloudApiBaseUrl(''), '');
  assert.equal(normalizeCloudApiBaseUrl(undefined), '');
});

test('buildCloudApiUrl joins base URL and API path safely', () => {
  assert.equal(buildCloudApiUrl('/api/cloud/me', ''), '/api/cloud/me');
  assert.equal(buildCloudApiUrl('api/cloud/me', 'https://api.kosh.example/'), 'https://api.kosh.example/api/cloud/me');
  assert.equal(buildCloudApiUrl('/api/cloud/auth/login', 'https://api.kosh.example'), 'https://api.kosh.example/api/cloud/auth/login');
});

test('isStaticGithubPagesHost identifies GitHub Pages domains accurately', () => {
  assert.equal(isStaticGithubPagesHost('owner.github.io'), true);
  assert.equal(isStaticGithubPagesHost('GITHUB.IO'), true);
  assert.equal(isStaticGithubPagesHost('localhost'), false);
  assert.equal(isStaticGithubPagesHost('notgithub.io'), false);
  assert.equal(isStaticGithubPagesHost('api.example.com'), false);
});

test('parseAllowedOrigins parses strict origin allowlist and ignores wildcards and insecure hosts', () => {
  const allowed = parseAllowedOrigins('https://myuser.github.io/kosh, http://localhost:5173, *, http://public.example.com, bad-url');
  assert.equal(allowed.has('https://myuser.github.io'), true);
  assert.equal(allowed.has('http://localhost:5173'), true);
  assert.equal(allowed.size, 2);
});
