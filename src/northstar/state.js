import { randomBytes, createHash } from 'node:crypto';
import { GUIDE } from './guide.js';

export const NS_ADMIN_PORT = Number(process.env.NS_ADMIN_PORT) || 57467;
export const NS_STORE_PORT = Number(process.env.NS_STORE_PORT) || 57472;
export const NS_EXPLOIT_PORT = Number(process.env.NS_EXPLOIT_PORT) || 57470;
export const NS_IDP_PORT = Number(process.env.NS_IDP_PORT) || 57471;
export const NS_PREVIEW_PORT = Number(process.env.NS_PREVIEW_PORT) || 57473;
export const NS_EXPLOIT_ORIGIN = process.env.NS_EXPLOIT_ORIGIN || 'http://localhost:57470';
export const NS_IDP_ORIGIN = process.env.NS_IDP_ORIGIN || 'http://localhost:57471';
export const PUBLIC_PORTS = { admin: 57468, store: 57469, exploit: 57470, idp: 57471, preview: 57473 };

// Cookie chains (C7–C10) run on sibling hosts under one registrable domain:
// admin.<parent>, acme.<parent> (storefront) and preview.<parent> (theme previews).
export const NS_PARENT = 'northstar.localhost';
export const PREVIEW_ORIGIN = `http://preview.${NS_PARENT}:${PUBLIC_PORTS.preview}`;

export const CHAINS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10'];
export const COOKIE_CHAINS = ['c7', 'c8', 'c9', 'c10'];
export const FOCUSES = [...CHAINS, 'boss'];
export const VICTIMS = ['alice', 'carol'];

// Owner of each Partner ID subject at seed time. Logging in through a subject
// that now maps to a different user is an identity-link takeover.
export const SEED_OWNERS = { 'alice@partnerid': 'alice', 'mallory@partnerid': null };
export const IDP_ACCOUNTS = new Map([
  ['alice@partnerid', 'alice'],
  ['mallory@partnerid', 'mallory'],
]);

export const lab = { focus: 'c1', stage: 0, stageSetAt: Date.now(), hints: new Map(), walkthroughs: new Set(), solved: new Map() };

export function stageOf(chain) {
  if (lab.focus === 'boss') return 3;
  return lab.focus === chain ? lab.stage : 3;
}

export function bossOn() {
  return lab.focus === 'boss';
}

export function labKey() {
  return `${lab.focus}:${lab.stage}`;
}

export function hex(bytes) {
  return randomBytes(bytes).toString('hex');
}

