import http from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3002);
const HOST = process.env.HOST || '0.0.0.0';
const API_TARGET = process.env.API_TARGET || 'http://127.0.0.1:3003';
const BASE_PATH = process.env.BASE_PATH || '/police-mission-control';

const distDir = path.join(__dirname, 'dist');
const apiTarget = new URL(API_TARGET);

const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.mp4', 'video/mp4'],
  ['.mp3', 'audio/mpeg'],
]);

function stripBase(urlPath) {
  if (urlPath === BASE_PATH) return '/';
  if (urlPath === `${BASE_PATH}/health`) return '/__health__';
  if (urlPath.startsWith(BASE_PATH + '/')) return urlPath.slice(BASE_PATH.length);
  return null;
}

function safeJoin(base, target) {
  const targetPath = path.normalize(target).replace(/^([/\\])+/, '');
  const resolved = path.join(base, targetPath);
  if (!resolved.startsWith(base)) return null;
  return resolved;
}

function proxyRequest(req, res, url) {
  const requestPath = `${url.pathname}${url.search}`;
  const proxyReq = http.request({
    protocol: apiTarget.protocol,
    hostname: apiTarget.hostname,
    port: apiTarget.port,
    method: req.method,
    path: requestPath,
    headers: { ...req.headers, host: apiTarget.host, connection: 'close' },
  }, (proxyRes) => {
    res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on('error', (err) => {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'api_proxy_failed', message: err.message }));
  });

  req.pipe(proxyReq);
}

function sendFile(req, res, filePath, fileStat) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = contentTypes.get(ext) || 'application/octet-stream';
  const immutable = ext !== '.html';
  const range = req.headers.range;

  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache');

  if (!range) {
    res.statusCode = 200;
    res.setHeader('Content-Length', fileStat.size);
    return createReadStream(filePath).pipe(res);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${fileStat.size}`);
    return res.end();
  }

  let start = match[1] ? Number(match[1]) : 0;
  let end = match[2] ? Number(match[2]) : fileStat.size - 1;
  if (!match[1] && match[2]) {
    const suffixLength = Number(match[2]);
    start = Math.max(fileStat.size - suffixLength, 0);
    end = fileStat.size - 1;
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0 || end >= fileStat.size) {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${fileStat.size}`);
    return res.end();
  }

  res.statusCode = 206;
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileStat.size}`);
  res.setHeader('Content-Length', end - start + 1);
  return createReadStream(filePath, { start, end }).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (url.pathname === '/health' || url.pathname === `${BASE_PATH}/health`) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true }));
    }

    if (url.pathname === '/police-api' || url.pathname.startsWith('/police-api/')) {
      return proxyRequest(req, res, url);
    }

    const stripped = stripBase(url.pathname);
    if (stripped === null) {
      if (url.pathname === '/' || url.pathname === '') {
        res.statusCode = 302;
        res.setHeader('Location', `${BASE_PATH}/`);
        return res.end();
      }
      res.statusCode = 404;
      return res.end('Not Found');
    }

    const filePath = safeJoin(distDir, stripped);
    if (!filePath) {
      res.statusCode = 400;
      return res.end('Bad Request');
    }

    let fileStat;
    try {
      fileStat = await stat(filePath);
    } catch {
      fileStat = null;
    }

    if (fileStat?.isDirectory() || stripped === '/' || stripped === '' || stripped === '/__health__') {
      if (stripped === '/__health__') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ ok: true }));
      }
      const indexHtml = await readFile(path.join(distDir, 'index.html'));
      res.statusCode = 200;
      res.setHeader('Content-Type', contentTypes.get('.html'));
      res.setHeader('Cache-Control', 'no-cache');
      return res.end(indexHtml);
    }

    if (fileStat?.isFile()) return sendFile(req, res, filePath, fileStat);

    const indexHtml = await readFile(path.join(distDir, 'index.html'));
    res.statusCode = 200;
    res.setHeader('Content-Type', contentTypes.get('.html'));
    res.setHeader('Cache-Control', 'no-cache');
    return res.end(indexHtml);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`Server error: ${err?.message ?? String(err)}`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Police Mission Control static server listening on http://${HOST}:${PORT}${BASE_PATH}/ (dist=${distDir}, api=${apiTarget.origin})`);
});
