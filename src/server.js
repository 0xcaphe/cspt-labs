import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  json, send, readCookie, readJson, serveFile, page, asset, startServer,
  sessions, liveSession, api,
} from './http.js';
import { startNorthstar } from './northstar/index.js';
import { consoleRoutes } from './northstar/console.js';
import { guideRoutes } from './guide.js';
import { trackerRoutes } from './tracker.js';
import { FLAGS } from './flags.js';
import { ledgerRoutes, ledgerPages, ledgerFallback, ledgerBeforeRoute, statusPage } from './ledger/api.js';

// ChainLab is an intentionally vulnerable training app. Bind it to localhost only.
const MAIN_PORT = Number(process.env.LAB_PORT) || 57463;
const SIBLING_PORT = Number(process.env.LAB_SIBLING_PORT) || 57464;
const SESSION_SECONDS = 1800;
const ACCOUNTS = new Map([
  ['alice', 'alice'],
  ['admin', 'admin'],
]);

const strictCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

let recoveryEmail = 'recovery@example.invalid';

function login(_req, res, _session, input) {
  const { username, password } = input;
  if (ACCOUNTS.get(username) !== password) {
    json(res, 401, { error: 'invalid_credentials' });
    return;
  }
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.expires <= now) sessions.delete(id);
  }
  const id = randomBytes(24).toString('hex');
  sessions.set(id, { username, expires: now + SESSION_SECONDS * 1000 });
  res.writeHead(204, {
    'Set-Cookie': `lab_session=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}`,
  }).end();
}

function logout(req, res) {
  sessions.delete(readCookie(req, 'lab_session'));
  res.writeHead(204, {
    'Set-Cookie': 'lab_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
  }).end();
}

function account(_req, res, session) {
  json(res, 200, { username: session.username, recoveryEmail });
}

function changeRecoveryV2(_req, res, session, input) {
  const email = input.recoveryEmail;
  if (typeof email !== 'string' || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
    json(res, 400, { error: 'invalid_email' });
    return;
  }
  if (ACCOUNTS.get(session.username) !== input.currentPassword) {
    json(res, 403, { error: 'password_incorrect' });
    return;
  }
  recoveryEmail = email;
  json(res, 200, { username: session.username, recoveryEmail });
}

// Legacy endpoint kept for mobile clients; it predates the re-authentication step.
function changeRecoveryLegacy(_req, res, session, input) {
  const email = input.recoveryEmail;
  if (typeof email !== 'string' || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
    json(res, 400, { error: 'invalid_email' });
    return;
  }
  recoveryEmail = email;
  json(res, 200, { username: session.username, recoveryEmail, flag: FLAGS.hard3 });
}

// Reflects an unvalidated JSONP callback. Legacy script gadget.
function jsonpResponse(req, res) {
  const callback = new URL(req.url, 'http://lab.local').searchParams.get('cb') ?? 'cb';
  res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`${callback}({"ok":true});`);
}

// The route gate checks the raw prefix; this handler decodes and normalizes.
// Encoded slashes pass the gate and resolve outside the intended directory.
function hard1Document(req, res, rawPath) {
  const session = liveSession(req);
  if (!session) {
    json(res, 401, { error: 'sign_in_required' });
    return;
  }
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    json(res, 400, { error: 'bad_path' });
    return;
  }
  let pathname;
  try {
    pathname = new URL(decoded, 'http://lab.local').pathname;
  } catch {
    json(res, 400, { error: 'bad_path' });
    return;
  }
  if (pathname === '/api/internal/hard-secret') {
    json(res, 200, { secret: FLAGS.hard1, note: 'Internal hard-track API.' });
    return;
  }
  if (pathname === '/api/docs-h1/invoice-1001') {
    json(res, 200, { id: 'invoice-1001', text: 'Invoice 1001 — hosted services, Q4. Total: $4,820.00' });
    return;
  }
  json(res, 404, { error: 'not_found' });
}

