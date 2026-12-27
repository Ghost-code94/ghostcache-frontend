import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const headersPath = resolve(process.argv[2] || 'build/_headers');

const requiredDirectives = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  'connect-src ',
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  'upgrade-insecure-requests',
];

const requiredConnectionSources = [
  "'self'",
  'https://ghostcache.app',
  'https://*.ghostcache.app',
  'wss://ghostcache.app',
  'wss://*.ghostcache.app',
  'https://*.blob.core.windows.net',
  'https://*.amazonaws.com',
];

function fail(message) {
  throw new Error(message);
}

const contents = await readFile(headersPath, 'utf8');
const match = contents.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
if (!match) fail('_headers must define a Content-Security-Policy');

const permissionsPolicy = contents.match(/^\s*Permissions-Policy:\s*(.+)$/m)?.[1]?.trim();
if (permissionsPolicy !== 'camera=(self), geolocation=(), microphone=(self)') {
  fail('Permissions-Policy must allow same-origin camera/microphone while denying geolocation');
}

const policy = match[1].trim();
const directives = new Map(
  policy
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, ...sources] = entry.split(/\s+/);
      return [name, sources];
    })
);

for (const required of requiredDirectives) {
  if (!policy.includes(required)) fail(`CSP is missing required directive: ${required}`);
}

const scriptSources = directives.get('script-src') || [];
if (scriptSources.includes("'unsafe-inline'") || scriptSources.includes("'unsafe-eval'")) {
  fail("script-src must not permit 'unsafe-inline' or 'unsafe-eval'");
}

const connectionSources = directives.get('connect-src') || [];
for (const source of requiredConnectionSources) {
  if (!connectionSources.includes(source)) fail(`connect-src is missing required source: ${source}`);
}

console.log('Verified production Content-Security-Policy and required connection sources.');
