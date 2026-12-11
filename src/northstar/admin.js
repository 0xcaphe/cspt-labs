import { send, readCookie, readJson, serveFile, asset } from '../http.js';
import {
  world, stageOf, bossOn, hex, pkceChallenge, escapeHtml, recordAto, adminCsp, SEED_OWNERS, NS_IDP_ORIGIN, CHAINS, PREVIEW_ORIGIN,
} from './state.js';
import { deliverMail } from './exploit.js';
import { redeemIdpCode } from './idp.js';
import { parseSimple, parsePhp, firstOf, rawCount } from './cookies.js';

const SESSION_MS = 30 * 60 * 1000;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const SCOPE_CATALOG = ['read_products', 'write_staff'];
const SHOP_NAMES = { acme: 'Acme Outfitters', 'mallory-goods': 'Mallory Goods' };
const CDN_APPS = { 'shipping-rates': 'Shipping Rates', 'reviews-plus': 'Reviews Plus' };

const originOf = (req) => `http://${req.headers.host}`;

// Admin JSON. `no-store, private` only once C4 ships it; the edge ignores it anyway.
function nsJson(res, status, body, headers = {}) {
  const head = { 'Content-Type': 'application/json; charset=utf-8', ...headers };
  if (stageOf('c4') >= 1) head['Cache-Control'] = 'no-store, private';
  res.writeHead(status, head);
  res.end(JSON.stringify(body));
}

function nsText(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function noContent(res, headers = {}) {
  res.writeHead(204, { 'Cache-Control': 'no-store', ...headers }).end();
}

function redirect(res, location, headers = {}) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...headers }).end();
}

function live(session) {
  return session && session.expires > Date.now() ? session : null;
}

function createSession(username) {
  const session = { id: hex(16), token: `nss_${hex(24)}`, username, expires: Date.now() + SESSION_MS };
  world.adminSessions.set(session.id, session);
  world.sessionsByToken.set(session.token, session);
  return session;
}

function sessionCookie(session) {
  return `ns_session=${session.id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1800`;
}

function dropSession(session) {
  if (!session) return;
  world.adminSessions.delete(session.id);
  world.sessionsByToken.delete(session.token);
}

function cookieSession(req) {
  return live(world.adminSessions.get(readCookie(req, 'ns_session')));
}

// A bearer token used without its own session cookie is a stolen token.
function bearerSession(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
  if (!match) return null;
  const session = live(world.sessionsByToken.get(match[1]));
  if (!session) return null;
  if (readCookie(req, 'ns_session') !== session.id) recordAto('session-token', session.username);
  return session;
}

function nsApi(handler, { auth = 'bearer', body = false, originCheck = true } = {}) {
  return async (req, res, params = []) => {
    if ((req.method === 'POST' || req.method === 'PUT') && originCheck && req.headers.origin !== originOf(req)) {
      req.resume();
      nsJson(res, 403, { error: 'origin_not_allowed' });
      return;
    }
    let session = null;
    let appToken = null;
    if (auth === 'bearer') session = bearerSession(req);
    else if (auth === 'cookie') session = cookieSession(req);
    else if (auth === 'staff') {
      session = bearerSession(req);
      if (!session) appToken = world.appTokens.get(req.headers['x-ns-access-token']) ?? null;
    }
    if (auth !== 'none' && !session && !appToken) {
      req.resume();
      nsJson(res, 401, { error: 'sign_in_required' });
      return;
    }
    const input = body ? await readJson(req, res) : undefined;
    if (body && input === undefined) return;
    const user = session ? world.users.get(session.username) : null;
    await handler(req, res, { session, user, appToken, input, url: new URL(req.url, 'http://ns.local'), params });
  };
}

function bossOnly(handler) {
  return (req, res, params) => {
    if (!bossOn()) {
      req.resume();
      send(res, 404, 'Not found');
      return;
    }
    return handler(req, res, params);
  };
}

// ---------------------------------------------------------------- auth

