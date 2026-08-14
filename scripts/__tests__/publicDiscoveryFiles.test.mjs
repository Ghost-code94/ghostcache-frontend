import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  validateRobots,
  validateSitemap,
} from '../assert-public-discovery-files.mjs';

const sitemapPath = resolve('public/sitemap.xml');
const robotsPath = resolve('public/robots.txt');

describe('public search discovery files', () => {
  it('keeps the checked-in sitemap and robots policy valid', async () => {
    const [sitemap, robots] = await Promise.all([
      readFile(sitemapPath, 'utf8'),
      readFile(robotsPath, 'utf8'),
    ]);

    expect(() => validateSitemap(sitemap)).not.toThrow();
    expect(() => validateRobots(robots)).not.toThrow();
  });

  it('rejects route drift and relaxation of the AI-crawler policy', async () => {
    const [sitemap, robots] = await Promise.all([
      readFile(sitemapPath, 'utf8'),
      readFile(robotsPath, 'utf8'),
    ]);

    expect(() =>
      validateSitemap(
        sitemap.replace('https://ghostcache.app/terms', 'https://ghostcache.app/login')
      )
    ).toThrow(/canonical URLs/);
    expect(() =>
      validateRobots(robots.replace('User-agent: GPTBot\nDisallow: /', 'User-agent: GPTBot\nAllow: /'))
    ).toThrow(/approved search and AI-crawler policy/);
  });
});