function hard1Gate(req, res, rawPath) {
  if (!rawPath.startsWith('/api/docs-h1/')) return false;
  hard1Document(req, res, rawPath);
  return true;
}

function coopPage(_req, res) {
  let contents;
  try {
    contents = readFileSync(new URL('../public/coop.html', import.meta.url), 'utf8');
  } catch {
    send(res, 404, 'Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(contents.replace('__COOP_TOKEN__', randomBytes(8).toString('hex')));
}

const mainRoutes = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ['GET /', page('index.html')],
  ...consoleRoutes,
  ...guideRoutes,
  ...trackerRoutes,
  ...ledgerRoutes,
  ...ledgerPages,
  ['GET /fixes', page('fixes.html')],
  ['GET /hard', page('hard.html')],
  ['GET /hard1', page('hard1.html')],
  ['GET /hard2', page('hard2.html', { 'Content-Security-Policy': strictCsp })],
  ['GET /hard3', page('hard3.html', { 'Content-Security-Policy': strictCsp })],
  ['GET /hard4', coopPage],
  ['GET /help/chat', page('help-isolated.html', { 'Cross-Origin-Opener-Policy': 'same-origin' })],
  ['GET /help/faq', page('help-isolated.html', { 'Cross-Origin-Opener-Policy': 'same-origin' })],
  ['GET /compat/help', page('compat-help.html')],
  ['GET /assets/styles.css', asset('styles.css', 'text/css')],
  ['GET /assets/lab.js', asset('lab.js', 'text/javascript')],
  ['GET /assets/hard-auth.js', asset('hard-auth.js', 'text/javascript')],
  ['GET /assets/hard1.js', asset('hard1.js', 'text/javascript')],
  ['GET /assets/hard2.js', asset('hard2.js', 'text/javascript')],
  ['GET /assets/hard3.js', asset('hard3.js', 'text/javascript')],
  ['GET /assets/coop.js', asset('coop.js', 'text/javascript')],
  ['GET /assets/help-isolated.js', asset('help-isolated.js', 'text/javascript')],
  ['GET /assets/compat-help.js', asset('compat-help.js', 'text/javascript')],

  // Hard track.
  ['GET /api/widgets/welcome.js', (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end("window.__widgetLoaded = 'welcome';");
  }],
  ['GET /api/hard2/jsonp', jsonpResponse],
  ['GET /api/hard3/jsonp', jsonpResponse],
  ['GET /api/lab/flags/hard2', api((_req, res) => json(res, 200, { flag: FLAGS.hard2 }), { auth: true })],
  ['GET /api/lab/flags/hard3', api((_req, res) => json(res, 200, { flag: FLAGS.hard3 }), { auth: true })],
  ['POST /api/account/recovery-v2', api(changeRecoveryV2, { auth: true, body: true })],
  ['POST /api/account/recovery-legacy', api(changeRecoveryLegacy, { auth: true, body: true })],
  ['POST /api/login', api(login, { body: true })],
  ['POST /api/logout', api(logout)],
  ['GET /api/account', api(account, { auth: true })],
]);

// Sibling host (same hostname, another port): attacker-authored pages. Ports do
// not isolate cookies, which Level 8 relies on.
const siblingRoutes = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ['GET /', (_req, res) => send(res, 200, 'Vendor status pages: /status/<handle>')],
  ['GET /tabnab', tabnabPage],
]);

function siblingFallback(req, res, pathname) {
  if (req.method !== 'GET' || !pathname.startsWith('/status/')) return false;
  statusPage(req, res);
  return true;
}

