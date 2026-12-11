// Chain inspector: records every request Ledger (or an injected script) makes and
// shows each hop of the chain. Level 1–4: full, 5–7: requests only, 8–10: off.
(() => {
  'use strict';

  const LEVEL = Number(document.body.dataset.level);
  const MODE = LEVEL <= 4 ? 'full' : LEVEL <= 7 ? 'requests' : 'off';
  const nativeFetch = window.fetch.bind(window);
  const hops = [];
  const hopOf = new WeakMap();
  let csrf = null;

  const $ = (selector) => document.querySelector(selector);

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function showFlag(flag) {
    const banner = $('#ledger-flag');
    banner.textContent = `Chain complete — ${flag}`;
    banner.hidden = false;
  }

  const COLUMNS = {
    full: [
      ['#', (h) => String(h.n)],
      ['Source → value', (h) => (h.value === undefined ? h.source : `${h.source} → ${h.value}`)],
      ['Client built', (h) => h.built],
      ['Browser resolved', (h) => h.resolved],
      ['Server route', (h) => h.route ?? (h.crossOrigin ? '(other origin)' : '—')],
      ['Response', (h) => `${h.status} ${h.type}${h.redirected ? ` · redirected to ${h.redirected}` : ''}`],
      ['Sink', (h) => h.sink ?? '—'],
      ['Effect', (h) => h.effect ?? '—'],
    ],
    requests: [
      ['#', (h) => String(h.n)],
      ['Client built', (h) => h.built],
      ['Browser resolved', (h) => h.resolved],
      ['Status', (h) => String(h.status)],
      ['Redirected to', (h) => h.redirected ?? '—'],
    ],
  };

  function render() {
    const panel = $('#inspector');
    if (!panel) return;
    if (MODE === 'off') return;
    const table = $('#inspector-rows');
    const head = el('tr');
    for (const [label] of COLUMNS[MODE]) head.append(el('th', label));
    table.replaceChildren(head, ...hops.slice().reverse().map((h) => {
      const row = el('tr');
      for (const [, value] of COLUMNS[MODE]) {
        const cell = el('td');
        cell.append(el('code', value(h)));
        row.append(cell);
      }
      if (h.flag) row.className = 'hop-flag';
      else if (h.effect) row.className = 'hop-effect';
      return row;
    }));
  }

  function setupPanel() {
    const note = $('#inspector-mode');
    if (MODE === 'full') note.textContent = 'Full view: every hop from your input to the effect.';
    if (MODE === 'requests') note.textContent = 'Requests only: you see what was built and what the browser sent. Work out routes, sinks and effects yourself.';
    if (MODE === 'off') {
      note.textContent = 'Inspector off for this level. Use DevTools (Network, Sources, Application) the way you would on a real target.';
      $('#inspector-rows').hidden = true;
    }
  }

  // Record a request. `meta.source`/`meta.value` describe where the input came from.
  async function ledgerFetch(path, { method = 'GET', body, source = 'app', value, component } = {}) {
    const resolvedUrl = new URL(path, location.origin);
    const sameOrigin = resolvedUrl.origin === location.origin;
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && csrf && sameOrigin) headers['X-CSRF-Token'] = csrf;
    if (component === 'invoice-viewer') headers['X-Ledger-Component'] = component;
    const response = await nativeFetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return record(response, { path, resolvedUrl, source, value });
  }

  function record(response, { path, resolvedUrl, source, value }) {
    const hop = {
      n: hops.length + 1,
      source,
      value,
      built: String(path),
      resolved: resolvedUrl.origin === location.origin ? resolvedUrl.pathname + resolvedUrl.search : resolvedUrl.href,
      status: response.status,
      type: (response.headers.get('Content-Type') ?? '').split(';')[0] || '—',
      route: response.headers.get('X-Ledger-Route'),
      redirected: response.redirected ? response.url : null,
      crossOrigin: new URL(response.url || resolvedUrl.href).origin !== location.origin,
      effect: response.headers.has('X-Ledger-Effect') ? decodeURIComponent(response.headers.get('X-Ledger-Effect')) : null,
      flag: response.headers.get('X-Ledger-Flag'),
    };
    hops.push(hop);
    hopOf.set(response, hop);
    if (hop.flag) showFlag(hop.flag);
    render();
    return response;
  }

  // Scripts injected by a chain call fetch() directly; record those too. The lab's own
  // panels (guide, tracker) also use fetch, so only Ledger and cross-origin calls count.
  window.fetch = async (input, init = {}) => {
    const path = typeof input === 'string' ? input : input.url;
    const resolvedUrl = new URL(path, location.origin);
    const response = await nativeFetch(input, init);
    if (resolvedUrl.origin === location.origin && !resolvedUrl.pathname.startsWith('/ledger/')) return response;
    return record(response, { path, resolvedUrl, source: 'injected script' });
  };

  window.LedgerLab = {
    LEVEL,
    MODE,
    fetch: ledgerFetch,
    setCsrf: (token) => { csrf = token; },
    sink(response, description) {
      const hop = hopOf.get(response);
      if (hop) hop.sink = description;
      render();
    },
  };

  setupPanel();
  render();
})();
