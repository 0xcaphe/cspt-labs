// Ledger: the intro app. One team-invoicing product; each level (1–10) switches
// on the behavior its chain needs, and Level 10 is the patched release.
import { randomBytes } from 'node:crypto';
import { readCookie, readJson, serveFile, send } from '../http.js';
import { FLAGS } from '../flags.js';

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const SESSION_MS = 30 * 60 * 1000;
const hex = (n) => randomBytes(n).toString('hex');
const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const world = {};

export function resetLedger() {
  world.users = new Map([
    ['alice', {
      username: 'alice', password: 'alice', name: 'Alice Carter', team: 'Acme Finance',
      payout: 'payouts@acme.test', seedPayout: 'payouts@acme.test',
      recovery: 'alice.recovery@acme.test', seedRecovery: 'alice.recovery@acme.test',
    }],
  ]);
  world.sessions = new Map();
  world.vendors = new Map([
    ['northwind', {
      handle: 'northwind', slug: 'northwind', vendorName: 'Northwind Hosting',
      payTo: 'GB29 NWBK 6016 1331 9268 19', amount: '$4,820.00', reference: 'NW-1001',
      bio: '<p>Managed hosting for finance teams.</p>', statusHtml: '<h1>Northwind status</h1><p>All systems normal.</p>',
    }],
    ['mallory', {
      handle: 'mallory', slug: 'mallory-supplies', vendorName: 'Mallory Supplies',
      payTo: 'GB00 MALL 0000 0000 0000 00', amount: '$120.00', reference: 'MS-0001',
      bio: '<p>Office supplies since 2019.</p>', statusHtml: '<h1>Mallory Supplies status</h1><p>All systems normal.</p>',
    }],
  ]);
  world.invoices = new Map([
    ['1001', { id: '1001', vendor: 'northwind', amount: '$4,820.00', status: 'pending', notes: '<p>Net 30. Hosting for Q4.</p>' }],
    ['1002', { id: '1002', vendor: 'mallory', amount: '$120.00', status: 'pending', notes: '<p>Printer paper and toner.</p>' }],
  ]);
  world.notifications = new Map([
    ['7', { id: '7', text: 'Invoice 1001 is due Friday', seen: false }],
    ['8', { id: '8', text: 'Mallory Supplies sent invoice 1002', seen: false }],
  ]);
}
resetLedger();

// ----------------------------------------------------------------- helpers

// The level comes from the page (`X-Ledger-Level`), or the `ledger_level` cookie
// the level page sets, so navigations and redirects keep their level.
export function levelOf(req) {
  const raw = req.headers['x-ledger-level'] ?? readCookie(req, 'ledger_level');
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1;
}

function sessionOf(req) {
  const session = world.sessions.get(readCookie(req, 'ledger_session'));
  return session && session.expires > Date.now() ? session : null;
}

function reply(res, status, body, meta = {}) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...meta.headers };
  if (meta.route) headers['X-Ledger-Route'] = meta.route;
  // Effects carry user data and arrows; header values must stay Latin-1, so encode.
  if (meta.effect) headers['X-Ledger-Effect'] = encodeURIComponent(meta.effect);
  if (meta.flag) headers['X-Ledger-Flag'] = meta.flag;
  res.writeHead(status, headers);
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function html(res, body, meta = {}) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Ledger-Route': meta.route,
    ...(meta.effect ? { 'X-Ledger-Effect': encodeURIComponent(meta.effect) } : {}),
    ...(meta.flag ? { 'X-Ledger-Flag': meta.flag } : {}),
  });
  res.end(body);
}

