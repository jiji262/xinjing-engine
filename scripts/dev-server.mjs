#!/usr/bin/env node
/**
 * 心镜 · XinJing Engine —— 零依赖本地开发服务器（Node.js ≥ 18，无需 npm install）
 *
 * 功能：
 *   - 静态托管 frontend/（/ → index.html）
 *   - 托管独立审核台 /admin/admin.html
 *   - 可选托管赞赏码目录 DONATE_DIR 下的 /donate/wechat.* 与 /donate/alipay.*（白名单文件名）
 *   - 将 /_api/*、/_game_admin/*、/_gate* 反向代理到本地 backend/app.py（默认 http://127.0.0.1:8096）
 *   - 可选 DEV_GATE=1：模拟 nginx auth_request，未通过进站人机门的访客访问 / 时 302 到 /_gate
 *
 * 用法：
 *   node scripts/dev-server.mjs
 *   PORT=8080 GAME_API_URL=http://127.0.0.1:8096 DONATE_DIR=./donate node scripts/dev-server.mjs
 *
 * 环境变量：
 *   PORT          监听端口（默认 8080）
 *   HOST          监听地址（默认 127.0.0.1，仅本机可访问）
 *   GAME_API_URL  后端地址（默认 http://127.0.0.1:8096；后端未启动时前端会自动退化为纯本地模式）
 *   DONATE_DIR    赞赏码目录（可选；只放行 wechat / alipay 的 webp、png、jpg、jpeg）
 *   DEV_GATE      设为 1 时模拟进站人机门（需后端 GATE_ENABLED=1）
 */
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const ADMIN = path.join(ROOT, 'admin');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';
const API = new URL(process.env.GAME_API_URL || 'http://127.0.0.1:8096');
const DONATE_DIR = process.env.DONATE_DIR ? path.resolve(process.env.DONATE_DIR) : '';
const DEV_GATE = process.env.DEV_GATE === '1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);
const PROXY_PREFIXES = ['/_api/', '/_game_admin/', '/_gate'];

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', ...securityHeaders, ...extra });
  res.end(body);
}

/** 把 URL 路径安全地映射到 baseDir 内的文件，拒绝 ..、隐藏文件与目录穿越 */
function safeJoin(baseDir, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return null; }
  if (decoded.includes('\0')) return null;
  const segs = decoded.split('/').filter(Boolean);
  if (segs.some((s) => s === '..' || s.startsWith('.'))) return null;
  const full = path.resolve(baseDir, ...segs);
  const rel = path.relative(baseDir, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return full;
}

async function serveFile(req, res, file, cache = 'no-cache') {
  try {
    const st = await stat(file);
    if (!st.isFile()) return false;
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': cache, ...securityHeaders });
    if (req.method === 'HEAD') { res.end(); return true; }
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
    return true;
  } catch {
    return false;
  }
}

function clientIp(req) {
  return String(req.socket.remoteAddress || '127.0.0.1').replace(/^::ffff:/, '');
}

function proxy(req, res) {
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP.has(k.toLowerCase())) headers[k] = v;
  }
  headers['x-real-ip'] = clientIp(req); // 与 nginx 一致：只信任代理覆写的 X-Real-IP
  headers['x-forwarded-proto'] = 'http';
  const upstream = http.request({
    protocol: API.protocol,
    hostname: API.hostname,
    port: API.port || 80,
    method: req.method,
    path: req.url,
    headers,
    timeout: 8000,
  }, (up) => {
    const out = {};
    for (const [k, v] of Object.entries(up.headers)) {
      if (!HOP_BY_HOP.has(k.toLowerCase())) out[k] = v;
    }
    res.writeHead(up.statusCode || 502, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', () => {
    if (res.headersSent) { res.destroy(); return; }
    send(res, 502, JSON.stringify({ error: 'backend_unavailable', message: '本地后端未启动，前端将以纯本地模式运行' }), 'application/json; charset=utf-8');
  });
  req.pipe(upstream);
}

/** DEV_GATE=1 时模拟 nginx auth_request：向后端 /_gate/check 询问当前 Cookie 是否已通过人机门 */
function gateCheck(req) {
  return new Promise((resolve) => {
    const r = http.request({
      hostname: API.hostname,
      port: API.port || 80,
      method: 'GET',
      path: '/_gate/check',
      headers: { cookie: req.headers.cookie || '', 'x-real-ip': clientIp(req), host: req.headers.host || '' },
      timeout: 4000,
    }, (up) => { up.resume(); resolve(up.statusCode === 204); });
    r.on('timeout', () => r.destroy());
    r.on('error', () => resolve(true)); // 后端不可用时放行，保证纯前端开发不受影响
    r.end();
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;

    if (PROXY_PREFIXES.some((pre) => p === pre.replace(/\/$/, '') || p.startsWith(pre))) {
      proxy(req, res);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'Method Not Allowed', 'text/plain; charset=utf-8', { Allow: 'GET, HEAD' });
      return;
    }

    if (p === '/' || p === '/index.html') {
      if (DEV_GATE && !(await gateCheck(req))) {
        res.writeHead(302, { Location: `/_gate?next=${encodeURIComponent(url.pathname + url.search)}`, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      if (await serveFile(req, res, path.join(FRONTEND, 'index.html'))) return;
    }

    if (p === '/favicon.ico') {
      if (await serveFile(req, res, path.join(FRONTEND, 'seal.svg'), 'public, max-age=3600')) return;
    }

    if (p === '/admin' || p === '/admin/') {
      res.writeHead(302, { Location: '/admin/admin.html' });
      res.end();
      return;
    }
    if (p.startsWith('/admin/')) {
      const file = safeJoin(ADMIN, p.slice('/admin/'.length));
      if (file && await serveFile(req, res, file)) return;
      send(res, 404, 'Not Found');
      return;
    }

    if (p.startsWith('/donate/')) {
      const m = /^\/donate\/(wechat|alipay)\.(webp|png|jpg|jpeg)$/.exec(p);
      if (DONATE_DIR && m && await serveFile(req, res, path.join(DONATE_DIR, `${m[1]}.${m[2]}`), 'public, max-age=60')) return;
      send(res, 404, 'Not Found');
      return;
    }

    const file = safeJoin(FRONTEND, p);
    if (file && await serveFile(req, res, file, p.startsWith('/fonts/') ? 'public, max-age=86400' : 'no-cache')) return;
    send(res, 404, 'Not Found');
  } catch {
    if (!res.headersSent) send(res, 500, 'Internal Server Error');
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => {
  const lines = [
    `XinJing dev server  →  http://${HOST}:${PORT}/`,
    `  frontend : ${FRONTEND}`,
    `  admin    : http://${HOST}:${PORT}/admin/admin.html`,
    `  api proxy: /_api/* /_game_admin/* /_gate*  →  ${API.origin}`,
    `  donate   : ${DONATE_DIR || '(未配置 DONATE_DIR)'}`,
    `  dev gate : ${DEV_GATE ? 'on（模拟 nginx auth_request）' : 'off'}`,
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
