import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { COOKIE_NAME, readSessionCookie } from './session-cookie.js';

const { APP_ORIGIN, PREVIEW_ORIGIN } = process.env;
if (APP_ORIGIN !== 'http://localhost:8080' || PREVIEW_ORIGIN !== 'http://127.0.0.1:8081') {
  throw new Error('APP_ORIGIN and PREVIEW_ORIGIN must match the local lab origins');
}
const EMAIL = 'alex@example.invalid';
const PASSWORD = 'opsdesk-demo-only';
const RECOVERY_ADDRESS = /^[a-z0-9][a-z0-9._+-]{0,63}@example\.invalid$/;
const SESSION_SECONDS = 1800;
const MAX_BODY_BYTES = 4096;
const sessions = new Map();
let recoveryEmail = 'recovery@example.invalid';

const reports = {
  weekly: {
    title: 'Weekly operations',
    body: 'Review <em>budget variance</em> this week.',
  },
  queue: {
    title: 'Support queue',
    body: 'Three synthetic tickets are waiting for triage.',
  },
};

function cookie(id, maxAge) {
  return `${COOKIE_NAME}=${id}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

function isAuthenticated(id) {
  return sessions.get(id) > Date.now();
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function rejected(res, status, error) {
  json(res, status, { error });
}

async function readJson(req, res) {
  const mediaType = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    req.resume();
    return rejected(res, 415, 'unsupported_media_type');
  }
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
    req.resume();
    return rejected(res, 413, 'body_too_large');
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      req.resume();
      return rejected(res, 413, 'body_too_large');
    }
    chunks.push(chunk);
  }

  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks, size));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return rejected(res, 400, 'invalid_json');
  }
  return value;
}

function api(handle, { authenticated = true, body = false } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'POST' && req.headers.origin !== APP_ORIGIN) {
      req.resume();
      return rejected(res, 403, 'origin_not_allowed');
    }
    const { status, id } = readSessionCookie(req.headers.cookie);
    if (status === 'oversized') {
      req.resume();
      return rejected(res, 431, 'cookie_header_too_large');
    }
    if (authenticated && !isAuthenticated(id)) {
      req.resume();
      return rejected(res, 401, 'sign_in_required');
    }
    const input = body ? await readJson(req, res) : undefined;
    if (body && input === undefined) return;
    if (body && authenticated && !isAuthenticated(id)) {
      return rejected(res, 401, 'sign_in_required');
    }
    handle(res, id, input);
  };
}

function login(res, id, { email, password }) {
  if (typeof email !== 'string' || typeof password !== 'string') {
    return rejected(res, 400, 'invalid_fields');
  }
  if (email !== EMAIL || password !== PASSWORD) {
    return rejected(res, 401, 'invalid_credentials');
  }

  const now = Date.now();
  for (const [currentId, expiration] of sessions) {
    if (expiration <= now) sessions.delete(currentId);
  }
  sessions.delete(id);
  const newId = randomBytes(32).toString('hex');
  sessions.set(newId, now + SESSION_SECONDS * 1000);
  res.writeHead(204, { 'Set-Cookie': cookie(newId, SESSION_SECONDS) }).end();
}

function changeRecovery(res, _id, input) {
  if (typeof input.recoveryEmail !== 'string' || typeof input.password !== 'string' ||
      !RECOVERY_ADDRESS.test(input.recoveryEmail)) {
    return rejected(res, 400, 'invalid_fields');
  }
  if (input.password !== PASSWORD) return rejected(res, 403, 'password_incorrect');
  recoveryEmail = input.recoveryEmail;
  json(res, 200, { recoveryEmail });
}

function asset(file, type, headers = {}) {
  const contents = readFileSync(new URL(`../public/${file}`, import.meta.url));
  return (_req, res) => {
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, ...headers });
    res.end(contents);
  };
}

const html = 'text/html';
const script = 'text/javascript';
const style = asset('styles.css', 'text/css');
const mainDocument = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src ${PREVIEW_ORIGIN}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`,
  'Cross-Origin-Opener-Policy': 'same-origin',
};
const previewDocument = {
  'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; frame-ancestors ${APP_ORIGIN}; base-uri 'none'; form-action 'none'`,
};
const isolationDocument = {
  'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; frame-src ${APP_ORIGIN}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
};
const configModule = `export const APP_ORIGIN = ${JSON.stringify(APP_ORIGIN)};\nexport const PREVIEW_ORIGIN = ${JSON.stringify(PREVIEW_ORIGIN)};\n`;

function configScript(_req, res) {
  res.writeHead(200, { 'Content-Type': `${script}; charset=utf-8` });
  res.end(configModule);
}

function report(name) {
  return api(res => json(res, 200, reports[name]));
}

function logout(res, id) {
  sessions.delete(id);
  res.writeHead(204, { 'Set-Cookie': cookie('', 0) }).end();
}

// Only the authored files above can be read; request paths select handlers.
const sharedAssets = [
  ['GET /assets/config.js', configScript],
  ['GET /assets/styles.css', style],
];

function send(res, status, body = '') {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

const main = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ...sharedAssets,
  ['GET /', asset('index.html', html, mainDocument)],
  ['GET /opener-check', asset('opener-check.html', html, mainDocument)],
  ['GET /assets/app.js', asset('app.js', script)],
  ['GET /assets/opener-check.js', asset('opener-check.js', script)],
  ['GET /assets/preview-message.js', asset('preview-message.js', script)],
  ['GET /api/reports/weekly', report('weekly')],
  ['GET /api/reports/queue', report('queue')],
  ['POST /api/login', api(login, { authenticated: false, body: true })],
  ['GET /api/account', api(res => json(res, 200, { email: EMAIL, recoveryEmail }))],
  ['POST /api/account/recovery', api(changeRecovery, { body: true })],
  ['POST /api/logout', api(logout)],
]);

const companion = new Map([
  ...sharedAssets,
  ['GET /preview', asset('preview.html', html, previewDocument)],
  ['GET /isolation', asset('isolation.html', html, isolationDocument)],
  ['GET /assets/preview.js', asset('preview.js', script)],
  ['GET /assets/isolation.js', asset('isolation.js', script)],
]);

function listen(origin, routes) {
  const { host, port } = new URL(origin);
  return createServer(async (req, res) => {
    const path = req.url.split('?', 1)[0];
    const localHealth = origin === APP_ORIGIN && req.headers.host === '127.0.0.1:8080' &&
      req.method === 'GET' && path === '/health';
    if (req.headers.host !== host && !localHealth) return send(res, 404, 'Not found');
    const handle = routes.get(`${req.method} ${path}`);
    if (!handle) return send(res, 404, 'Not found');
    try {
      await handle(req, res);
    } catch {
      if (!res.destroyed && !res.headersSent) rejected(res, 500, 'request_failed');
      else res.destroy();
    }
  }).listen(port, '0.0.0.0');
}

listen(APP_ORIGIN, main);
listen(PREVIEW_ORIGIN, companion);
