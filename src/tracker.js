import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, page, asset, api } from './http.js';
import { LEVEL_GUIDES } from './guide.js';
import { GUIDE } from './northstar/guide.js';

// Practice progress survives restarts: it lives in a JSON file (bind-mounted
// to ./data in Docker), unlike the in-memory lab state.
const FILE = process.env.TRACKER_FILE ?? fileURLToPath(new URL('../data/progress.json', import.meta.url));
const STATUSES = ['todo', 'started', 'solved', 'reviewed'];
const DAY_MS = 24 * 60 * 60 * 1000;

let catalog = null;
let records = load();
let persisted = true;

// Built lazily: guide.js imports this module, so its exports are not ready at load time.
function items() {
  if (catalog) return catalog;
  const levels = Object.entries(LEVEL_GUIDES).map(([id, g]) => ({
    id,
    track: id.startsWith('hard') ? 'Hard track' : 'Core levels',
    title: g.title,
    href: id === 'cookies-defended' ? '/cookies/defended' : `/${id}`,
  }));
  const northstar = Object.entries(GUIDE).flatMap(([chain, g]) => g.stages.map((_, stage) => ({
    id: northstarItem(chain, stage),
    track: 'Northstar',
    title: chain === 'boss' ? 'Boss · Second-order consent bypass' : `${g.title.split(' — ')[0]} · S${stage}`,
    href: '/northstar',
  })));
  catalog = [...levels, ...northstar];
  return catalog;
}

export function northstarItem(focus, stage) {
  return `ns-${focus}-s${focus === 'boss' ? 0 : stage}`;
}

function load() {
  try {
    const data = JSON.parse(readFileSync(FILE, 'utf8'));
    return new Map(Object.entries(data.items ?? {}));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`tracker: could not read ${FILE}: ${error.message}`);
    return new Map();
  }
}

function save() {
  try {
    mkdirSync(dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify({ version: 1, items: Object.fromEntries(records) }, null, 2));
    renameSync(tmp, FILE);
    persisted = true;
  } catch (error) {
    persisted = false;
    console.error(`tracker: could not write ${FILE}: ${error.message}`);
  }
}

const EMPTY = Object.freeze({ status: 'todo', hintsUsed: 0, walkthrough: false, flag: null, solvedAt: null, sessions: Object.freeze([]) });

function record(id) {
  if (!records.has(id)) records.set(id, { ...EMPTY, sessions: [] });
  return records.get(id);
}

export function progressOf(id) {
  return records.get(id) ?? EMPTY;
}

function touch(r) {
  if (r.status === 'todo') r.status = 'started';
}

// Automated runs and browsers with tracking paused send `X-Practice-Tracker: off` so
// scripted solves never land in your log.
function skip(req) {
  return req.headers['x-practice-tracker'] === 'off';
}

export function trackHint(req, id, unlocked) {
  if (skip(req)) return;
  const r = record(id);
  r.hintsUsed = Math.max(r.hintsUsed, unlocked);
  touch(r);
  save();
}

export function trackWalkthrough(req, id) {
  if (skip(req)) return;
  const r = record(id);
  r.walkthrough = true;
  touch(r);
  save();
}

export function trackSolved(req, id, flag) {
  if (skip(req)) return;
  const r = record(id);
  if (r.status !== 'reviewed') r.status = 'solved';
  r.flag = flag ?? r.flag;
  r.solvedAt = r.solvedAt ?? Date.now();
  save();
}

function dayKey(at) {
  return new Date(at).toISOString().slice(0, 10);
}