export function pkceChallenge(verifier) {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function setStage(focus, stage) {
  if (!FOCUSES.includes(focus) || !Number.isInteger(stage) || stage < 0 || stage > 3) return false;
  lab.focus = focus;
  lab.stage = focus === 'boss' ? 0 : stage;
  lab.stageSetAt = Date.now();
  resetWorld();
  return true;
}

export const world = {};

export function resetWorld() {
  world.users = new Map([
    ['alice', { username: 'alice', password: 'alice', email: 'alice@acme.test', seedEmail: 'alice@acme.test', shop: 'acme', role: 'owner' }],
    ['mallory', { username: 'mallory', password: 'mallory', email: 'mallory@mallory-goods.test', seedEmail: 'mallory@mallory-goods.test', shop: 'mallory-goods', role: 'owner' }],
  ]);
  world.identities = new Map([['alice@partnerid', 'alice']]);
  world.customers = new Map([['carol@shopper.test', { username: 'carol', email: 'carol@shopper.test', seedEmail: 'carol@shopper.test', password: 'carol', shop: 'acme' }]]);
  world.previewThemes = new Map([
    ['acme', '<!doctype html><title>Acme preview</title><h1>Acme Outfitters — draft theme</h1>'],
    ['mallory-goods', '<!doctype html><title>Mallory Goods preview</title><h1>Mallory Goods — new theme</h1><p>Edit this preview from Themes in your admin.</p>'],
  ]);
  world.orders = new Map([
    [1001, { number: 1001, shop: 'acme', email: 'dana@shopper.test', total: '$84.00', note: 'Leave at reception.' }],
    [1002, { number: 1002, shop: 'acme', email: 'eli@shopper.test', total: '$32.50', note: 'Gift wrap please.' }],
  ]);
  world.nextOrder = 1042;
  world.notifications = new Map([
    ['3001', { id: '3001', username: 'alice', text: 'Order #1001 was paid', seen: false }],
    ['3002', { id: '3002', username: 'alice', text: 'Payout of $1,240.00 scheduled', seen: false }],
  ]);
  world.installedApps = new Map([['acme', [
    { handle: 'shipping-rates', name: 'Shipping Rates' },
    { handle: 'reviews-plus', name: 'Reviews Plus' },
  ]]]);
  world.appClients = new Map([
    ['growth-pixel', {
      handle: 'growth-pixel', developer: 'mallory', name: 'Growth Pixel', tagline: 'Conversion pixel for every storefront',
      clientSecret: `gp_${hex(12)}`, redirectUri: `${NS_EXPLOIT_ORIGIN}/collect/growth-pixel`, installPath: 'growth-pixel', scope: 'read_products',
    }],
    ['shipping-rates', { handle: 'shipping-rates', developer: null, name: 'Shipping Rates', redirectUri: '/admin/apps-cdn/shipping-rates/index.html', installPath: 'shipping-rates', scope: 'read_products' }],
    ['reviews-plus', { handle: 'reviews-plus', developer: null, name: 'Reviews Plus', redirectUri: '/admin/apps-cdn/reviews-plus/index.html', installPath: 'reviews-plus', scope: 'read_products' }],
  ]);
  world.themeAssets = new Map([
    ['layout.css', 'body{font-family:system-ui}'],
    ['product.css', '.price{font-weight:600}'],
    ['theme.js', "console.log('theme')"],
  ]);
  world.reviews = new Map([['1', { id: '1', product: 'wool-beanie', body: 'Warm and soft.' }]]);
  world.nextReview = 7;
  world.uploads = new Map();
  world.nextUpload = 1;
  world.announcements = new Map([
    ['holiday', '<p>Free shipping over $50 this week.</p>'],
    ['winter', '<p>Winter collection is live.</p>'],
  ]);
  world.adminSessions = new Map();
  world.sessionsByToken = new Map();
  world.customerSessions = new Map();
  world.customerTokens = new Map();
  world.idpSessions = new Map();
  world.idpCodes = new Map();
  world.appGrantCodes = new Map();
  world.appTokens = new Map();
  world.resetTokens = new Map();
  world.events = [];
  world.exploitLog = [];
  world.mailbox = [];
}

export function recordAto(via, username) {
  world.events.push({ at: Date.now(), via, username, focus: lab.focus, stage: lab.stage });
}

export function verify() {
  const event = world.events.find((e) => e.at >= lab.stageSetAt && e.focus === lab.focus && e.stage === lab.stage && VICTIMS.includes(e.username));
  if (!event) return { solved: false, reason: 'no_takeover_observed' };
  const intended = lab.focus !== 'boss' && lab.stage === 3
    ? null
    : GUIDE[lab.focus].stages[lab.focus === 'boss' ? 0 : lab.stage].flag;
  const flag = intended ?? `NS{unintended-${lab.focus}-s3}`;
  lab.solved.set(labKey(), flag);
  return { solved: true, flag, via: event.via, username: event.username };
}

export function adminResolverFlags() {
  const c1 = stageOf('c1');
  const c3 = stageOf('c3');
  const c4 = stageOf('c4');
  const c5 = stageOf('c5');
  const decode = c1 === 1 || c1 === 2 || c3 === 0 || c5 === 1 || c5 === 2;
  const matrix = c3 <= 1 || c4 <= 1;
  return { decode, matrix, strict: !decode && !matrix };
}

export function storeResolverFlags() {
  const decode = stageOf('c6') === 2;
  return { decode, matrix: false, strict: !decode };
}

// Per-request path resolver. `getFlags` is evaluated on every request so stage
// changes apply immediately.
export function makeResolver(getFlags) {
  return (_req, rawPath) => {
    const { decode, matrix, strict } = getFlags();
    if (strict && /;|%2e|%2f|%5c|%25/i.test(rawPath)) return null;
    let p = rawPath;
    if (decode) {
      try {
        p = decodeURIComponent(p);
      } catch {
        p = rawPath;
      }
    }
    if (matrix) p = p.split('/').map((s) => s.split(';')[0]).join('/');
    try {
      return new URL(p, 'http://ns.local').pathname;
    } catch {
      return rawPath;
    }
  };
}

export function adminCsp() {
  const parts = [];
  if (stageOf('c2') >= 2) parts.push("frame-src 'self'");
  if (stageOf('c1') >= 2 && stageOf('c2') >= 3) parts.push("script-src 'self'", "object-src 'none'", "base-uri 'none'");
  return parts.length ? parts.join('; ') : null;
}

resetWorld();