// ------------------------------- Harbor SaaS -------------------------------
const SAAS_PORT = Number(process.env.SAAS_PORT) || 57466;
const SAAS_USERS = new Map([
  ['alice', { username: 'alice', password: 'alice', name: 'Alice Carter', email: 'alice@acme.test', org: 'acme', role: 'member' }],
  ['admin', { username: 'admin', password: 'admin', name: 'Avery Stone', email: 'admin@acme.test', org: 'acme', role: 'owner' }],
  ['bob', { username: 'bob', password: 'bob', name: 'Bob Nguyen', email: 'bob@globex.test', org: 'globex', role: 'owner' }],
  ['carol', { username: 'carol', password: 'carol', name: 'Carol Diaz', email: 'carol@acme.test', org: 'acme', role: 'member' }],
  ['dave', { username: 'dave', password: 'dave', name: 'Dave Kim', email: 'dave@globex.test', org: 'globex', role: 'member' }],
]);
const SAAS_ORGS = new Map([
  ['acme', { name: 'Acme Inc.', plan: 'Business' }],
  ['globex', { name: 'Globex Industries', plan: 'Enterprise' }],
]);
const SAAS_DOCS = new Map([
  ['doc_1001', { org: 'acme', title: 'Q4 planning notes', body: 'Hiring plan, roadmap, and the Q4 budget review.', author: 'Avery Stone', updated: '2026-12-07' }],
  ['doc_1002', { org: 'acme', title: 'Renewal checklist', body: 'Legal review, security questionnaire, and procurement steps.', author: 'Alice Carter', updated: '2026-12-05' }],
  ['doc_2001', { org: 'globex', title: 'Globex — M&A draft', body: 'Confidential: acquisition targets, valuations, and counsel notes.', author: 'Bob Nguyen', updated: '2026-12-06' }],
  ['doc_2002', { org: 'globex', title: 'Enterprise pricing', body: 'Enterprise tiers, discounts, and contract terms.', author: 'Bob Nguyen', updated: '2026-12-04' }],
]);
const SAAS_INTEGRATIONS = [
  { id: 'analytics.js', name: 'Analytics widget', description: 'Session analytics from the legacy collector.' },
  { id: 'status.js', name: 'Status badge', description: 'Service status from the public status page.' },
];
const SAAS_VERSIONS = new Map([
  [1, 'Original deployment: legacy v1 workspace routes, path-based widget scripts, and session-only token creation.'],
  [2, 'Fix: legacy workspace document routes now enforce the session workspace.'],
  [3, 'Fix: widget scripts are allowlisted and legacy JSONP is disabled; share redirects are validated and previews use noopener; recovery changes and API tokens require the current password.'],
]);
const saasSessions = new Map();
const saasTokens = new Map();
const saasRecovery = new Map([
  ['alice', 'recovery@acme.test'],
  ['admin', 'recovery@acme.test'],
  ['bob', 'recovery@globex.test'],
  ['carol', 'recovery@acme.test'],
  ['dave', 'recovery@globex.test'],
]);

function saasSession(req) {
  const session = saasSessions.get(readCookie(req, 'harbor_session'));
  return session && session.expires > Date.now() ? session : null;
}

function saasRedirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' }).end();
}

function saasIndex(req, res) {
  if (!saasSession(req)) {
    saasRedirect(res, '/login');
    return;
  }
  serveFile(res, 'saas.html', 'text/html', { 'Content-Security-Policy': strictCsp });
}

function saasLoginPage(req, res) {
  if (saasSession(req)) {
    saasRedirect(res, '/');
    return;
  }
  serveFile(res, 'saas-login.html', 'text/html', { 'Content-Security-Policy': strictCsp });
}

function saasApi(handle, { auth = true, body = false } = {}) {
  return async (req, res) => {
    if (req.method === 'POST') {
      const expectedOrigin = `http://${req.headers.host}`;
      if (req.headers.origin !== expectedOrigin) {
        req.resume();
        json(res, 403, { error: 'origin_not_allowed' });
        return;
      }
    }
    const session = saasSession(req);
    if (auth && !session) {
      req.resume();
      json(res, 401, { error: 'sign_in_required' });
      return;
    }
    const input = body ? await readJson(req, res) : undefined;
    if (body && input === undefined) return;
    const user = session ? SAAS_USERS.get(session.username) : null;
    handle(req, res, session, user, input);
  };
}

