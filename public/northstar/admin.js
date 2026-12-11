(() => {
  'use strict';

  const API = window.NorthstarAPI.API;
  const $ = (selector) => document.querySelector(selector);
  const view = $('#view');
  const toast = $('#ns-toast');
  let flags = null;
  let me = null;

  const token = () => localStorage['ns.sessionToken'];

  // Every admin API call carries the session token. Redirects are followed.
  function api(path, opts = {}) {
    const headers = { Authorization: `Bearer ${token()}`, ...(opts.headers ?? {}) };
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch(path, { ...opts, headers });
  }

  async function getJson(path) {
    const response = await api(path);
    if (response.status === 401) {
      location.href = '/admin/login';
      return null;
    }
    if (!response.ok) return null;
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function navLink(href, text) {
    const a = el('a', 'btn-link', text);
    a.href = href;
    a.dataset.nav = '';
    return a;
  }

  function pageHead(title, subtitle) {
    const head = el('div', 'page-head');
    head.append(el('h1', '', title));
    if (subtitle) head.append(el('p', 'muted', subtitle));
    return head;
  }

  function card(title) {
    const section = el('section', 'card');
    if (title) section.append(el('h2', '', title));
    return section;
  }

  function param(pathname, prefix) {
    try {
      return decodeURIComponent(pathname.slice(prefix.length));
    } catch {
      return null;
    }
  }

  function notFound() {
    view.replaceChildren(pageHead('Not found', 'This page does not exist.'));
  }

  // ------------------------------------------------------------ views

  async function homeView() {
    const response = await api(API.graphql, { method: 'POST', body: JSON.stringify({ query: '{ shop { name plan } }' }) });
    const data = response.ok ? await response.json() : null;
    const orders = await getJson(API.orders);
    const stats = el('div', 'stats');
    for (const [label, value] of [
      ['Store', data?.data?.shop?.name ?? '—'],
      ['Plan', data?.data?.shop?.plan ?? '—'],
      ['Orders', orders ? String(orders.orders.length) : '—'],
    ]) {
      const stat = el('div', 'card stat');
      stat.append(el('span', 'muted', label), el('strong', '', value));
      stats.append(stat);
    }
    const tasks = card('Today');
    const list = el('ul', 'activity');
    const ordersItem = el('li');
    ordersItem.append(navLink('/admin/orders', 'Review unfulfilled orders'));
    const appsItem = el('li');
    appsItem.append(navLink('/admin/apps', 'Check embedded apps'));
    list.append(ordersItem, appsItem);
    tasks.append(list);
    view.replaceChildren(pageHead('Home', `Welcome back, ${me.username}.`), stats, tasks);
  }

  async function ordersView() {
    const data = await getJson(API.orders);
    const table = el('table');
    const head = el('tr');
    head.append(el('th', '', 'Order'), el('th', '', 'Total'), el('th', '', 'Note'));
    table.append(head);
    for (const order of data?.orders ?? []) {
      const row = el('tr');
      const cell = el('td');
      cell.append(navLink(`/admin/orders/${order.number}`, `#${order.number}`));
      row.append(cell, el('td', '', order.total), el('td', 'muted', order.note));
      table.append(row);
    }
    const section = card();
    section.append(table);
    view.replaceChildren(pageHead('Orders', 'Orders from your online store.'), section);
  }

  async function orderView(id) {
    if (id === null) return notFound();
    const c1 = flags.stages.c1;
    if (c1 === 3 && !/^\d+$/.test(id)) {
      view.replaceChildren(pageHead('Order not found', 'Check the order number and try again.'));
      return;
    }

    let title = 'Order not found';
    const details = card('Details');
    const response = await api(API.order(id));
    try {
      const order = await response.json();
      if (response.ok) {
        title = `Order #${order.number}`;
        details.append(el('p', '', `Customer: ${order.email}`), el('p', '', `Total: ${order.total}`), el('p', 'muted', `Note: ${order.note}`));
      }
    } catch {
      // Header is best-effort; the timeline still renders.
    }

    const timelineCard = card('Timeline');
    const timeline = el('div', 'doc-body');
    timeline.id = 'timeline';
    timelineCard.append(timeline);
    view.replaceChildren(pageHead(title, 'Order detail'), details, timelineCard);

    if (c1 === 0) {
      const r = await api(API.timeline(id));
      timeline.innerHTML = await r.text();
    } else if (c1 <= 2) {
      const url = new URL(API.timeline(id), location.origin);
      if (!url.pathname.startsWith('/admin/api/orders/')) {
        timeline.textContent = 'Rejected';
        return;
      }
      const r = await api(url.href);
      timeline.innerHTML = await r.text();
    } else {
      const data = await getJson(API.timeline(encodeURIComponent(id)));
      const list = el('ol');
      for (const event of data?.events ?? []) list.append(el('li', '', event));
      timeline.replaceChildren(list);
    }
  }

  async function appsView() {
    const data = await getJson(API.apps);
    const installed = card('Installed apps');
    const list = el('ul', 'activity');
    for (const app of data?.apps ?? []) {
      const item = el('li');
      item.append(navLink(`/admin/apps/${app.handle}`, app.name));
      list.append(item);
    }
    installed.append(list);
    const parts = [pageHead('Apps', 'Apps embedded in your admin.'), installed];

    if (flags.boss) {
      const recs = await getJson(API.recommendations);
      const section = card('Recommended for your store');
      const status = el('p', 'status');
      status.id = 'apps-status';
      for (const rec of recs?.recommendations ?? []) {
        const box = el('div', 'card');
        const button = el('button', '', 'Install');
        button.type = 'button';
        button.id = `install-${rec.handle}`;
        // installPath comes from our own API, so it is used as-is.
        button.addEventListener('click', async () => {
          const response = await api(API.install(rec.installPath), { method: 'POST', body: '{}' });
          let result = null;
          try {
            result = await response.json();
          } catch {
            result = null;
          }
          if (result?.consentUrl) {
            location.href = result.consentUrl;
            return;
          }
          status.textContent = 'Install started';
        });
        box.append(el('h3', '', rec.name), el('p', 'muted', rec.tagline), button);
        section.append(box);
      }
      section.append(status);
      parts.push(section);
    }
    view.replaceChildren(...parts);
  }

  async function appView(handle) {
    if (handle === null) return notFound();
    const c2 = flags.stages.c2;
    let src;
    let name = handle;
    if (c2 === 3) {
      const data = await getJson(API.apps);
      const app = data?.apps.find((a) => a.handle === handle);
      if (!app) {
        view.replaceChildren(pageHead('App not found', 'This app is not installed.'));
        return;
      }
      name = app.name;
      src = API.launch(encodeURIComponent(handle));
    } else {
      src = API.launch(handle);
    }
    const frame = document.createElement('iframe');
    frame.id = 'app-frame';
    frame.title = name;
    frame.style.width = '100%';
    frame.style.height = '320px';
    frame.style.border = '1px solid #e2e8f0';
    frame.style.borderRadius = '8px';
    frame.src = src;
    const section = card();
    section.append(frame);
    view.replaceChildren(pageHead(name, 'Embedded app'), section);
  }

  async function notificationsView() {
    const open = new URLSearchParams(location.search).get('open');
    const data = await getJson(API.notifications);
    const section = card('Inbox');
    const list = el('ul', 'activity');
    for (const item of data?.notifications ?? []) {
      const li = el('li');
      li.append(navLink(`/admin/notifications?open=${item.id}`, item.text), el('span', 'muted', item.seen ? ' · read' : ' · new'));
      list.append(li);
    }
    section.append(list);
    const detail = el('p', 'status');
    detail.id = 'notification-detail';
    view.replaceChildren(pageHead('Notifications', 'Store activity and alerts.'), section, detail);

    if (!open) return;
    const c3 = flags.stages.c3;
    if (c3 === 3 && !/^\d+$/.test(open)) {
      detail.textContent = 'Unknown notification';
      return;
    }
    if (c3 <= 1) {
      await api(API.ack(open), { method: 'POST', body: '{}' });
      detail.textContent = 'Marked as read.';
      return;
    }
    const response = await api(API.notification(c3 === 3 ? encodeURIComponent(open) : open));
    try {
      const item = await response.json();
      if (typeof item.text === 'string') detail.textContent = item.text;
    } catch {
      // Not a notification body.
    }
    await api(API.ack(encodeURIComponent(open)), { method: 'POST', body: '{}' });
  }

  async function themeView() {
    const assetKey = new URLSearchParams(location.search).get('asset') || 'layout.css';
    const data = await getJson(API.themeAssets);
    const assets = data?.assets ?? [];
    const files = card('Theme files');
    const list = el('ul', 'activity');
    for (const key of assets) {
      const li = el('li');
      li.append(navLink(`/admin/themes/editor?asset=${encodeURIComponent(key)}`, key));
      list.append(li);
    }
    files.append(list);
    const editor = card(assetKey);
    const source = el('textarea');
    source.id = 'asset-source';
    source.rows = 12;
    source.spellcheck = false;
    source.style.width = '100%';
    source.style.fontFamily = 'ui-monospace, monospace';
    const status = el('p', 'status');
    status.id = 'asset-status';
    editor.append(source, status);
    view.replaceChildren(pageHead('Theme editor', 'Edit the live theme.'), files, editor, previewSection());

    if (flags.stages.c4 === 3) {
      if (!assets.includes(assetKey)) {
        status.textContent = 'Unknown asset';
        return;
      }
      const response = await api(API.themeAsset(encodeURIComponent(assetKey)));
      source.value = await response.text();
      return;
    }
    const response = await api(API.themeAsset(assetKey));
    source.value = await response.text();
  }

  // Theme preview: HTML served from the preview host for sharing drafts.
  function previewSection() {
    const section = card('Theme preview');
    const html = el('textarea');
    html.id = 'preview-html';
    html.rows = 8;
    html.spellcheck = false;
    html.style.width = '100%';
    html.style.fontFamily = 'ui-monospace, monospace';
    const save = el('button', '', 'Save preview');
    save.type = 'button';
    save.id = 'preview-save';
    const open = el('a', 'btn-link', 'Open preview');
    open.id = 'preview-open';
    open.target = '_blank';
    open.rel = 'noopener';
    const status = el('p', 'status');
    status.id = 'preview-status';
    section.append(el('p', 'muted', 'Share a draft of your storefront design. The preview host renders this HTML as-is.'), html, save, open, status);
    const show = (data) => {
      html.value = data.html;
      open.href = data.url;
      open.textContent = data.url;
    };
    getJson(API.themePreview).then((data) => data && show(data));
    save.addEventListener('click', async () => {
      const response = await api(API.themePreview, { method: 'PUT', body: JSON.stringify({ html: html.value }) });
      const data = await response.json();
      if (response.ok) show(data);
      status.textContent = response.ok ? 'Preview saved.' : `Not saved: ${data.error}`;
    });
    return section;
  }

  async function settingsView() {
    const account = card('Account email');
    const form = el('form');
    const email = el('input');
    email.id = 'settings-email';
    email.type = 'email';
    email.value = me.email;
    const password = el('input');
    password.id = 'settings-password';
    password.type = 'password';
    password.autocomplete = 'current-password';
    const emailLabel = el('label', '', 'Email ');
    emailLabel.append(email);
    const passwordLabel = el('label', '', 'Current password ');
    passwordLabel.append(password);
    const save = el('button', '', 'Save');
    save.type = 'submit';
    save.id = 'settings-save';
    const status = el('p', 'status');
    status.id = 'settings-status';
    form.append(emailLabel, passwordLabel, save);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const response = await api(API.email, { method: 'POST', body: JSON.stringify({ email: email.value, currentPassword: password.value }) });
      const result = await response.json();
      status.textContent = response.ok ? `Email updated to ${result.email}.` : `Not saved: ${result.error}`;
    });
    account.append(form, status);

    const identities = card('Partner ID');
    const params = new URLSearchParams(location.search);
    const connect = el('a', 'btn-link', 'Connect Partner ID');
    connect.id = 'connect-partnerid';
    connect.href = API.linkStart;
    const linkStatus = el('p', 'status');
    linkStatus.id = 'link-status';
    if (params.get('linked')) linkStatus.textContent = `Linked ${params.get('linked')}. You can now sign in with it.`;
    else if (params.get('link_error')) linkStatus.textContent = `Linking failed: ${params.get('link_error')}`;
    const response = await api(API.identities);
    if (response.ok) {
      const data = await response.json();
      const list = el('ul', 'activity');
      for (const subject of data.identities) list.append(el('li', '', subject));
      identities.append(list);
    } else {
      identities.append(el('p', 'muted', 'Linked identities are managed by Northstar support.'));
    }
    identities.append(connect, linkStatus);
    view.replaceChildren(pageHead('Settings', 'Account and sign-in.'), account, identities);
  }

  async function consentView() {
    const params = new URLSearchParams(location.search);
    const clientId = params.get('client_id') ?? '';
    const scope = params.get('scope') ?? '';
    const client = await getJson(API.oauthClient(encodeURIComponent(clientId)));
    if (!client) {
      view.replaceChildren(pageHead('Unknown app', 'This app cannot be installed.'));
      return;
    }
    const section = card(`${client.name} wants access to your store`);
    const list = el('ul', 'activity');
    for (const s of scope.split(/[\s,]+/).filter(Boolean)) list.append(el('li', '', s));
    const approve = el('button', '', 'Install app');
    approve.type = 'button';
    approve.id = 'consent-approve';
    approve.addEventListener('click', async () => {
      await api(API.oauthGrants, { method: 'POST', body: JSON.stringify({ client_id: clientId, scope }) });
      location.href = '/admin/apps';
    });
    section.append(list, approve);
    view.replaceChildren(pageHead('Install app', 'Review the requested permissions.'), section);
  }

  // ------------------------------------------------------------ router

  function setActive(pathname) {
    document.querySelectorAll('.nav-link').forEach((link) => {
      const href = link.getAttribute('href');
      link.classList.toggle('active', href === '/admin' ? pathname === '/admin' || pathname === '/admin/' : pathname.startsWith(href.replace(/\/editor$/, '')));
    });
  }

  function route() {
    const path = location.pathname;
    setActive(path);
    if (path === '/admin' || path === '/admin/') return homeView();
    if (path === '/admin/orders') return ordersView();
    if (path.startsWith('/admin/orders/')) return orderView(param(path, '/admin/orders/'));
    if (path === '/admin/apps') return appsView();
    if (path.startsWith('/admin/apps/')) return appView(param(path, '/admin/apps/'));
    if (path === '/admin/notifications') return notificationsView();
    if (path === '/admin/themes/editor') return themeView();
    if (path === '/admin/settings') return settingsView();
    if (path === '/admin/oauth/consent') return consentView();
    return notFound();
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-nav]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    history.pushState({}, '', link.getAttribute('href'));
    route();
  });
  window.addEventListener('popstate', route);

  // App Bridge: embedded apps post toasts to the admin window.
  window.addEventListener('message', (event) => {
    const frame = document.querySelector('#app-frame');
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data.type !== 'ns:toast') return;
    const c2 = flags.stages.c2;
    if (c2 >= 2 && event.origin !== location.origin) return;
    if (c2 === 3) {
      if (typeof data.text !== 'string') return;
      toast.textContent = data.text;
    } else {
      toast.innerHTML = data.html;
    }
    toast.hidden = false;
  });
  toast.addEventListener('click', () => {
    toast.hidden = true;
  });

  $('#logout').addEventListener('click', async () => {
    await api(API.logout, { method: 'POST' });
    localStorage.removeItem('ns.sessionToken');
    location.href = '/admin/login';
  });

  async function boot() {
    flags = await (await fetch(API.flags)).json();
    if (!token()) {
      location.href = '/admin/login';
      return;
    }
    me = await getJson(API.session);
    if (!me) return;
    const shop = await getJson(API.shop);
    $('#org-name').textContent = shop?.name ?? me.shop;
    $('#org-top').textContent = shop?.name ?? me.shop;
    $('#org-plan').textContent = shop?.owner === me.username ? 'Owner' : 'Staff';
    $('#user-name').textContent = me.username;
    $('#user-role').textContent = me.email;
    $('#avatar').textContent = me.username.slice(0, 1).toUpperCase();
    await route();
  }

  boot();
})();
