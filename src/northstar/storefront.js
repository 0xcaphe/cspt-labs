import { send, readCookie, readJson, serveFile, asset } from '../http.js';
import { world, stageOf, hex, escapeHtml, recordAto, NS_PARENT } from './state.js';
import { parseSimple, parseLegacy, firstOf, lastOf, countOf } from './cookies.js';

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

const originOf = (req) => `http://${req.headers.host}`;

function sJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function sText(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

// Bearer customer token without the matching session cookie is a stolen token.
function customerFromBearer(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
  const session = match ? world.customerTokens.get(match[1]) : null;
  if (!session) return null;
  if (readCookie(req, 'ns_customer') !== session.id) recordAto('customer-token', session.username);
  return session;
}

function storeApi(handler, { auth = false, body = false } = {}) {
  return async (req, res, params = []) => {
    if (req.method === 'POST' && req.headers.origin !== originOf(req)) {
      req.resume();
      sJson(res, 403, { error: 'origin_not_allowed' });
      return;
    }
    const customer = auth ? customerFromBearer(req) : null;
    if (auth && !customer) {
      req.resume();
      sJson(res, 401, { error: 'sign_in_required' });
      return;
    }
    const input = body ? await readJson(req, res) : undefined;
    if (body && input === undefined) return;
    await handler(req, res, { customer, input, url: new URL(req.url, 'http://store.local'), params });
  };
}

function flags(_req, res) {
  sJson(res, 200, { stages: { c6: stageOf('c6'), c8: stageOf('c8') } });
}

// "Merchant preview": the announcement path is reflected from the query, which
// the CDN leaves out of its cache key.
function config(_req, res, { url }) {
  let path = 'announcements/holiday';
  const preview = url.searchParams.get('announcement');
  if (stageOf('c6') <= 2 && preview) path = preview;
  sJson(res, 200, { shop: 'Acme Outfitters', announcement: { path } }, { 'Cache-Control': 'public, max-age=20' });
}

function announcement(_req, res, { params }) {
  const html = world.announcements.get(params[0]);
  if (html === undefined) {
    send(res, 404, 'Not found');
    return;
  }
  if (stageOf('c6') === 3) {
    sJson(res, 200, { text: html.replace(/<[^>]*>/g, '') });
    return;
  }
  sText(res, 200, 'text/html; charset=utf-8', html);
}

function review(_req, res, { params }) {
  const found = world.reviews.get(params[0]);
  if (!found) {
    send(res, 404, 'Not found');
    return;
  }
  const body = stageOf('c6') <= 1 ? found.body : escapeHtml(found.body);
  sText(res, 200, 'text/html; charset=utf-8', `<blockquote class="review">${body}</blockquote>`, { 'Content-Security-Policy': 'sandbox' });
}

function postReview(_req, res, { input }) {
  if (typeof input.product !== 'string' || typeof input.body !== 'string' || !input.body || input.body.length > 2000) {
    sJson(res, 400, { error: 'invalid_review' });
    return;
  }
  const id = String(world.nextReview++);
  world.reviews.set(id, { id, product: input.product, body: input.body });
  sJson(res, 200, { id });
}

function postUpload(_req, res, { input }) {
  const { filename, contentType, content } = input;
  if (typeof filename !== 'string' || typeof contentType !== 'string' || contentType.length > 100
    || typeof content !== 'string' || content.length > 6000) {
    sJson(res, 400, { error: 'invalid_upload' });
    return;
  }
  const id = `u${world.nextUpload++}`;
  world.uploads.set(id, { filename, contentType, content });
  sJson(res, 200, { id, url: `/api/storefront/uploads/${id}` });
}

function upload(_req, res, { params }) {
  const found = world.uploads.get(params[0]);
  if (!found) {
    send(res, 404, 'Not found');
    return;
  }
  if (stageOf('c6') === 3) {
    sText(res, 200, 'application/octet-stream', found.content, {
      'Content-Disposition': `attachment; filename="${found.filename.replace(/[^\w.-]/g, '_')}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    return;
  }
  sText(res, 200, found.contentType, found.content, { 'Content-Security-Policy': 'sandbox' });
}

function checkout(_req, res, { input }) {
  if (typeof input.email !== 'string' || typeof input.note !== 'string' || input.note.length > 4000) {
    sJson(res, 400, { error: 'invalid_checkout' });
    return;
  }
  const number = world.nextOrder++;
  world.orders.set(number, { number, shop: 'acme', email: input.email, total: '$24.00', note: input.note });
  sJson(res, 200, { order: number });
}

function customerLogin(_req, res, { input }) {
  const customer = world.customers.get(input.email);
  if (!customer || customer.password !== input.password) {
    sJson(res, 401, { error: 'invalid_credentials' });
    return;
  }
  const session = { id: hex(16), token: `nsc_${hex(24)}`, username: customer.username, email: customer.email };
  world.customerSessions.set(session.id, session);
  world.customerTokens.set(session.token, session);
  sJson(res, 200, { customerToken: session.token }, { 'Set-Cookie': `ns_customer=${session.id}; HttpOnly; SameSite=Lax; Path=/` });
}

function customerInfo(_req, res, { customer }) {
  sJson(res, 200, { email: customer.email, addresses: ['1 Main St'] });
}

// ---------------------------------------------------------------- C8: locale banner

const LOCALE_BANNERS = {
  en: '<p>Prices shown in USD. Duties calculated at checkout.</p>',
  fr: '<p>Prix affichés en USD. Droits calculés au paiement.</p>',
  de: '<p>Preise in USD. Zölle werden an der Kasse berechnet.</p>',
};

function localeBanner(_req, res, { params }) {
  const html = LOCALE_BANNERS[params[0]];
  if (html === undefined) {
    send(res, 404, 'Not found');
    return;
  }
  if (stageOf('c8') === 3) {
    sJson(res, 200, { text: html.replace(/<[^>]*>/g, '') });
    return;
  }
  sText(res, 200, 'text/html; charset=utf-8', html);
}

// Legacy gift-message preview: echoes the message as an HTML partial.
function giftMessage(_req, res, { url }) {
  const text = url.searchParams.get('text') ?? '';
  const body = stageOf('c8') === 3 ? escapeHtml(text) : text;
  sText(res, 200, 'text/html; charset=utf-8', `<p class="gift">${body}</p>`, { 'Content-Security-Policy': 'sandbox' });
}

// ---------------------------------------------------------------- C9/C10: cookie-session account

function customerRecord(session) {
  return world.customers.get(session.email);
}

// The account API authenticates by the session cookie. How it picks the cookie
// is what C9 attacks; the edge caches responses keyed on its own pick.
function accountSession(req) {
  const header = req.headers.cookie ?? '';
  const c9 = stageOf('c9');
  let id;
  if (c9 === 0) id = lastOf(parseSimple(header), 'ns_customer');
  else if (c9 === 1) id = firstOf(parseSimple(header), 'ns_customer');
  else {
    const cookies = c9 === 2 ? parseLegacy(header) : parseSimple(header);
    if (countOf(cookies, 'ns_customer', { caseInsensitive: true }) > 1) return { error: 'duplicate_session_cookie' };
    id = firstOf(cookies, 'ns_customer');
    if (c9 === 3 && id && !/^[0-9a-f]{32}$/.test(id)) return { error: 'malformed_session_cookie' };
  }
  return { session: world.customerSessions.get(id) ?? null };
}

function account(req, res) {
  const { session, error } = accountSession(req);
  if (error) {
    sJson(res, 400, { error });
    return;
  }
  if (!session) {
    sJson(res, 401, { error: 'sign_in_required' });
    return;
  }
  const customer = customerRecord(session);
  const headers = { 'Cache-Control': 'private, no-store' };
  if (stageOf('c9') === 3) headers['X-Accel-Expires'] = '0';
  sJson(res, 200, { email: customer.email, addresses: ['1 Main St'], customerToken: session.token }, headers);
}

function accountEmail(req, res, { input }) {
  const session = world.customerSessions.get(firstOf(parseSimple(req.headers.cookie ?? ''), 'ns_customer'));
  if (!session) {
    sJson(res, 401, { error: 'sign_in_required' });
    return;
  }
  if (typeof input.email !== 'string' || !EMAIL_RE.test(input.email)) {
    sJson(res, 400, { error: 'invalid_email' });
    return;
  }
  const customer = customerRecord(session);
  customer.email = input.email;
  if (customer.email !== customer.seedEmail) recordAto('customer-email', customer.username);
  sJson(res, 200, { email: customer.email });
}

// Consent banner state, readable from every storefront subdomain.
const SUBDOMAIN_ORIGIN = new RegExp(`^http://[a-z0-9-]+\\.${NS_PARENT.replaceAll('.', '\\.')}(:\\d+)?$`);

function consent(req, res) {
  const c10 = stageOf('c10');
  const header = req.headers.cookie ?? '';
  const origin = req.headers.origin;
  const headers = { Vary: 'Origin' };
  if (c10 <= 2 && origin && SUBDOMAIN_ORIGIN.test(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  if (c10 === 2 && header.includes('$Version')) {
    sJson(res, 403, { error: 'blocked_by_waf' }, headers);
    return;
  }
  if (c10 === 0) {
    sJson(res, 200, { consent: firstOf(parseSimple(header), 'ns_consent'), cookies: header }, headers);
    return;
  }
  const cookies = c10 === 3 ? parseSimple(header) : parseLegacy(header);
  sJson(res, 200, { consent: firstOf(cookies, 'ns_consent') }, headers);
}

export function storeBeforeRoute(req, res, rawPath) {
  if (req.method !== 'GET') return false;
  if (rawPath === '/' || rawPath === '/account' || rawPath.startsWith('/products/') || rawPath.startsWith('/account/')) {
    serveFile(res, 'northstar/store.html', 'text/html');
    return true;
  }
  return false;
}

export const storeRoutes = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ['GET /assets/store.js', asset('northstar/store.js', 'text/javascript')],
  ['GET /assets/store.css', asset('saas.css', 'text/css')],
  ['GET /api/storefront/flags', storeApi(flags)],
  ['GET /api/storefront/config.json', storeApi(config)],
  ['POST /api/storefront/reviews', storeApi(postReview, { body: true })],
  ['POST /api/storefront/uploads', storeApi(postUpload, { body: true })],
  ['POST /api/storefront/checkout', storeApi(checkout, { body: true })],
  ['POST /api/storefront/customer/login', storeApi(customerLogin, { body: true })],
  ['GET /api/storefront/customer', storeApi(customerInfo, { auth: true })],
  ['GET /api/storefront/2019-04/gift_message', storeApi(giftMessage)],
  ['GET /api/storefront/account', storeApi(account)],
  ['POST /api/storefront/account/email', storeApi(accountEmail, { body: true })],
  ['GET /api/storefront/consent', storeApi(consent)],
]);

const patterns = [
  ['GET', /^\/api\/storefront\/announcements\/([^/]+)$/, storeApi(announcement)],
  ['GET', /^\/api\/storefront\/locales\/([^/]+)\/banner$/, storeApi(localeBanner)],
  ['GET', /^\/api\/2019-04\/reviews\/([^/]+)$/, storeApi(review)],
  ['GET', /^\/api\/storefront\/uploads\/([^/]+)$/, storeApi(upload)],
];

export async function storeFallback(req, res, pathname) {
  for (const [method, pattern, handler] of patterns) {
    if (req.method !== method) continue;
    const match = pattern.exec(pathname);
    if (match) {
      await handler(req, res, match.slice(1));
      return true;
    }
  }
  return false;
}