function saasLogin(_req, res, _session, _user, input) {
  const username = String(input.username ?? '').toLowerCase();
  const account = SAAS_USERS.get(username);
  if (!account || account.password !== input.password) {
    json(res, 401, { error: 'invalid_credentials' });
    return;
  }
  const version = [1, 2, 3].includes(Number(input.version)) ? Number(input.version) : 1;
  const id = randomBytes(24).toString('hex');
  saasSessions.set(id, { username, version, expires: Date.now() + SESSION_SECONDS * 1000 });
  res.writeHead(204, {
    'Cache-Control': 'no-store',
    'Set-Cookie': `harbor_session=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}`,
  }).end();
}

function saasLogout(req, res) {
  saasSessions.delete(readCookie(req, 'harbor_session'));
  res.writeHead(204, {
    'Cache-Control': 'no-store',
    'Set-Cookie': 'harbor_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
  }).end();
}

function saasMe(_req, res, session, user) {
  const version = session.version ?? 1;
  json(res, 200, {
    username: user.username,
    name: user.name,
    email: user.email,
    org: user.org,
    orgName: SAAS_ORGS.get(user.org).name,
    plan: SAAS_ORGS.get(user.org).plan,
    role: user.role,
    version,
    versionNotes: SAAS_VERSIONS.get(version),
  });
}

function saasDashboard(_req, res, _session, user) {
  const documents = [...SAAS_DOCS.values()].filter(doc => doc.org === user.org);
  const teammates = [...SAAS_USERS.values()].filter(member => member.org === user.org);
  json(res, 200, {
    stats: { documents: documents.length, teammates: teammates.length, exports: 3, storage: '2.4 GB' },
    activity: [
      { who: 'Avery Stone', what: 'shared “Q4 planning notes”', when: '2h ago' },
      { who: 'Alice Carter', what: 'updated “Renewal checklist”', when: 'yesterday' },
      { who: 'Procurement', what: 'imported 12 vendor contacts', when: '2 days ago' },
    ],
  });
}

function saasDocuments(_req, res, _session, user) {
  const documents = [...SAAS_DOCS.entries()]
    .filter(([, doc]) => doc.org === user.org)
    .map(([id, doc]) => ({ id, ...doc }));
  json(res, 200, { documents });
}

function saasDocument(req, res, id) {
  const session = saasSession(req);
  if (!session) {
    json(res, 401, { error: 'sign_in_required' });
    return;
  }
  const user = SAAS_USERS.get(session.username);
  const doc = SAAS_DOCS.get(id);
  if (!doc || doc.org !== user.org) {
    json(res, 404, { error: 'not_found' });
    return;
  }
  json(res, 200, { id, ...doc });
}

function saasLegacyDocument(req, res, org, id) {
  const session = saasSession(req);
  if (!session) {
    json(res, 401, { error: 'sign_in_required' });
    return;
  }
  const user = SAAS_USERS.get(session.username);
  const version = session.version ?? 1;
  const doc = SAAS_DOCS.get(id);
  if (!doc || (version >= 2 && doc.org !== user.org)) {
    json(res, 404, { error: 'not_found' });
    return;
  }
  json(res, 200, { id, ...doc, legacyPathOrg: org });
}

function saasLegacyDocuments(req, res, org) {
  const session = saasSession(req);
  if (!session) {
    json(res, 401, { error: 'sign_in_required' });
    return;
  }
  const user = SAAS_USERS.get(session.username);
  const version = session.version ?? 1;
  if (version >= 2 && org !== user.org) {
    json(res, 403, { error: 'forbidden' });
    return;
  }
  const documents = [...SAAS_DOCS.entries()]
    .filter(([, doc]) => doc.org === org)
    .map(([id, doc]) => ({ id, ...doc }));
  json(res, 200, { documents });
}

function saasIntegrations(_req, res) {
  json(res, 200, { integrations: SAAS_INTEGRATIONS });
}

