import { createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, 'build');
const port = Number.parseInt(process.env.PORT || '3000', 10);
const host = process.env.HOST || '0.0.0.0';

const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.otf', 'font/otf'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.ttf', 'font/ttf'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.wasm', 'application/wasm'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

function safePath(urlPath) {
  const decodedPath = decodeURIComponent(urlPath);
  const normalizedPath = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, '');
  const absolutePath = path.join(root, normalizedPath);

  return absolutePath.startsWith(root) ? absolutePath : null;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function sendHeaders(res, statusCode, headers) {
  res.writeHead(statusCode, {
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
}

function sendNotFound(res) {
  sendHeaders(res, 404, {
    'Cache-Control': 'no-store, max-age=0',
    'Content-Type': 'text/plain; charset=utf-8',
  });
  res.end('Not found\n');
}

async function sendFile(req, res, filePath, cacheControl) {
  const stats = await stat(filePath);
  const ext = path.extname(filePath).toLowerCase();

  sendHeaders(res, 200, {
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'Content-Length': stats.size,
    'Content-Type': mimeTypes.get(ext) || 'application/octet-stream',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  createReadStream(filePath).pipe(res);
}

function isSpaRoute(urlPath) {
  return urlPath === '/' || urlPath.endsWith('/') || path.extname(urlPath) === '';
}

function entryFallbackPath(urlPath) {
  const basename = path.basename(urlPath);

  if (/^index-[A-Za-z0-9_-]+\.js$/.test(basename)) {
    return path.join(root, 'assets', 'index.js');
  }

  if (/^index-[A-Za-z0-9_-]+\.css$/.test(basename)) {
    return path.join(root, 'assets', 'index.css');
  }

  return null;
}

function cacheControlFor(filePath, urlPath) {
  if (path.basename(filePath) === 'index.html') {
    return 'no-store, max-age=0';
  }

  if (urlPath.startsWith('/assets/')) {
    return 'public, max-age=31536000, immutable';
  }

  return 'public, max-age=3600';
}

const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendHeaders(res, 405, {
        Allow: 'GET, HEAD',
        'Cache-Control': 'no-store, max-age=0',
        'Content-Type': 'text/plain; charset=utf-8',
      });
      res.end('Method not allowed\n');
      return;
    }

    const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const urlPath = requestUrl.pathname;
    const filePath = safePath(urlPath);

    if (!filePath) {
      sendNotFound(res);
      return;
    }

    if (await exists(filePath)) {
      const fileStat = await stat(filePath);
      if (fileStat.isFile()) {
        await sendFile(req, res, filePath, cacheControlFor(filePath, urlPath));
        return;
      }
    }

    if (urlPath.startsWith('/assets/')) {
      const fallbackPath = entryFallbackPath(urlPath);

      if (fallbackPath && await exists(fallbackPath)) {
        await sendFile(req, res, fallbackPath, 'no-store, max-age=0');
        return;
      }

      sendNotFound(res);
      return;
    }

    if (!isSpaRoute(urlPath)) {
      sendNotFound(res);
      return;
    }

    await sendFile(req, res, path.join(root, 'index.html'), 'no-store, max-age=0');
  } catch (error) {
    console.error('request failed', error);
    sendHeaders(res, 500, {
      'Cache-Control': 'no-store, max-age=0',
      'Content-Type': 'text/plain; charset=utf-8',
    });
    res.end('Internal server error\n');
  }
});

server.listen(port, host, () => {
  console.log(`ghostcache frontend listening on ${host}:${port}`);
});