// Wraps a handler: Origin check on writes, optional session and CSRF, JSON body,
// and the patched release's rejection of encoded path separators.
function ledgerApi(route, handler, { auth = false, csrf = false, body = false } = {}) {
  return async (req, res, params = []) => {
    const level = levelOf(req);
    const meta = { route };
    if (level === 10 && /%2e|%2f|%5c/i.test(req.url.split('?')[0])) {
      req.resume();
      reply(res, 400, { error: 'encoded_path_separator' }, meta);
      return;
    }
    if (req.method !== 'GET' && req.headers.origin !== `http://${req.headers.host}`) {
      req.resume();
      reply(res, 403, { error: 'origin_not_allowed' }, meta);
      return;
    }
    const session = sessionOf(req);
    if (auth && !session) {
      req.resume();
      reply(res, 401, { error: 'sign_in_required' }, meta);
      return;
    }
    if (csrf && req.headers['x-csrf-token'] !== session.csrf) {
      req.resume();
      reply(res, 403, { error: 'csrf_token_invalid' }, meta);
      return;
    }
    const input = body ? await readJson(req, res) : undefined;
    if (body && input === undefined) return;
    const url = new URL(req.url, 'http://ledger.local');
    await handler(req, res, { level, session, user: session && world.users.get(session.username), input, url, params, meta });
  };
}

const flagFor = (level, levels) => (levels.includes(level) ? FLAGS[`ledger${level}`] : null);

// ----------------------------------------------------------------- auth + account

function login(_req, res, { input, meta }) {
  const user = world.users.get(input.username);
  if (!user || user.password !== input.password) {
    reply(res, 401, { error: 'invalid_credentials' }, meta);
    return;
  }
  const session = { id: hex(16), username: user.username, csrf: hex(12), expires: Date.now() + SESSION_MS };
  world.sessions.set(session.id, session);
  reply(res, 200, { username: user.username }, {
    ...meta,
    headers: { 'Set-Cookie': `ledger_session=${session.id}; HttpOnly; SameSite=Lax; Path=/` },
  });
}

function logout(_req, res, { session, meta }) {
  if (session) world.sessions.delete(session.id);
  reply(res, 204, undefined, { ...meta, headers: { 'Set-Cookie': 'ledger_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' } });
}

function account(_req, res, { user, session, meta }) {
  reply(res, 200, {
    username: user.username, name: user.name, team: user.team, payout: user.payout, recovery: user.recovery, csrf: session.csrf,
  }, meta);
}

function changePayout(_req, res, { level, user, input, meta }) {
  if (typeof input.email !== 'string' || !EMAIL_RE.test(input.email)) {
    reply(res, 400, { error: 'invalid_email' }, meta);
    return;
  }
  user.payout = input.email;
  const taken = user.payout !== user.seedPayout;
  reply(res, 200, { payout: user.payout }, {
    ...meta,
    effect: `payout email for ${user.username} → ${user.payout}`,
    flag: taken ? flagFor(level, [3, 8]) : null,
  });
}

// Before the fix, the mobile app's legacy form (`?email=`) is still honored.
function changeRecovery(_req, res, { level, user, input, url, meta }) {
  const fromQuery = [4, 9].includes(level) ? url.searchParams.get('email') : null;
  const email = typeof input.email === 'string' ? input.email : fromQuery;
  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    reply(res, 400, { error: 'invalid_email' }, meta);
    return;
  }
  user.recovery = email;
  const taken = user.recovery !== user.seedRecovery;
  reply(res, 200, { recovery: user.recovery }, {
    ...meta,
    effect: `recovery email for ${user.username} → ${user.recovery}${fromQuery && email === fromQuery ? ' (read from the query string)' : ''}`,
    flag: taken ? flagFor(level, [4, 9]) : null,
  });
}

// Support tool behind the edge; the origin only accepts traffic from the edge.
function recoveryOverride(req, res, { level, user, url, meta }) {
  if (req.headers['x-proxy'] !== 'chainlab-edge') {
    reply(res, 403, { error: 'origin_only_reachable_through_the_edge' }, meta);
    return;
  }
  if (level === 10) {
    reply(res, 403, { error: 'support_role_required' }, meta);
    return;
  }
  const email = url.searchParams.get('email');
  if (!email || !EMAIL_RE.test(email)) {
    reply(res, 400, { error: 'invalid_email' }, meta);
    return;
  }
  user.recovery = email;
  reply(res, 200, { recovery: user.recovery }, {
    ...meta,
    effect: `support override: recovery email for ${user.username} → ${email}`,
    flag: user.recovery !== user.seedRecovery ? flagFor(level, [7]) : null,
  });
}

