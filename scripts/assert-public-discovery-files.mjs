import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const EXPECTED_SITEMAP_URLS = [
  'https://ghostcache.app/',
  'https://ghostcache.app/privacy',
  'https://ghostcache.app/terms',
];

export const EXPECTED_ROBOTS_DIRECTIVES = [
  'User-agent: *',
  'Content-Signal: search=yes,ai-train=no,use=reference',
  'Allow: /',
  'User-agent: Amazonbot',
  'Disallow: /',
  'User-agent: Applebot-Extended',
  'Disallow: /',
  'User-agent: Bytespider',
  'Disallow: /',
  'User-agent: CCBot',
  'Disallow: /',
  'User-agent: ClaudeBot',
  'Disallow: /',
  'User-agent: CloudflareBrowserRenderingCrawler',
  'Disallow: /',
  'User-agent: Google-Extended',
  'Disallow: /',
  'User-agent: GPTBot',
  'Disallow: /',
  'User-agent: meta-externalagent',
  'Disallow: /',
  'Sitemap: https://ghostcache.app/sitemap.xml',
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function validateSitemap(contents) {
  assert(
    contents.startsWith('<?xml version="1.0" encoding="UTF-8"?>'),
    'sitemap.xml must start with the UTF-8 XML declaration'
  );
  assert(
    contents.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'),
    'sitemap.xml must use the standard sitemap namespace'
  );
  assert(!contents.includes('<lastmod>'), 'sitemap.xml must not contain synthetic lastmod values');

  const locations = [...contents.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert(
    JSON.stringify(locations) === JSON.stringify(EXPECTED_SITEMAP_URLS),
    `sitemap.xml must contain exactly these canonical URLs: ${EXPECTED_SITEMAP_URLS.join(', ')}`
  );
}

export function validateRobots(contents) {
  const directives = contents
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  assert(
    JSON.stringify(directives) === JSON.stringify(EXPECTED_ROBOTS_DIRECTIVES),
    'robots.txt directives do not match the approved search and AI-crawler policy'
  );
}

export async function verifyPublicDiscoveryFiles(directory = 'build') {
  const buildDirectory = resolve(directory);
  const [sitemap, robots] = await Promise.all([
    readFile(resolve(buildDirectory, 'sitemap.xml'), 'utf8'),
    readFile(resolve(buildDirectory, 'robots.txt'), 'utf8'),
  ]);

  validateSitemap(sitemap);
  validateRobots(robots);
}

const isDirectRun =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  verifyPublicDiscoveryFiles(process.argv[2] || 'build')
    .then(() => {
      console.log('Verified sitemap.xml and robots.txt discovery policy.');
    })
    .catch((error) => {
      console.error(`Invalid public discovery files: ${error.message}`);
      process.exitCode = 1;
    });
}