function summary(list) {
  const tracks = {};
  for (const item of list) {
    const t = tracks[item.track] ??= { total: 0, solved: 0 };
    t.total += 1;
    if (item.status === 'solved' || item.status === 'reviewed') t.solved += 1;
  }
  const activeDays = new Set();
  const minutesByDay = new Map();
  let totalMinutes = 0;
  for (const item of list) {
    for (const s of item.sessions) {
      const key = dayKey(s.at);
      activeDays.add(key);
      minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + s.minutes);
      totalMinutes += s.minutes;
    }
    if (item.solvedAt) activeDays.add(dayKey(item.solvedAt));
  }
  const now = Date.now();
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const key = dayKey(now - (13 - i) * DAY_MS);
    return { day: key, minutes: minutesByDay.get(key) ?? 0, active: activeDays.has(key) };
  });
  // A streak survives a day that has not been practised yet.
  let streak = 0;
  for (let i = activeDays.has(dayKey(now)) ? 0 : 1; activeDays.has(dayKey(now - i * DAY_MS)); i += 1) streak += 1;
  return { tracks, totalMinutes, streak, last14 };
}

function state() {
  const list = items().map((item) => ({ ...item, ...(records.get(item.id) ?? EMPTY) }));
  return { persisted, file: FILE, statuses: STATUSES, summary: summary(list), items: list };
}

function known(id) {
  return typeof id === 'string' && items().some((item) => item.id === id);
}

function exportMarkdown() {
  const { summary: s, items: list } = state();
  const lines = [
    '# CSPT practice log',
    '',
    `Exported ${new Date().toISOString().slice(0, 10)} · ${s.totalMinutes} min logged · ${s.streak}-day streak`,
    '',
    ...Object.entries(s.tracks).map(([track, t]) => `- **${track}:** ${t.solved}/${t.total} solved`),
  ];
  for (const track of Object.keys(s.tracks)) {
    lines.push('', `## ${track}`, '', '| Item | Status | Hints | Walkthrough | Time | Flag |', '|---|---|---|---|---|---|');
    for (const item of list.filter((i) => i.track === track)) {
      const minutes = item.sessions.reduce((sum, x) => sum + x.minutes, 0);
      lines.push(`| ${item.title} | ${item.status} | ${item.hintsUsed}/3 | ${item.walkthrough ? 'yes' : 'no'} | ${minutes} min | ${item.flag ? `\`${item.flag}\`` : ''} |`);
    }
  }
  const notes = list.flatMap((item) => item.sessions.filter((x) => x.note).map((x) => ({ ...x, title: item.title })))
    .sort((a, b) => a.at - b.at);
  if (notes.length) {
    lines.push('', '## Session notes', '');
    for (const n of notes) lines.push(`- **${dayKey(n.at)} · ${n.title}** (${n.minutes} min): ${n.note.replace(/\s+/g, ' ')}`);
  }
  return `${lines.join('\n')}\n`;
}

export const trackerRoutes = [
  ['GET /tracker', page('tracker.html')],
  ['GET /assets/tracker.js', asset('tracker.js', 'text/javascript')],
  ['GET /api/tracker', (_req, res) => json(res, 200, state())],
  ['GET /api/tracker/export.md', (_req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="PROGRESS.md"',
      'Cache-Control': 'no-store',
    });
    res.end(exportMarkdown());
  }],
  ['POST /api/tracker/log', api((_req, res, _session, input) => {
    const minutes = Number(input.minutes);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (!known(input.id) || !Number.isInteger(minutes) || minutes < 0 || minutes > 600 || note.length > 2000
      || (input.status !== undefined && !STATUSES.includes(input.status)) || (minutes === 0 && !note)) {
      json(res, 400, { error: 'invalid_log' });
      return;
    }
    const r = record(input.id);
    r.sessions.push({ at: Date.now(), minutes, note });
    if (input.status) r.status = input.status;
    else touch(r);
    if ((r.status === 'solved' || r.status === 'reviewed') && !r.solvedAt) r.solvedAt = Date.now();
    save();
    json(res, 200, state());
  }, { body: true })],
  ['POST /api/tracker/status', api((_req, res, _session, input) => {
    if (!known(input.id) || !STATUSES.includes(input.status)) {
      json(res, 400, { error: 'invalid_status' });
      return;
    }
    const r = record(input.id);
    r.status = input.status;
    if ((r.status === 'solved' || r.status === 'reviewed') && !r.solvedAt) r.solvedAt = Date.now();
    save();
    json(res, 200, state());
  }, { body: true })],
];
