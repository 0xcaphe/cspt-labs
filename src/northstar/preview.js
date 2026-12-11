import { send } from '../http.js';
import { world } from './state.js';

// Theme preview host: renders each shop's merchant-authored preview HTML as-is.
// It is a sibling of the admin and storefront hosts, so its scripts can set
// cookies for the shared parent domain.
export const previewRoutes = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ['GET /', (_req, res) => send(res, 200, 'Northstar theme previews: /<shop>/')],
]);

export function previewFallback(req, res, pathname) {
  const match = /^\/([a-z0-9-]+)\/?$/.exec(pathname);
  if (req.method !== 'GET' || !match) return false;
  const html = world.previewThemes.get(match[1]);
  if (html === undefined) {
    send(res, 404, 'No preview for this shop');
    return true;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
  return true;
}
