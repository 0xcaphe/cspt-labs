// Ledger: team invoicing. Each level enables the feature its chain runs through;
// Level 10 is the patched release with every fix.
(() => {
  'use strict';

  const API = window.LedgerAPI;
  const Lab = window.LedgerLab;
  const LEVEL = Lab.LEVEL;
  const $ = (selector) => document.querySelector(selector);
  const view = $('#ledger-view');
  const params = new URLSearchParams(location.search);

  const LEVELS = {
    1: ['Level 1 · Read CSPT → payment fraud', 'Invoice viewer', 'Invoice emails link to /level1?invoice=<id>. The viewer fetches the invoice and shows who to pay.'],
    2: ['Level 2 · CSPT → planted HTML → XSS', 'Invoice notes', 'The viewer now also loads each invoice\'s notes, which vendors write in HTML.'],
    3: ['Level 3 · CSPT → XSS → account takeover', 'Invoice pages', 'Invoices moved to real routes: /level3/invoices/<id>. Payout settings live under your account.'],
    4: ['Level 4 · CSPT2CSRF', 'One-click approvals', 'Approval emails link to /level4?approve=<id>, which approves the invoice as soon as the page opens.'],
    5: ['Level 5 · CSPT → open redirect → XSS', 'Notes, hardened', 'Release notes: vendor bios are sanitized, and the notes loader only fetches from /ledger/api/.'],
    6: ['Level 6 · Encoding mismatch → XSS', 'Notes, filtered', 'Release notes: the notes loader rejects "..", and the resolved path must stay under /ledger/api/invoices/.'],
    7: ['Level 7 · Edge block → double decoding → CSPT2CSRF', 'Notifications', 'Notification emails link to /level7?ack=<id>. Production traffic goes through the edge at http://localhost:57465.'],
    8: ['Level 8 · Cookie tossing → cookie-sourced CSPT → ATO', 'Dashboard widgets', 'The dashboard remembers your widget in the ledger_widget cookie.'],
    9: ['Level 9 · Second-order CSPT → CSPT2CSRF', 'Vendor tracking', 'Opening an invoice marks its vendor as seen, using the vendor\'s storefront slug.'],
    10: ['Level 10 · Patched release', 'Every fix shipped', 'Replay the chains from Levels 1–9. Each one should now stop. Find the hop that breaks and the fix that breaks it.'],
  };

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function section(title) {
    const box = el('section', undefined, 'ledger-section');
    box.append(el('h3', title));
    view.append(box);
    return box;
  }

  function link(href, text) {
    const a = el('a', text);
    a.href = href;
    return a;
  }

  function readCookie(name) {
    for (const part of document.cookie.split('; ')) {
      const eq = part.indexOf('=');
      if (eq > 0 && part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
    }
    return null;
  }

  // The lab records alert() as proof that script ran in Ledger's origin.
  const nativeAlert = window.alert.bind(window);
  window.alert = (message) => {
    void Lab.fetch('/ledger/api/lab/proof', { method: 'POST', body: { message: String(message) }, source: 'alert() hook (lab)' });
    nativeAlert(message);
  };

  const invoiceHref = (id) => (LEVEL === 3 ? `/level3/invoices/${id}` : `/level${LEVEL}?invoice=${id}`);

  async function invoiceList() {
    const box = section('Invoices');
    const response = await Lab.fetch(API.invoices, { source: 'invoice list' });
    const { invoices } = await response.json();
    const list = el('ul', undefined, 'ledger-list');
    for (const invoice of invoices) {
      const item = el('li');
      item.append(link(invoiceHref(invoice.id), `#${invoice.id} · ${invoice.vendorName} · ${invoice.amount} · ${invoice.status}`));
      if (LEVEL === 4 || LEVEL === 10) item.append(document.createTextNode(' · '), link(`/level${LEVEL}?approve=${invoice.id}`, 'approve link'));
      list.append(item);
    }
    box.append(list);
  }

  async function loadNotes(id, source, target) {
    const built = API.notes(LEVEL === 10 ? encodeURIComponent(id) : id);
    if (LEVEL === 5 || LEVEL === 6) {
      if (LEVEL === 6 && id.includes('..')) {
        target.textContent = 'Rejected: ".." is not allowed in an invoice ID.';
        return;
      }
      const prefix = LEVEL === 5 ? '/ledger/api/' : '/ledger/api/invoices/';
      if (!new URL(built, location.origin).pathname.startsWith(prefix)) {
        target.textContent = `Rejected: notes must load from ${prefix}`;
        return;
      }
    }
    const response = await Lab.fetch(built, { source, value: id });
    if (LEVEL === 10) {
      const data = response.ok ? await response.json() : { text: 'No notes.' };
      target.textContent = data.text;
      Lab.sink(response, 'textContent of the notes panel');
      return;
    }
    target.innerHTML = await response.text();
    Lab.sink(response, 'innerHTML of the notes panel');
  }

  async function markSeen(slug) {
    const response = await Lab.fetch(API.vendorSeen(LEVEL === 10 ? encodeURIComponent(slug) : slug), {
      method: 'POST', body: {}, source: 'invoice.vendorSlug (from the API)', value: slug,
    });
    Lab.sink(response, 'POST request (state change)');
  }

  async function invoiceDetail(id, source) {
    const box = section(`Invoice ${id}`);
    if (LEVEL === 10 && !/^\d+$/.test(id)) {
      box.append(el('p', 'Unknown invoice', 'status'));
      return;
    }
    const response = await Lab.fetch(API.invoice(LEVEL === 10 ? encodeURIComponent(id) : id), {
      source, value: id, component: LEVEL === 1 ? 'invoice-viewer' : undefined,
    });
    let data = null;
    try {
      data = response.ok ? await response.json() : null;
    } catch {
      data = null;
    }
    const fields = el('dl', undefined, 'ledger-fields');
    if (data) {
      for (const [label, key] of [['Vendor', 'vendorName'], ['Amount', 'amount'], ['Pay to', 'payTo'], ['Reference', 'reference'], ['Status', 'status']]) {
        fields.append(el('dt', label), el('dd', data[key] ?? '—'));
      }
      Lab.sink(response, 'textContent of the invoice fields');
    } else {
      fields.append(el('dt', 'Invoice'), el('dd', 'not found'));
    }
    box.append(fields);
    if ([2, 3, 5, 6, 10].includes(LEVEL)) {
      const notes = el('div', undefined, 'ledger-notes');
      notes.id = 'ledger-notes';
      box.append(el('h4', 'Notes from the vendor'), notes);
      await loadNotes(id, source, notes);
    }
    if ((LEVEL === 9 || LEVEL === 10) && data?.vendorSlug) await markSeen(data.vendorSlug);
  }

  async function approveFromLink(id) {
    const box = section('Approve invoice');
    if (LEVEL === 10 && !/^\d+$/.test(id)) {
      box.append(el('p', 'Unknown invoice', 'status'));
      return;
    }
    const response = await Lab.fetch(API.approve(LEVEL === 10 ? encodeURIComponent(id) : id), {
      method: 'POST', body: { note: 'approved from email link' }, source: '?approve=', value: id,
    });
    Lab.sink(response, 'POST request (state change)');
    box.append(el('p', response.ok ? `Approved (HTTP ${response.status}).` : `Approval failed (HTTP ${response.status}).`, 'status'));
  }

  async function notifications() {
    const box = section('Notifications');
    if (location.port !== '57465') {
      box.append(el('p', 'Production traffic goes through the edge: open this level at http://localhost:57465/level7.', 'muted'));
    }
    const response = await Lab.fetch(API.notifications, { source: 'notification list' });
    const { notifications: items } = await response.json();
    const list = el('ul', undefined, 'ledger-list');
    for (const n of items) {
      const item = el('li');
      item.append(link(`/level${LEVEL}?ack=${n.id}`, `${n.text}${n.seen ? ' · read' : ''}`));
      list.append(item);
    }
    box.append(list);
    const ack = params.get('ack');
    if (!ack) return;
    if (LEVEL === 10 && !/^\d+$/.test(ack)) {
      box.append(el('p', 'Unknown notification', 'status'));
      return;
    }
    const result = await Lab.fetch(API.ack(LEVEL === 10 ? encodeURIComponent(ack) : ack), {
      method: 'POST', body: {}, source: '?ack=', value: ack,
    });
    Lab.sink(result, 'POST request (state change)');
    box.append(el('p', result.ok ? 'Marked as read.' : `Could not mark as read (HTTP ${result.status}).`, 'status'));
  }

  async function widget() {
    const box = section('Dashboard');
    const select = el('select');
    select.id = 'ledger-widget-select';
    for (const name of ['activity', 'payouts']) select.append(new Option(name, name));
    let current = readCookie('ledger_widget');
    if (!current) {
      current = 'activity';
      document.cookie = 'ledger_widget=activity; Path=/; SameSite=Lax';
    }
    select.value = ['activity', 'payouts'].includes(current) ? current : 'activity';
    select.addEventListener('change', () => {
      document.cookie = `ledger_widget=${select.value}; Path=/; SameSite=Lax`;
      location.reload();
    });
    const target = el('div', undefined, 'ledger-notes');
    target.id = 'ledger-widget';
    const label = el('label', 'Widget ');
    label.append(select);
    box.append(label, target);
    const name = LEVEL === 10 ? (['activity', 'payouts'].includes(current) ? current : 'activity') : current;
    const response = await Lab.fetch(API.widget(LEVEL === 10 ? encodeURIComponent(name) : name), { source: 'ledger_widget cookie', value: current });
    target.innerHTML = await response.text();
    Lab.sink(response, 'innerHTML of the dashboard widget');
  }

  async function renderApp() {
    view.replaceChildren();
    if (LEVEL === 8 || LEVEL === 10) await widget();
    if (LEVEL === 7 || LEVEL === 10) await notifications();
    const approve = params.get('approve');
    if ((LEVEL === 4 || LEVEL === 10) && approve) await approveFromLink(approve);
    const pathId = /^\/level3\/invoices\/(.+)$/.exec(location.pathname)?.[1];
    if (LEVEL === 3 && pathId) {
      let id;
      try {
        id = decodeURIComponent(pathId);
      } catch {
        id = pathId;
      }
      await invoiceDetail(id, 'path /level3/invoices/<id>');
    } else if (params.get('invoice')) {
      await invoiceDetail(params.get('invoice'), '?invoice=');
    }
    await invoiceList();
  }

  async function boot() {
    const response = await Lab.fetch(API.account, { source: 'app start' });
    if (response.status === 401) {
      $('#ledger-login').hidden = false;
      $('#ledger-signout').hidden = true;
      $('#ledger-user').textContent = 'Not signed in';
      view.replaceChildren();
      return;
    }
    const account = await response.json();
    Lab.setCsrf(account.csrf);
    $('#ledger-login').hidden = true;
    $('#ledger-signout').hidden = false;
    $('#ledger-user').textContent = `${account.name} · payout ${account.payout} · recovery ${account.recovery}`;
    await renderApp();
  }

  const [kicker, title, brief] = LEVELS[LEVEL];
  $('#ledger-kicker').textContent = kicker;
  $('#ledger-title').textContent = title;
  $('#ledger-brief').textContent = brief;

  $('#ledger-login').addEventListener('submit', async (event) => {
    event.preventDefault();
    const response = await Lab.fetch(API.login, {
      method: 'POST', body: { username: $('#ledger-username').value, password: $('#ledger-password').value }, source: 'sign-in form',
    });
    $('#ledger-login-status').textContent = response.ok ? '' : 'Sign-in failed.';
    if (response.ok) await boot();
  });
  $('#ledger-signout').addEventListener('click', async () => {
    await Lab.fetch(API.logout, { method: 'POST', source: 'sign out' });
    await boot();
  });
  $('#ledger-reset').addEventListener('click', async () => {
    await Lab.fetch('/ledger/api/reset', { method: 'POST', source: 'lab reset' });
    $('#ledger-flag').hidden = true;
    await boot();
  });

  void boot();
})();