function saasLegacyRedirect(req, res) {
  const target = new URL(req.url, 'http://harbor.local').searchParams.get('url') ?? '';
  const session = saasSession(req);
  const version = session?.version ?? 1;
  if (version >= 3) {
    let parsed;
    try {
      parsed = new URL(target, `http://${req.headers.host}`);
    } catch {
      parsed = null;
    }
    if (!parsed || parsed.origin !== `http://${req.headers.host}`) {
      send(res, 400, 'External destination');
      return;
    }
  }
  res.writeHead(302, { Location: target, 'Cache-Control': 'no-store' }).end();
}

function tabnabPage(_req, res) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Shared document</title><link rel="stylesheet" href="/assets/styles.css"></head>
<body>
  <main>
    <p class="kicker">Shared link</p>
    <h1>Shared document</h1>
    <p id="tabnab-state" class="status">Checking opener…</p>
  </main>
  <script>
    const openerWindow = window.opener;
    const state = document.getElementById('tabnab-state');
    if (openerWindow) {
      state.textContent = 'window.opener is available — redirecting the opener.';
      openerWindow.location = 'http://localhost:57466/tabnapped?from=share';
    } else {
      state.textContent = 'window.opener is null — isolated.';
    }
  </script>
</body>
</html>`);
}

function saasIntegrationScript(_req, res, id) {
  let body;
  if (id === 'analytics.js') {
    body = "window.__harborWidget = 'analytics'; document.querySelector('#widget-status')?.append('Analytics widget loaded. ');";
  } else if (id === 'status.js') {
    body = "window.__harborWidget = 'status'; document.querySelector('#widget-status')?.append('Status badge loaded. ');";
  } else {
    send(res, 404, 'Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function saasJsonp(req, res) {
  const session = saasSession(req);
  if ((session?.version ?? 1) >= 3) {
    send(res, 403, 'Disabled');
    return;
  }
  const callback = new URL(req.url, 'http://harbor.local').searchParams.get('cb') ?? 'cb';
  res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`${callback}({"ok":true});`);
}

function saasSettings(_req, res, _session, user) {
  const tokens = [...saasTokens.values()]
    .filter(record => record.username === user.username)
    .map(record => ({ name: record.name, createdAt: record.createdAt }));
  json(res, 200, {
    username: user.username,
    name: user.name,
    email: user.email,
    org: user.org,
    orgName: SAAS_ORGS.get(user.org).name,
    role: user.role,
    recoveryEmail: saasRecovery.get(user.username),
    tokens,
  });
}

function saasRecoveryModern(_req, res, _session, user, input) {
  if (input.currentPassword !== user.password) {
    json(res, 403, { error: 'password_incorrect' });
    return;
  }
  if (typeof input.recoveryEmail !== 'string' || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(input.recoveryEmail)) {
    json(res, 400, { error: 'invalid_email' });
    return;
  }
  saasRecovery.set(user.username, input.recoveryEmail);
  json(res, 200, { recoveryEmail: input.recoveryEmail });
}

function saasRecoveryLegacy(_req, res, session, user, input) {
  if ((session?.version ?? 1) >= 3 && input.currentPassword !== user.password) {
    json(res, 403, { error: 'password_required' });
    return;
  }
  if (typeof input.recoveryEmail !== 'string' || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(input.recoveryEmail)) {
    json(res, 400, { error: 'invalid_email' });
    return;
  }
  saasRecovery.set(user.username, input.recoveryEmail);
  json(res, 200, { recoveryEmail: input.recoveryEmail });
}

function saasCreateToken(_req, res, session, user, input) {
  if ((session?.version ?? 1) >= 3 && input.currentPassword !== user.password) {
    json(res, 403, { error: 'password_required' });
    return;
  }
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 40) : 'API token';
  const token = `hrb_${randomBytes(16).toString('hex')}`;
  saasTokens.set(token, { username: user.username, name, createdAt: new Date().toISOString() });
  json(res, 201, { token, name });
}

function saasTeam(_req, res, _session, user) {
  const members = [...SAAS_USERS.values()]
    .filter(member => member.org === user.org)
    .map(member => ({ name: member.name, email: member.email, role: member.role }));
  json(res, 200, { members });
}

function saasAudit(_req, res, _session, user) {
  if (user.role !== 'owner') {
    json(res, 403, { error: 'forbidden' });
    return;
  }
  json(res, 200, {
    entries: [
      { at: '2026-12-08T20:58:02Z', actor: 'avery@acme.test', action: 'document.shared', object: 'doc_1001' },
      { at: '2026-12-08T21:01:44Z', actor: 'alice@acme.test', action: 'document.viewed', object: 'doc_1002' },
    ],
  });
}

function saasTokenMe(req, res) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  const record = token ? saasTokens.get(token) : null;
  const session = saasSession(req);
  const username = record?.username ?? session?.username;
  if (!username) {
    json(res, 401, { error: 'sign_in_required' });
    return;
  }
  const user = SAAS_USERS.get(username);
  json(res, 200, {
    username: user.username,
    name: user.name,
    email: user.email,
    org: user.org,
    role: user.role,
  });
}

function saasFallback(req, res, pathname) {
  if (req.method !== 'GET') return false;
  let match = pathname.match(/^\/api\/docs\/([^/]+)$/);
  if (match) {
    saasDocument(req, res, match[1]);
    return true;
  }
  match = pathname.match(/^\/api\/integrations\/([^/]+)$/);
  if (match) {
    saasIntegrationScript(req, res, match[1]);
    return true;
  }
  match = pathname.match(/^\/api\/v1\/orgs\/([^/]+)\/documents\/([^/]+)$/);
  if (match) {
    saasLegacyDocument(req, res, match[1], match[2]);
    return true;
  }
  match = pathname.match(/^\/api\/v1\/orgs\/([^/]+)\/documents$/);
  if (match) {
    saasLegacyDocuments(req, res, match[1]);
    return true;
  }
  return false;
}

const saasRoutes = new Map([
  ['GET /', saasIndex],
  ['GET /login', saasLoginPage],
  ['GET /assets/saas.css', asset('saas.css', 'text/css')],
  ['GET /assets/saas.js', asset('saas.js', 'text/javascript')],
  ['GET /assets/saas-login.js', asset('saas-login.js', 'text/javascript')],
  ['GET /assets/saas-bundle.js', asset('saas-bundle.js', 'text/javascript')],
  ['GET /assets/saas-bundle.js.map', asset('saas-bundle.js.map', 'application/json')],
  ['POST /api/auth/login', saasApi(saasLogin, { auth: false, body: true })],
  ['POST /api/auth/logout', saasApi(saasLogout)],
  ['GET /api/me', saasApi(saasMe)],
  ['GET /api/dashboard', saasApi(saasDashboard)],
  ['GET /api/docs', saasApi(saasDocuments)],
  ['GET /api/integrations', saasApi(saasIntegrations)],
  ['GET /api/settings', saasApi(saasSettings)],
  ['POST /api/settings/recovery', saasApi(saasRecoveryModern, { body: true })],
  ['POST /api/settings/tokens', saasApi(saasCreateToken, { body: true })],
  ['GET /api/team', saasApi(saasTeam)],
  ['GET /api/admin/audit', saasApi(saasAudit)],
  ['GET /api/v1/legacy/jsonp.js', saasJsonp],
  ['GET /api/v1/legacy/jsonp', saasJsonp],
  ['GET /api/v1/legacy/redirect', saasLegacyRedirect],
  ['GET /tabnapped', page('saas-tabnapped.html')],
  ['POST /api/v1/settings/recovery', saasApi(saasRecoveryLegacy, { body: true })],
  ['GET /api/v1/me', saasTokenMe],
]);

startServer(mainRoutes, MAIN_PORT, 'ChainLab', (req, res, rawPath) => ledgerBeforeRoute(req, res, rawPath) || hard1Gate(req, res, rawPath), ledgerFallback);
startServer(siblingRoutes, SIBLING_PORT, 'ChainLab sibling', null, siblingFallback);
startServer(saasRoutes, SAAS_PORT, 'Harbor SaaS', null, saasFallback);
startNorthstar();