function login(_req, res, { input }) {
  const user = world.users.get(input.username);
  if (!user || typeof input.password !== 'string' || user.password !== input.password) {
    nsJson(res, 401, { error: 'invalid_credentials' });
    return;
  }
  const session = createSession(user.username);
  nsJson(res, 200, { sessionToken: session.token }, { 'Set-Cookie': [sessionCookie(session), ...linkCookiesAtSignIn()] });
}

function logout(_req, res, { session }) {
  dropSession(session);
  noContent(res, { 'Set-Cookie': 'ns_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
}

function flags(_req, res) {
  nsJson(res, 200, {
    stages: Object.fromEntries(CHAINS.map((c) => [c, stageOf(c)])),
    boss: bossOn(),
  });
}

function sessionInfo(_req, res, { session, user }) {
  nsJson(res, 200, { username: user.username, email: user.email, shop: user.shop, sessionToken: session.token });
}

function legacySession(req, res, ctx) {
  if (stageOf('c4') === 3 && ctx.params[0] !== 'json') {
    send(res, 404, 'Not found');
    return;
  }
  sessionInfo(req, res, ctx);
}

function shop(_req, res, { user, appToken }) {
  const handle = user ? user.shop : appToken.shop;
  const owner = [...world.users.values()].find((u) => u.shop === handle && u.role === 'owner');
  nsJson(res, 200, { shop: handle, name: SHOP_NAMES[handle] ?? handle, owner: owner?.username ?? null });
}

function changeEmail(_req, res, { user, input }) {
  if (typeof input.email !== 'string' || !EMAIL_RE.test(input.email)) {
    nsJson(res, 400, { error: 'invalid_email' });
    return;
  }
  if (stageOf('c1') === 3 && input.currentPassword !== user.password) {
    nsJson(res, 403, { error: 'password_incorrect' });
    return;
  }
  user.email = input.email;
  nsJson(res, 200, { email: user.email });
}

function resetRequest(_req, res, { input }) {
  const email = typeof input.email === 'string' ? input.email : '';
  const user = [...world.users.values()].find((u) => u.email === email);
  if (user) {
    const token = `rst_${hex(16)}`;
    world.resetTokens.set(token, user.username);
    if (email.endsWith('@exploit.test')) deliverMail(email, 'Northstar password reset', `Reset token: ${token}`);
  }
  noContent(res);
}

function resetConfirm(_req, res, { input }) {
  const username = world.resetTokens.get(input.token);
  const user = username && world.users.get(username);
  if (!user) {
    nsJson(res, 400, { error: 'invalid_token' });
    return;
  }
  if (typeof input.password !== 'string' || input.password.length < 4) {
    nsJson(res, 400, { error: 'weak_password' });
    return;
  }
  user.password = input.password;
  world.resetTokens.delete(input.token);
  if (user.email !== user.seedEmail) recordAto('password-reset', user.username);
  noContent(res);
}

function ssoStart(req, res) {
  const state = hex(16);
  const cookies = [`ns_oauth_state=${state}; HttpOnly; SameSite=Lax; Path=/admin`];
  let pkce = '';
  if (stageOf('c5') === 3) {
    const verifier = hex(32);
    cookies.push(`ns_pkce=${verifier}; HttpOnly; SameSite=Lax; Path=/admin`);
    pkce = `&code_challenge=${pkceChallenge(verifier)}&code_challenge_method=S256`;
  }
  const redirectUri = `${originOf(req)}/admin/auth/callback?provider=partnerid`;
  redirect(res, `${NS_IDP_ORIGIN}/authorize?client_id=northstar-admin&response_type=code&state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}${pkce}`, { 'Set-Cookie': cookies });
}

function ssoCallback(req, res, { url, params }) {
  if (params[0] !== 'partnerid') {
    send(res, 404, 'Not found');
    return;
  }
  const state = url.searchParams.get('state');
  if (!state || state !== readCookie(req, 'ns_oauth_state')) {
    nsJson(res, 400, { error: 'invalid_state' });
    return;
  }
  const issued = redeemIdpCode(url.searchParams.get('code'), {
    redirectUri: `${originOf(req)}/admin/auth/callback?provider=partnerid`,
    codeVerifier: readCookie(req, 'ns_pkce'),
  });
  if (!issued) {
    nsJson(res, 400, { error: 'invalid_code' });
    return;
  }
  const username = world.identities.get(issued.subject);
  if (!username) {
    nsJson(res, 403, { error: 'identity_not_linked' });
    return;
  }
  const session = createSession(username);
  if (issued.state !== state) recordAto('sso-code', username);
  if (SEED_OWNERS[issued.subject] !== username) recordAto('sso-link', username);
  nsJson(res, 200, { sessionToken: session.token }, {
    'Set-Cookie': [
      sessionCookie(session),
      'ns_oauth_state=; HttpOnly; SameSite=Lax; Path=/admin; Max-Age=0',
      'ns_pkce=; HttpOnly; SameSite=Lax; Path=/admin; Max-Age=0',
      ...linkCookiesAtSignIn(),
    ],
  });
}

// ---------------------------------------------------------------- Partner ID linking (C7)

const LINK_PATH = '/admin/auth/partnerid/link';

function linkCookie(name, value, httpOnly) {
  return `${name}=${value}; ${httpOnly ? 'HttpOnly; ' : ''}SameSite=Lax; Path=/admin`;
}

// From S1 the link state and PKCE verifier are issued at every sign-in, so a
// signed-in admin always carries them.
function linkCookiesAtSignIn() {
  const c7 = stageOf('c7');
  if (c7 !== 1 && c7 !== 2) return [];
  return [linkCookie('ns_link_state', hex(16), true), linkCookie('ns_link_pkce', hex(32), true)];
}

// S0/S1: first occurrence wins. S2: a WAF rejects duplicate names in the raw
// header, then the PHP-style framework parses (and mangles) the names.
function readLinkCookies(req) {
  const header = req.headers.cookie ?? '';
  if (stageOf('c7') === 2) {
    if (rawCount(header, 'ns_link_state') > 1 || rawCount(header, 'ns_link_pkce') > 1) return { blocked: true };
    const cookies = parsePhp(header);
    return { state: firstOf(cookies, 'ns_link_state'), verifier: firstOf(cookies, 'ns_link_pkce') };
  }
  const cookies = parseSimple(header);
  return { state: firstOf(cookies, 'ns_link_state'), verifier: firstOf(cookies, 'ns_link_pkce') };
}

function linkStart(req, res) {
  const session = cookieSession(req);
  if (!session) {
    redirect(res, '/admin/login');
    return;
  }
  const c7 = stageOf('c7');
  let state = hex(16);
  let verifier = hex(32);
  const cookies = [];
  if (c7 === 3) {
    session.linkFlow = { state, verifier };
  } else if (c7 === 0) {
    cookies.push(linkCookie('ns_link_state', state, false), linkCookie('ns_link_pkce', verifier, false));
  } else {
    const issued = readLinkCookies(req);
    if (issued.state && issued.verifier) ({ state, verifier } = issued);
    else cookies.push(linkCookie('ns_link_state', state, true), linkCookie('ns_link_pkce', verifier, true));
  }
  const redirectUri = `${originOf(req)}${LINK_PATH}/callback`;
  redirect(res, `${NS_IDP_ORIGIN}/authorize?client_id=northstar-admin&response_type=code&state=${state}`
    + `&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${pkceChallenge(verifier)}&code_challenge_method=S256`,
  cookies.length ? { 'Set-Cookie': cookies } : {});
}

function linkCallback(req, res) {
  const session = cookieSession(req);
  if (!session) {
    redirect(res, '/admin/login');
    return;
  }
  const url = new URL(req.url, 'http://ns.local');
  const c7 = stageOf('c7');
  const stored = c7 === 3 ? (session.linkFlow ?? {}) : readLinkCookies(req);
  if (stored.blocked) {
    send(res, 400, 'Request blocked: duplicate cookie name');
    return;
  }
  const state = url.searchParams.get('state');
  if (!state || state !== stored.state) {
    redirect(res, '/admin/settings?link_error=invalid_state');
    return;
  }
  const issued = redeemIdpCode(url.searchParams.get('code'), {
    redirectUri: `${originOf(req)}${LINK_PATH}/callback`,
    codeVerifier: stored.verifier,
  });
  if (!issued) {
    redirect(res, '/admin/settings?link_error=invalid_code');
    return;
  }
  if (c7 === 3) delete session.linkFlow;
  world.identities.set(issued.subject, session.username);
  redirect(res, `/admin/settings?linked=${encodeURIComponent(issued.subject)}`);
}

function legacyLogout(req, res, { url }) {
  const returnTo = url.searchParams.get('return_to') ?? '';
  const origin = originOf(req);
  const c5 = stageOf('c5');
  let location = null;
  if (!returnTo) location = '/admin/login';
  else if (c5 <= 1) location = returnTo;
  else if (c5 === 2) {
    try {
      const target = new URL(returnTo, origin);
      if (target.origin === origin || target.origin === NS_IDP_ORIGIN) location = target.href;
    } catch {
      location = null;
    }
  } else if (/^\/admin\//.test(returnTo)) location = returnTo;
  if (!location) {
    send(res, 400, 'Invalid destination');
    return;
  }
  dropSession(cookieSession(req));
  redirect(res, location, { 'Set-Cookie': 'ns_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
}

// ---------------------------------------------------------------- orders (C1)

function shopOrder(user, number) {
  const order = world.orders.get(Number(number));
  return order && order.shop === user.shop && /^\d+$/.test(number) ? order : null;
}

function orders(_req, res, { user }) {
  const list = [...world.orders.values()].filter((o) => o.shop === user.shop)
    .map(({ number, total, note }) => ({ number, total, note }));
  nsJson(res, 200, { orders: list });
}

function order(_req, res, { user, params }) {
  const found = shopOrder(user, params[0]);
  if (!found) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  nsJson(res, 200, { number: found.number, total: found.total, email: found.email, note: found.note });
}

function timeline(_req, res, { user, params }) {
  const found = shopOrder(user, params[0]);
  if (!found) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  if (stageOf('c1') === 3) {
    nsJson(res, 200, { events: ['Order placed', 'Payment captured'] });
    return;
  }
  nsText(res, 200, 'text/html', `<ol><li>Order #${escapeHtml(found.number)} placed by ${escapeHtml(found.email)}</li><li>Payment captured (${escapeHtml(found.total)})</li></ol>`);
}

function packingSlip(_req, res, { user, params }) {
  const found = shopOrder(user, params[0]);
  if (!found) {
    send(res, 404, 'Not found');
    return;
  }
  const note = stageOf('c1') === 3 ? escapeHtml(found.note) : found.note;
  nsText(res, 200, 'text/html', `<h3>Packing slip #${found.number}</h3><div class="note">${note}</div>`);
}

function carrierRates(_req, res, { url }) {
  if (stageOf('c1') === 3) {
    send(res, 404, 'Not found');
    return;
  }
  const callback = url.searchParams.get('callback') ?? 'cb';
  nsText(res, 200, 'application/javascript', `${callback}({"rates":[]});`);
}

// ---------------------------------------------------------------- apps (C2)

function installedApps(user) {
  return world.installedApps.get(user.shop) ?? [];
}

function apps(_req, res, { user }) {
  nsJson(res, 200, { apps: installedApps(user) });
}

function launch(_req, res, { user, params }) {
  if (!installedApps(user).some((a) => a.handle === params[0])) {
    send(res, 404, 'Not found');
    return;
  }
  redirect(res, `/admin/apps-cdn/${params[0]}/index.html`);
}

function appsRedirect(req, res, { url }) {
  const returnTo = url.searchParams.get('return_to') ?? '';
  const origin = originOf(req);
  const c2 = stageOf('c2');
  let ok;
  if (c2 === 0) ok = returnTo !== '';
  else if (c2 === 1) ok = returnTo.startsWith('/') && !returnTo.startsWith('//');
  else if (c2 === 2) {
    try {
      ok = new URL(returnTo, origin).origin === origin;
    } catch {
      ok = false;
    }
  } else ok = /^\/admin\/apps-cdn\/[a-z-]+\/index\.html$/.test(returnTo);
  if (!ok) {
    send(res, 400, 'Invalid destination');
    return;
  }
  redirect(res, returnTo);
}

function cdnApp(_req, res, params) {
  const name = CDN_APPS[params[0]];
  if (!name) {
    send(res, 404, 'Not found');
    return;
  }
  nsText(res, 200, 'text/html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${name}</title></head>
<body style="font-family:system-ui;margin:0;padding:1rem;background:#f8fafc;color:#0f172a">
<h2 style="margin-top:0">${name}</h2><p>Embedded app running inside Northstar admin. Last sync: just now.</p>
<script>parent.postMessage({ type: 'ns:toast', html: '<b>${name}</b> synced', text: '${name} synced' }, '*');</script>
</body></html>`);
}

function legacyRelay(file, type) {
  return (_req, res) => {
    if (stageOf('c2') > 2) {
      send(res, 404, 'Not found');
      return;
    }
    serveFile(res, file, type);
  };
}

// ---------------------------------------------------------------- notifications + identities (C3)

function userNotifications(user) {
  return [...world.notifications.values()].filter((n) => n.username === user.username);
}

function notifications(_req, res, { user }) {
  nsJson(res, 200, { notifications: userNotifications(user) });
}

function notification(_req, res, { user, params }) {
  const found = world.notifications.get(params[0]);
  if (!found || found.username !== user.username) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  nsJson(res, 200, found);
}

function ackNotification(_req, res, { user, params }) {
  const found = world.notifications.get(params[0]);
  if (!found || found.username !== user.username) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  found.seen = true;
  noContent(res);
}

function linkIdentity(user, { provider, subject, currentPassword }) {
  if (provider !== 'partnerid') return [400, 'invalid_provider'];
  if (typeof subject !== 'string' || !/^[^\s@]+@partnerid$/.test(subject)) return [400, 'invalid_subject'];
  if (stageOf('c3') === 3 && currentPassword !== user.password) return [403, 'password_incorrect'];
  world.identities.set(subject, user.username);
  return null;
}

function identities(_req, res, { user }) {
  const linked = [...world.identities].filter(([, username]) => username === user.username).map(([subject]) => subject);
  nsJson(res, 200, { identities: linked });
}

function addIdentity(_req, res, { user, input, url }) {
  const source = stageOf('c3') === 3 ? input : { ...Object.fromEntries(url.searchParams), ...input };
  const error = linkIdentity(user, source);
  if (error) {
    nsJson(res, error[0], { error: error[1] });
    return;
  }
  nsJson(res, 200, { linked: source.subject });
}

function runGraphql(req, res, user, query) {
  const q = String(query ?? '').trim();
  if (/^(query\s*)?\{\s*shop\s*\{/.test(q)) {
    nsJson(res, 200, { data: { shop: { name: SHOP_NAMES[user.shop] ?? user.shop, plan: 'Advanced' } } });
    return;
  }
  if (/^(query\s*)?\{\s*me\s*\{/.test(q)) {
    nsJson(res, 200, { data: { me: { username: user.username, email: user.email } } });
    return;
  }
  const link = /^mutation\b[\s\S]*\blinkIdentity\(\s*provider:\s*"([^"]+)"\s*,\s*subject:\s*"([^"]+)"(?:\s*,\s*currentPassword:\s*"([^"]*)")?\s*\)/.exec(q);
  if (link) {
    if (req.method === 'GET' && stageOf('c3') === 3) {
      nsJson(res, 405, { errors: [{ message: 'mutations require POST' }] });
      return;
    }
    const error = linkIdentity(user, { provider: link[1], subject: link[2], currentPassword: link[3] });
    if (error) {
      nsJson(res, 200, { errors: [{ message: error[1] }] });
      return;
    }
    nsJson(res, 200, { data: { linkIdentity: { ok: true } } });
    return;
  }
  nsJson(res, 400, { errors: [{ message: 'unsupported operation' }] });
}

// ---------------------------------------------------------------- themes (C4)

function themeAssets(_req, res) {
  nsJson(res, 200, { assets: [...world.themeAssets.keys()] });
}

function themeAsset(_req, res, { params }) {
  const body = world.themeAssets.get(params[0]);
  if (body === undefined) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  nsText(res, 200, params[0].endsWith('.css') ? 'text/css' : 'text/javascript', body);
}

// Theme preview: merchant-authored HTML served from the preview host.
function previewInfo(user) {
  return { shop: user.shop, html: world.previewThemes.get(user.shop) ?? '', url: `${PREVIEW_ORIGIN}/${user.shop}/` };
}

function getPreview(_req, res, { user }) {
  nsJson(res, 200, previewInfo(user));
}

function putPreview(_req, res, { user, input }) {
  if (user.role !== 'owner') {
    nsJson(res, 403, { error: 'owner_only' });
    return;
  }
  if (typeof input.html !== 'string' || input.html.length > 6000) {
    nsJson(res, 400, { error: 'invalid_html' });
    return;
  }
  world.previewThemes.set(user.shop, input.html);
  nsJson(res, 200, previewInfo(user));
}

// ---------------------------------------------------------------- staff + boss

function staffUpdate(_req, res, { user, appToken, input, params }) {
  const target = world.users.get(params[0]);
  if (!target) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  let allowed;
  if (user) {
    allowed = user.role === 'owner' && user.shop === target.shop;
    if (allowed && input.currentPassword !== user.password) {
      nsJson(res, 403, { error: 'password_incorrect' });
      return;
    }
  } else {
    allowed = appToken.shop === target.shop && appToken.scopes.includes('write_staff');
  }
  if (!allowed) {
    nsJson(res, 403, { error: 'insufficient_scope' });
    return;
  }
  if (typeof input.email !== 'string' || !EMAIL_RE.test(input.email)) {
    nsJson(res, 400, { error: 'invalid_email' });
    return;
  }
  target.email = input.email;
  nsJson(res, 200, { username: target.username, email: target.email });
}

function recommendations(_req, res) {
  const list = [...world.appClients.values()].filter((c) => c.developer)
    .map(({ handle, name, tagline, installPath }) => ({ handle, name, tagline, installPath }));
  nsJson(res, 200, { recommendations: list });
}

function partnerApp(_req, res, { user, params }) {
  const client = world.appClients.get(params[0]);
  if (!client) {
    nsJson(res, 404, { error: 'not_found' });
    return null;
  }
  if (client.developer !== user.username) {
    nsJson(res, 403, { error: 'not_developer' });
    return null;
  }
  return client;
}

function partnerAppView(client) {
  const { handle, clientSecret, redirectUri, installPath } = client;
  return { handle, clientId: handle, clientSecret, redirectUri, installPath };
}

function getPartnerApp(req, res, ctx) {
  const client = partnerApp(req, res, ctx);
  if (client) nsJson(res, 200, partnerAppView(client));
}

function putPartnerApp(req, res, ctx) {
  const client = partnerApp(req, res, ctx);
  if (!client) return;
  if (typeof ctx.input.installPath !== 'string' || ctx.input.installPath.length > 300) {
    nsJson(res, 400, { error: 'invalid_install_path' });
    return;
  }
  client.installPath = ctx.input.installPath;
  nsJson(res, 200, partnerAppView(client));
}

function installApp(_req, res, { params }) {
  const client = world.appClients.get(params[0]);
  if (!client) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  nsJson(res, 200, { consentUrl: `/admin/oauth/consent?client_id=${encodeURIComponent(client.handle)}&scope=${encodeURIComponent(client.scope)}` });
}

function oauthClient(_req, res, { params }) {
  const client = world.appClients.get(params[0]);
  if (!client) {
    nsJson(res, 404, { error: 'not_found' });
    return;
  }
  nsJson(res, 200, { clientId: client.handle, name: client.name, scopes: SCOPE_CATALOG });
}

function grant(_req, res, { user, input, url }) {
  const source = { ...Object.fromEntries(url.searchParams), ...input };
  const client = world.appClients.get(source.client_id);
  if (!client) {
    nsJson(res, 400, { error: 'invalid_client' });
    return;
  }
  const scopes = String(source.scope ?? '').split(/[\s,]+/).filter(Boolean);
  if (!scopes.length || !scopes.every((s) => SCOPE_CATALOG.includes(s))) {
    nsJson(res, 400, { error: 'invalid_scope' });
    return;
  }
  const code = `ag_${hex(16)}`;
  world.appGrantCodes.set(code, { clientId: client.handle, shop: user.shop, username: user.username, scopes });
  redirect(res, `${client.redirectUri}?code=${code}`);
}

function accessToken(_req, res, { input }) {
  const client = world.appClients.get(input.client_id);
  const issued = world.appGrantCodes.get(input.code);
  if (!client || client.clientSecret !== input.client_secret || !issued || issued.clientId !== client.handle) {
    nsJson(res, 400, { error: 'invalid_grant' });
    return;
  }
  world.appGrantCodes.delete(input.code);
  const token = `nsoa_${hex(20)}`;
  world.appTokens.set(token, { clientId: client.handle, shop: issued.shop, scopes: issued.scopes });
  nsJson(res, 200, { access_token: token, scope: issued.scopes.join(',') });
}

// ---------------------------------------------------------------- wiring

const SHELL_EXCLUDED = ['/admin/api/', '/admin/assets/', '/admin/apps-cdn/', '/admin/auth/', '/admin/login', '/admin/oauth/'];

// Shell pages are served from the raw path, before the stage-dependent resolver,
// so SPA links carrying %2F never hit the strict resolver.
export function adminBeforeRoute(req, res, rawPath) {
  if (req.method !== 'GET') return false;
  if (rawPath === '/') {
    redirect(res, '/admin');
    return true;
  }
  const shell = rawPath === '/admin/oauth/consent'
    || (rawPath.startsWith('/admin') && !SHELL_EXCLUDED.some((prefix) => rawPath.startsWith(prefix)));
  if (!shell) return false;
  if (!cookieSession(req)) {
    redirect(res, '/admin/login');
    return true;
  }
  const csp = adminCsp();
  serveFile(res, 'northstar/admin.html', 'text/html', csp ? { 'Content-Security-Policy': csp } : {});
  return true;
}

export const adminRoutes = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ['GET /admin/login', (_req, res) => serveFile(res, 'northstar/login.html', 'text/html')],
  ['GET /admin/auth/callback', (_req, res) => serveFile(res, 'northstar/callback.html', 'text/html')],
  ['GET /admin/assets/admin.css', asset('saas.css', 'text/css')],
  ['GET /admin/assets/admin.js', asset('northstar/admin.js', 'text/javascript')],
  ['GET /admin/assets/admin-bundle.js', asset('northstar/admin-bundle.js', 'text/javascript')],
  ['GET /admin/assets/admin-bundle.js.map', asset('northstar/admin-bundle.js.map', 'application/json')],
  ['GET /admin/assets/login.js', asset('northstar/login.js', 'text/javascript')],
  ['GET /admin/assets/callback.js', asset('northstar/callback.js', 'text/javascript')],
  ['GET /admin/assets/legacy/bridge-relay.html', legacyRelay('northstar/legacy/bridge-relay.html', 'text/html')],
  ['GET /admin/assets/legacy/bridge-relay.js', legacyRelay('northstar/legacy/bridge-relay.js', 'text/javascript')],
  ['POST /admin/api/auth/login', nsApi(login, { auth: 'none', body: true })],
  ['POST /admin/api/auth/logout', nsApi(logout)],
  ['GET /admin/api/flags', nsApi(flags, { auth: 'none' })],
  ['GET /admin/api/session', nsApi(sessionInfo)],
  ['GET /admin/api/shop', nsApi(shop, { auth: 'staff' })],
  ['GET /admin/api/graphql', nsApi((req, res, { user, url }) => runGraphql(req, res, user, url.searchParams.get('query')))],
  ['POST /admin/api/graphql', nsApi((req, res, { user, input }) => runGraphql(req, res, user, input.query), { body: true })],
  ['GET /admin/api/orders', nsApi(orders)],
  ['GET /admin/api/2019-04/carrier_rates.js', nsApi(carrierRates, { auth: 'none' })],
  ['POST /admin/api/account/email', nsApi(changeEmail, { body: true })],
  ['POST /admin/api/auth/password_reset', nsApi(resetRequest, { auth: 'none', body: true })],
  ['POST /admin/api/auth/password_reset/confirm', nsApi(resetConfirm, { auth: 'none', body: true })],
  ['GET /admin/api/apps', nsApi(apps)],
  ['GET /admin/api/2019-04/apps/redirect', nsApi(appsRedirect, { auth: 'none' })],
  ['GET /admin/api/notifications', nsApi(notifications)],
  ['GET /admin/api/account/identities', nsApi(identities)],
  ['POST /admin/api/account/identities', nsApi(addIdentity, { body: true })],
  ['GET /admin/api/themes/current/assets', nsApi(themeAssets)],
  ['GET /admin/api/themes/preview', nsApi(getPreview)],
  ['PUT /admin/api/themes/preview', nsApi(putPreview, { body: true })],
  ['GET /admin/auth/partnerid/start', ssoStart],
  ['GET /admin/auth/partnerid/link', linkStart],
  ['GET /admin/auth/partnerid/link/callback', linkCallback],
  ['GET /admin/api/2019-04/logout', nsApi(legacyLogout, { auth: 'none' })],
  ['GET /admin/api/app_store/recommendations', bossOnly(nsApi(recommendations))],
  ['POST /admin/api/oauth/grants', bossOnly(nsApi(grant, { body: true }))],
  ['POST /admin/oauth/access_token', bossOnly(nsApi(accessToken, { auth: 'none', body: true, originCheck: false }))],
]);

const patterns = [
  ['GET', /^\/admin\/api\/2019-04\/session\.([a-z0-9]+)$/, nsApi(legacySession)],
  ['GET', /^\/admin\/api\/orders\/([^/]+)$/, nsApi(order)],
  ['GET', /^\/admin\/api\/orders\/([^/]+)\/timeline$/, nsApi(timeline)],
  ['GET', /^\/admin\/api\/2019-04\/orders\/([^/]+)\/packing_slip$/, nsApi(packingSlip)],
  ['GET', /^\/admin\/api\/apps\/([^/]+)\/launch$/, nsApi(launch, { auth: 'cookie' })],
  ['GET', /^\/admin\/api\/notifications\/([^/]+)$/, nsApi(notification)],
  ['POST', /^\/admin\/api\/notifications\/([^/]+)\/ack$/, nsApi(ackNotification, { body: true })],
  ['GET', /^\/admin\/api\/themes\/current\/assets\/([^/]+)$/, nsApi(themeAsset)],
  ['GET', /^\/admin\/api\/auth\/([^/]+)\/callback$/, nsApi(ssoCallback, { auth: 'none' })],
  ['PUT', /^\/admin\/api\/staff\/([^/]+)$/, nsApi(staffUpdate, { auth: 'staff', body: true })],
  ['GET', /^\/admin\/api\/partners\/apps\/([^/]+)$/, bossOnly(nsApi(getPartnerApp))],
  ['PUT', /^\/admin\/api\/partners\/apps\/([^/]+)$/, bossOnly(nsApi(putPartnerApp, { body: true }))],
  ['POST', /^\/admin\/api\/apps\/([^/]+)\/install$/, bossOnly(nsApi(installApp, { body: true }))],
  ['GET', /^\/admin\/api\/oauth\/clients\/([^/]+)$/, bossOnly(nsApi(oauthClient))],
  ['GET', /^\/admin\/apps-cdn\/([^/]+)\/index\.html$/, cdnApp],
];

export async function adminFallback(req, res, pathname) {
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
