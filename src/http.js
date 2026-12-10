import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

export const sessions = new Map();

export function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function send(res, status, body = '') {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

export function readCookie(req, name) {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) return decodeURIComponent(trimmed.slice(name.length + 1));
  }
  return null;
}

export function liveSession(req, cookieName = 'lab_session') {
  const session = sessions.get(readCookie(req, cookieName));
  return session && session.expires > Date.now() ? session : null;
}

export async function readJson(req, res) {
  const mediaType = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    req.resume();
    json(res, 415, { error: 'unsupported_media_type' });
    return;
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) {
      req.resume();
      json(res, 413, { error: 'body_too_large' });
      return;
    }
    chunks.push(chunk);
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } catch {
    json(res, 400, { error: 'invalid_json' });
    return;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    json(res, 400, { error: 'invalid_json' });
    return;
  }
  return body;
}

export function api(handle, { auth = false, body = false } = {}) {
  return async (req, res) => {
    if (req.method === 'POST') {
      const expectedOrigin = `http://${req.headers.host}`;
      if (req.headers.origin !== expectedOrigin) {
        req.resume();
        json(res, 403, { error: 'origin_not_allowed' });
        return;
      }
    }
    const session = liveSession(req);
    if (auth && !session) {
      req.resume();
      json(res, 401, { error: 'sign_in_required' });
      return;
    }
    const input = body ? await readJson(req, res) : undefined;
    if (body && input === undefined) return;
    handle(req, res, session, input);
  };
}

// Deliberately decodes once and then normalizes, modeling an app that trusts
// an upstream decode. The edge proxy normalizes a different representation.
export function routePath(req) {
  const parsed = new URL(req.url, 'http://lab.local').pathname;
  let decoded;
  try {
    decoded = decodeURIComponent(parsed);
  } catch {
    return parsed;
  }
  try {
    return new URL(decoded, 'http://lab.local').pathname;
  } catch {
    return parsed;
  }
}

export function serveFile(res, file, type, headers = {}) {
  let contents;
  try {
    contents = readFileSync(new URL(`../public/${file}`, import.meta.url));
  } catch {
    send(res, 404, 'Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', ...headers });
  res.end(contents);
}

export function page(file, headers = {}) {
  return (_req, res) => serveFile(res, file, 'text/html', headers);
}

export function asset(file, type) {
  return (_req, res) => serveFile(res, file, type);
}

export function htmlDocument(body) {
  return (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  };
}

export function startServer(routes, port, label, beforeRoute, fallback, resolvePath = (req) => routePath(req)) {
  const server = createServer(async (req, res) => {
    try {
      const rawPath = new URL(req.url, 'http://lab.local').pathname;
      if (beforeRoute && await beforeRoute(req, res, rawPath)) return;
      const pathname = resolvePath(req, rawPath);
      if (pathname === null) {
        json(res, 400, { error: 'bad_path' });
        return;
      }
      const handler = routes.get(`${req.method} ${pathname}`);
      if (!handler) {
        if (fallback && await fallback(req, res, pathname)) return;
        send(res, 404, 'Not found');
        return;
      }
      await handler(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) send(res, 500, 'Internal error');
      else res.destroy();
    }
  });
  server.listen(port, '0.0.0.0', () => {
    console.log(`${label} listening on http://localhost:${port}`);
  });
}