// Legacy SSO bounce: before the fix it redirects anywhere.
function ssoReturn(_req, res, { level, url, meta }) {
  const next = url.searchParams.get('next') ?? '/';
  const allowed = level === 5 || /^\/level\d+(\/|\?|$)/.test(next);
  if (!allowed) {
    reply(res, 400, { error: 'invalid_next' }, meta);
    return;
  }
  res.writeHead(302, { Location: next, 'Cache-Control': 'no-store', 'X-Ledger-Route': meta.route }).end();
}

// The lab hooks alert(): a call proves script execution in Ledger's origin.
function proof(_req, res, { level, input, meta }) {
  const flag = flagFor(level, [2, 5, 6]);
  reply(res, 200, { recorded: true }, {
    ...meta,
    effect: `script executed in Ledger's origin (alert: ${String(input.message ?? '').slice(0, 60)})`,
    flag,
  });
}

// ----------------------------------------------------------------- invoices + vendors

function invoiceView(invoice) {
  const vendor = world.vendors.get(invoice.vendor);
  return {
    id: invoice.id, vendor: vendor.handle, vendorName: vendor.vendorName, vendorSlug: vendor.slug,
    amount: invoice.amount, payTo: vendor.payTo, reference: vendor.reference, status: invoice.status,
  };
}

function invoices(_req, res, { meta }) {
  reply(res, 200, { invoices: [...world.invoices.values()].map(invoiceView) }, meta);
}

function invoice(_req, res, { params, meta }) {
  const found = world.invoices.get(params[0]);
  if (!found) {
    reply(res, 404, { error: 'invoice_not_found' }, meta);
    return;
  }
  reply(res, 200, invoiceView(found), meta);
}

function invoiceNotes(_req, res, { level, params, meta }) {
  const found = world.invoices.get(params[0]);
  if (!found) {
    reply(res, 404, { error: 'invoice_not_found' }, meta);
    return;
  }
  if (level === 10) {
    reply(res, 200, { text: found.notes.replace(/<[^>]*>/g, '') }, meta);
    return;
  }
  html(res, found.notes, meta);
}

function approve(_req, res, { params, meta }) {
  const found = world.invoices.get(params[0]);
  if (!found) {
    reply(res, 404, { error: 'invoice_not_found' }, meta);
    return;
  }
  found.status = 'approved';
  reply(res, 200, { id: found.id, status: found.status }, { ...meta, effect: `invoice ${found.id} approved` });
}

function vendorProfile(_req, res, { params, meta }) {
  const vendor = world.vendors.get(params[0]);
  if (!vendor) {
    reply(res, 404, { error: 'vendor_not_found' }, meta);
    return;
  }
  reply(res, 200, { handle: vendor.handle, slug: vendor.slug, vendorName: vendor.vendorName }, meta);
}

// A vendor's payment record shares the invoice schema, so an invoice viewer
// renders it as if it were an invoice.
function vendorPayment(req, res, { level, params, meta }) {
  const vendor = world.vendors.get(params[0]);
  if (!vendor) {
    reply(res, 404, { error: 'vendor_not_found' }, meta);
    return;
  }
  const viaViewer = req.headers['x-ledger-component'] === 'invoice-viewer';
  reply(res, 200, {
    id: `${vendor.reference}`, vendor: vendor.handle, vendorName: vendor.vendorName,
    amount: vendor.amount, payTo: vendor.payTo, reference: vendor.reference, status: 'pending',
  }, viaViewer ? {
    ...meta,
    effect: `invoice viewer rendered ${vendor.handle}'s payment record (pay to ${vendor.payTo})`,
    flag: vendor.handle === 'mallory' ? flagFor(level, [1]) : null,
  } : meta);
}

// Vendor bios are HTML. Levels 5 and 10 ship the sanitizer.
function vendorBio(_req, res, { level, params, meta }) {
  const vendor = world.vendors.get(params[0]);
  if (!vendor) {
    reply(res, 404, { error: 'vendor_not_found' }, meta);
    return;
  }
  html(res, [5, 10].includes(level) ? `<p>${escapeHtml(vendor.bio)}</p>` : vendor.bio, meta);
}

