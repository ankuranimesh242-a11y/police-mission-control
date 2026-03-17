import http from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3004);
const HOST = process.env.HOST || '0.0.0.0';
const API_TARGET = process.env.API_TARGET || 'http://127.0.0.1:3003';

// Must match Vite base + Tailscale Serve path
const BASE_PATH = process.env.BASE_PATH || '/police-companion';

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
    headers: {
      ...req.headers,
      host: apiTarget.host,
      connection: 'close',
    },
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

    if (url.pathname === '/health' || url.pathname === '/police-companion/health') {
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

    // Demo-only: spectator-friendly mirror page (iPhone-framed embed)
    // URL: ${BASE_PATH}/mirror
    if (stripped === '/mirror' || stripped === '/mirror/') {
      // Optional device selection: /police-companion/mirror?targetDeviceId=<id>
      // Backward compatibility: mirror?deviceId=<id> still works as target selector.
      const selectedDevice = String(
        url.searchParams.get('targetDeviceId') || url.searchParams.get('deviceId') || '',
      ).trim();
      const initialIframe = selectedDevice
        ? `${BASE_PATH}/?targetDeviceId=${encodeURIComponent(selectedDevice)}&mirror=1`
        : `${BASE_PATH}/?mirror=1`;

      const devicesUrl = `/police-api/companion/devices?sessionId=active&clientType=phone`;

      const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AIDA Companion (Mirror)</title>
  <style>
    :root {
      --bg:#0b0f17;
      --panel:#0d1320;
      --bezel:#0f172a;
      --accent:#22c55e;
      --muted:#94a3b8;
      --border:rgba(255,255,255,.12);
      --sidebar-w:300px;
      --gap:24px;
      --pad:24px;
      --phone-ar:0.461538; /* 9 / 19.5 */
      --phone-max-h:870px;
    }
    html,body{height:100%; margin:0; font-family: ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial; background:var(--bg); color:#e5e7eb;}
    .wrap{height:100%; display:flex; flex-direction:column; padding:var(--pad); box-sizing:border-box; gap:16px;}
    .layout{flex:1; min-height:0; display:grid; grid-template-columns:minmax(240px,var(--sidebar-w)) 1fr; gap:var(--gap); align-items:stretch;}
    .sidebar{display:flex; flex-direction:column; gap:16px; align-items:flex-start;}
    .title{display:flex; align-items:center; gap:10px; opacity:.95;}
    .dot{width:10px;height:10px;border-radius:999px;background:var(--accent); box-shadow:0 0 18px rgba(34,197,94,.65);}
    .controls{width:100%; display:flex; flex-direction:column; gap:8px; align-items:flex-start; background:var(--panel); border:1px solid var(--border); border-radius:14px; padding:14px; box-sizing:border-box;}
    label{font-size:13px; color:var(--muted)}
    select{width:100%; background:#0b1220; color:#e5e7eb; border:1px solid var(--border); border-radius:10px; padding:10px 12px;}
    .note{opacity:.72; font-size:13px; line-height:1.35; max-width:32ch;}

    .stage{min-height:0; display:flex; justify-content:center; align-items:center;}
    .phone{
      background:var(--bezel);
      border-radius:38px;
      padding:14px;
      box-shadow: 0 30px 80px rgba(0,0,0,.55);
      width:min(
        420px,
        calc((100dvh - (2 * var(--pad)) - 28px) * var(--phone-ar)),
        calc(100vw - var(--sidebar-w) - var(--gap) - (2 * var(--pad)) - 10px)
      );
      max-height:min(var(--phone-max-h), calc(100dvh - (2 * var(--pad)) - 28px));
      aspect-ratio: 9 / 19.5;
      box-sizing:border-box;
    }
    .screen{width:100%; height:100%; background:#000; border-radius:28px; overflow:hidden; border:1px solid rgba(255,255,255,.06);}
    iframe{width:100%; height:100%; border:0; background:#000;}
    a{color:#93c5fd}

    @media (max-width: 980px) {
      .wrap{height:auto; min-height:100%;}
      .layout{grid-template-columns:1fr;}
      .sidebar{order:0;}
      .stage{order:1;}
      .note{max-width:unset;}
      .phone{
        width:min(420px, calc(100vw - (2 * var(--pad)) - 12px));
        max-height:min(var(--phone-max-h), calc(100dvh - 250px));
      }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="layout">
      <aside class="sidebar">
        <div class="title"><span class="dot"></span><strong>AIDA Companion — Live Mirror</strong></div>

        <div class="controls">
          <label for="deviceSelect">Device</label>
          <select id="deviceSelect">
            <option value="">Loading devices…</option>
          </select>
        </div>

        <div class="note">
          Viewer page. Select which connected iPhone to mirror. (If you want true read-only, we can add a click-blocking overlay.)
        </div>
      </aside>

      <main class="stage">
        <div class="phone">
          <div class="screen">
            <iframe id="mirrorFrame" src="${initialIframe}" allow="camera; microphone; clipboard-read; clipboard-write"></iframe>
          </div>
        </div>
      </main>
    </div>
  </div>

<script>
(() => {
  const devicesUrl = ${JSON.stringify(devicesUrl)};
  const select = document.getElementById('deviceSelect');
  const frame = document.getElementById('mirrorFrame');

  const basePath = ${JSON.stringify(BASE_PATH)};

  function setDevice(deviceId) {
    const next = deviceId
      ? (basePath + '/?targetDeviceId=' + encodeURIComponent(deviceId) + '&mirror=1')
      : (basePath + '/?mirror=1');
    frame.src = next;

    const url = new URL(window.location.href);
    if (deviceId) {
      url.searchParams.set('targetDeviceId', deviceId);
    } else {
      url.searchParams.delete('targetDeviceId');
    }
    url.searchParams.delete('deviceId');
    window.history.replaceState({}, '', url.toString());
  }

  async function load() {
    try {
      const res = await fetch(devicesUrl, { cache: 'no-store' });
      const data = await res.json();
      const devices = Array.isArray(data.devices) ? data.devices : [];

      const params = new URL(window.location.href).searchParams;
      const current = params.get('targetDeviceId') || params.get('deviceId') || '';
      select.innerHTML = '';

      if (!devices.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No devices connected';
        select.appendChild(opt);
        select.value = '';
        return;
      }

      for (const d of devices) {
        const id = String(d.deviceId || '').trim();
        if (!id) continue;
        const nick = String(d.nickname || '').trim() || 'iPhone';
        const connected = d.connected ? 'online' : 'offline';
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = nick + ' — ' + connected + ' — ' + id;
        select.appendChild(opt);
      }

      // Default to query param if present, else choose first option.
      if (current && Array.from(select.options).some(o => o.value === current)) {
        select.value = current;
        setDevice(current);
      } else {
        select.value = select.options[0].value;
        setDevice(select.value);
      }

      select.addEventListener('change', () => setDevice(select.value));
    } catch (e) {
      select.innerHTML = '';
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Failed to load devices';
      select.appendChild(opt);
    }
  }

  load();
})();
</script>
</body>
</html>`;

      res.statusCode = 200;
      res.setHeader('Content-Type', contentTypes.get('.html'));
      res.setHeader('Cache-Control', 'no-cache');
      return res.end(html);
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

    if (fileStat?.isDirectory() || stripped === '/' || stripped === '') {
      const indexHtml = await readFile(path.join(distDir, 'index.html'));
      res.statusCode = 200;
      res.setHeader('Content-Type', contentTypes.get('.html'));
      res.setHeader('Cache-Control', 'no-cache');
      return res.end(indexHtml);
    }

    if (fileStat?.isFile()) {
      return sendFile(req, res, filePath, fileStat);
    }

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
  console.log(`AIDA companion server listening on http://${HOST}:${PORT}${BASE_PATH}/ (dist=${distDir}, api=${apiTarget.origin})`);
});
