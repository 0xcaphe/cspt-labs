import { json, send, readCookie, page, asset, api } from '../http.js';
import { world, stageOf, hex, pkceChallenge, IDP_ACCOUNTS } from './state.js';

const CLIENT_ID = 'northstar-admin';
const ADMIN_ORIGINS = ['http://localhost:57468', 'http://proxy:57468', 'http://admin.northstar.localhost:57468'];
// Sign-in callback and the Partner ID linking callback. Before C5's fix the IdP
// prefix-matches the path (`prefix`); after it, only the exact URI is accepted.
const REGISTERED_REDIRECTS = ADMIN_ORIGINS.flatMap((origin) => [
  { uri: `${origin}/admin/auth/callback?provider=partnerid`, prefix: `${origin}/admin/auth/callback` },
  { uri: `${origin}/admin/auth/partnerid/link/callback`, prefix: `${origin}/admin/auth/partnerid/link/callback` },
]);

function redirect(res, location, headers = {}) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...headers }).end();
}

function idpSession(req) {
  const session = world.idpSessions.get(readCookie(req, 'pid_session'));
  return session ?? null;
}

function login(_req, res, _session, input) {
  const { username, password } = input;
  if (typeof username !== 'string' || IDP_ACCOUNTS.get(username) !== password) {
    json(res, 401, { error: 'invalid_credentials' });
    return;
  }
  const id = hex(16);
  world.idpSessions.set(id, { subject: username });
  res.writeHead(204, { 'Set-Cookie': `pid_session=${id}; HttpOnly; SameSite=Lax; Path=/`, 'Cache-Control': 'no-store' }).end();
}

function me(req, res) {
  const session = idpSession(req);
  if (!session) {
    json(res, 401, { error: 'sign_in_required' });
    return;
  }
  json(res, 200, { subject: session.subject });
}

function redirectAllowed(redirectUri) {
  if (typeof redirectUri !== 'string') return false;
  if (stageOf('c5') === 3) return REGISTERED_REDIRECTS.some(({ uri }) => redirectUri === uri);
  return REGISTERED_REDIRECTS.some(({ prefix }) => redirectUri.startsWith(prefix));
}

function authorize(req, res) {
  const params = new URL(req.url, 'http://idp.local').searchParams;
  if (params.get('client_id') !== CLIENT_ID) {
    send(res, 400, 'invalid_client');
    return;
  }
  const redirectUri = params.get('redirect_uri');
  if (!redirectAllowed(redirectUri)) {
    send(res, 400, 'invalid_redirect_uri');
    return;
  }
  const session = idpSession(req);
  if (!session) {
    redirect(res, `/?continue=${encodeURIComponent(req.url)}`);
    return;
  }
  const code = `pc_${hex(16)}`;
  const state = params.get('state');
  world.idpCodes.set(code, {
    subject: session.subject,
    redirectUri,
    state,
    codeChallenge: params.get('code_challenge_method') === 'S256' ? params.get('code_challenge') : null,
    expires: Date.now() + 120000,
    used: false,
  });
  redirect(res, `${redirectUri}${redirectUri.includes('?') ? '&' : '?'}code=${code}&state=${encodeURIComponent(state ?? '')}`);
}

// Front-channel logout: relying parties call it with fetch, so it is CORS-open.
function logout(req, res) {
  world.idpSessions.delete(readCookie(req, 'pid_session'));
  const next = new URL(req.url, 'http://idp.local').searchParams.get('next') ?? '';
  let location = next || '/';
  if (stageOf('c5') === 3 && !(next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\'))) location = '/';
  redirect(res, location, {
    'Set-Cookie': 'pid_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
    'Access-Control-Allow-Origin': '*',
  });
}

export function redeemIdpCode(code, { redirectUri, codeVerifier }) {
  const issued = world.idpCodes.get(code);
  if (!issued || issued.used || issued.expires < Date.now()) return null;
  if (stageOf('c5') === 3) {
    if (issued.redirectUri !== redirectUri) return null;
    if (!issued.codeChallenge || typeof codeVerifier !== 'string' || pkceChallenge(codeVerifier) !== issued.codeChallenge) return null;
  }
  issued.used = true;
  return { subject: issued.subject, state: issued.state };
}

export const idpRoutes = new Map([
  ['GET /health', (_req, res) => send(res, 200, 'ok')],
  ['GET /', page('northstar/idp.html')],
  ['GET /assets/idp.js', asset('northstar/idp.js', 'text/javascript')],
  ['GET /assets/idp.css', asset('saas.css', 'text/css')],
  ['POST /api/login', api(login, { body: true })],
  ['GET /api/me', me],
  ['GET /authorize', authorize],
  ['GET /logout', logout],
]);