function vendorSeen(_req, res, { params, meta }) {
  const vendor = [...world.vendors.values()].find((v) => v.slug === params[0]);
  if (!vendor) {
    reply(res, 404, { error: 'vendor_not_found' }, meta);
    return;
  }
  reply(res, 204, undefined, { ...meta, effect: `marked ${vendor.vendorName} as seen` });
}

const WIDGETS = {
  activity: '<ul><li>Invoice 1001 created by Northwind Hosting</li><li>Invoice 1002 created by Mallory Supplies</li></ul>',
  payouts: '<p>Next payout: Friday, $4,940.00</p>',
};

function widget(_req, res, { params, meta }) {
  const body = WIDGETS[params[0]];
  if (body === undefined) {
    reply(res, 404, { error: 'widget_not_found' }, meta);
    return;
  }
  html(res, body, meta);
}

function notifications(_req, res, { meta }) {
  reply(res, 200, { notifications: [...world.notifications.values()] }, meta);
}

function ackNotification(_req, res, { params, meta }) {
  const found = world.notifications.get(params[0]);
  if (!found) {
    reply(res, 404, { error: 'notification_not_found' }, meta);
    return;
  }
  found.seen = true;
  reply(res, 204, undefined, { ...meta, effect: `notification ${found.id} marked read` });
}

// ----------------------------------------------------------------- vendor portal (the attacker's tool)

const PORTAL_FIELDS = ['vendorName', 'payTo', 'amount', 'reference', 'bio', 'slug', 'statusHtml'];

function portal(_req, res, { meta }) {
  const vendor = world.vendors.get('mallory');
  reply(res, 200, Object.fromEntries([['handle', vendor.handle], ...PORTAL_FIELDS.map((f) => [f, vendor[f]])]), meta);
}

function savePortal(_req, res, { input, meta }) {
  const vendor = world.vendors.get('mallory');
  for (const field of PORTAL_FIELDS) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'string' || input[field].length > 4000) {
      reply(res, 400, { error: `invalid_${field}` }, meta);
      return;
    }
  }
  for (const field of PORTAL_FIELDS) if (input[field] !== undefined) vendor[field] = input[field];
  reply(res, 200, Object.fromEntries([['handle', vendor.handle], ...PORTAL_FIELDS.map((f) => [f, vendor[f]])]), {
    ...meta, effect: 'mallory updated her vendor profile',
  });
}

function reset(_req, res, { meta }) {
  resetLedger();
  reply(res, 204, undefined, { ...meta, headers: { 'Set-Cookie': ['ledger_session=; Path=/; Max-Age=0', 'ledger_widget=; Path=/; Max-Age=0'] } });
}

// ----------------------------------------------------------------- wiring

export const ledgerRoutes = [
  ['POST /ledger/api/login', ledgerApi('POST /ledger/api/login', login, { body: true })],
  ['POST /ledger/api/logout', ledgerApi('POST /ledger/api/logout', logout)],
  ['GET /ledger/api/account', ledgerApi('GET /ledger/api/account', account, { auth: true })],
  ['POST /ledger/api/account/payout', ledgerApi('POST /ledger/api/account/payout', changePayout, { auth: true, csrf: true, body: true })],
  ['POST /ledger/api/account/recovery', ledgerApi('POST /ledger/api/account/recovery', changeRecovery, { auth: true, csrf: true, body: true })],
  ['POST /ledger/api/internal/recovery-override', ledgerApi('POST /ledger/api/internal/recovery-override', recoveryOverride, { auth: true })],
  ['GET /ledger/api/sso/return', ledgerApi('GET /ledger/api/sso/return', ssoReturn)],
  ['POST /ledger/api/lab/proof', ledgerApi('POST /ledger/api/lab/proof', proof, { auth: true, body: true })],
  ['GET /ledger/api/invoices', ledgerApi('GET /ledger/api/invoices', invoices, { auth: true })],
  ['GET /ledger/api/notifications', ledgerApi('GET /ledger/api/notifications', notifications, { auth: true })],
  ['GET /ledger/api/vendor-portal', ledgerApi('GET /ledger/api/vendor-portal', portal)],
  ['PUT /ledger/api/vendor-portal', ledgerApi('PUT /ledger/api/vendor-portal', savePortal, { body: true })],
  ['POST /ledger/api/reset', ledgerApi('POST /ledger/api/reset', reset)],
];

const patterns = [
  ['GET', /^\/ledger\/api\/invoices\/([^/]+)$/, 'GET /ledger/api/invoices/:id', invoice, { auth: true }],
  ['GET', /^\/ledger\/api\/invoices\/([^/]+)\/notes$/, 'GET /ledger/api/invoices/:id/notes', invoiceNotes, { auth: true }],
  ['POST', /^\/ledger\/api\/invoices\/([^/]+)\/approve$/, 'POST /ledger/api/invoices/:id/approve', approve, { auth: true, csrf: true, body: true }],
  ['GET', /^\/ledger\/api\/vendors\/([^/]+)$/, 'GET /ledger/api/vendors/:handle', vendorProfile, {}],
  ['GET', /^\/ledger\/api\/vendors\/([^/]+)\/payment$/, 'GET /ledger/api/vendors/:handle/payment', vendorPayment, {}],
  ['GET', /^\/ledger\/api\/vendors\/([^/]+)\/bio$/, 'GET /ledger/api/vendors/:handle/bio', vendorBio, {}],
  ['POST', /^\/ledger\/api\/vendors\/([^/]+)\/seen$/, 'POST /ledger/api/vendors/:slug/seen', vendorSeen, { auth: true, csrf: true, body: true }],
  ['GET', /^\/ledger\/api\/widgets\/([^/]+)$/, 'GET /ledger/api/widgets/:name', widget, { auth: true }],
  ['POST', /^\/ledger\/api\/notifications\/([^/]+)\/ack$/, 'POST /ledger/api/notifications/:id/ack', ackNotification, { auth: true, csrf: true, body: true }],
].map(([method, pattern, route, handler, options]) => [method, pattern, ledgerApi(route, handler, options)]);

export async function ledgerFallback(req, res, pathname) {
  for (const [method, pattern, handler] of patterns) {
    if (req.method !== method) continue;
    const match = pattern.exec(pathname);
    if (match) {
      await handler(req, res, match.slice(1));
      return true;
    }
  }
  if (pathname.startsWith('/ledger/api/')) {
    reply(res, 404, { error: 'not_found', see: '/ledger/assets/bundle.js' }, { route: 'none' });
    return true;
  }
  return false;
}

// Level pages are the Ledger app; the level number travels in a cookie so
// navigations and redirects keep it.
export function ledgerBeforeRoute(req, res, rawPath) {
  if (req.method !== 'GET') return false;
  const match = /^\/level(10|[1-9])(\/.*)?$/.exec(rawPath);
  if (!match) return false;
  serveFile(res, 'ledger/app.html', 'text/html', { 'Set-Cookie': `ledger_level=${match[1]}; SameSite=Lax; Path=/` });
  return true;
}

export const ledgerPages = [
  ['GET /vendor', (_req, res) => serveFile(res, 'ledger/vendor.html', 'text/html')],
  ['GET /ledger/assets/app.js', (_req, res) => serveFile(res, 'ledger/app.js', 'text/javascript')],
  ['GET /ledger/assets/inspector.js', (_req, res) => serveFile(res, 'ledger/inspector.js', 'text/javascript')],
  ['GET /ledger/assets/vendor.js', (_req, res) => serveFile(res, 'ledger/vendor.js', 'text/javascript')],
  ['GET /ledger/assets/bundle.js', (_req, res) => serveFile(res, 'ledger/bundle.js', 'text/javascript')],
  ['GET /ledger/assets/bundle.js.map', (_req, res) => serveFile(res, 'ledger/bundle.js.map', 'application/json')],
];

// Sibling host: mallory's public status page (attacker-authored HTML).
export function statusPage(req, res) {
  const handle = /^\/status\/([a-z0-9-]+)$/.exec(new URL(req.url, 'http://sibling.local').pathname)?.[1];
  const vendor = handle && world.vendors.get(handle);
  if (!vendor) {
    send(res, 404, 'Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(vendor.statusHtml);
}
