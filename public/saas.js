(() => {
  'use strict';

  const API = window.HarborAPI.API;
  const params = new URLSearchParams(location.search);
  const viewName = params.get('view') ?? 'dashboard';
  const view = document.querySelector('#view');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function getJson(url) {
    const response = await fetch(url);
    if (response.status === 401) {
      location.href = '/login';
      return null;
    }
    if (!response.ok) return null;
    return response.json();
  }

  function pageHead(title, subtitle) {
    const head = el('div', 'page-head');
    head.append(el('h1', '', title), el('p', 'muted', subtitle));
    return head;
  }

  function card(title) {
    const section = el('section', 'card');
    if (title) section.append(el('h2', '', title));
    return section;
  }

  function setActiveNav() {
    document.querySelectorAll('.nav-link').forEach(link => {
      link.classList.toggle('active', link.dataset.view === viewName);
    });
  }

  async function boot() {
    const me = await getJson(API.me);
    if (!me) return;
    document.querySelector('#org-name').textContent = me.orgName;
    document.querySelector('#org-top').textContent = me.orgName;
    document.querySelector('#org-plan').textContent = me.plan;
    document.querySelector('#user-name').textContent = me.name;
    document.querySelector('#user-role').textContent = me.role;
    document.querySelector('#avatar').textContent = me.name.slice(0, 1);
    document.querySelector('#version-chip').textContent = `v${me.version}`;
    setActiveNav();
    if (viewName === 'documents') await documentsView(me);
    else if (viewName === 'integrations') await integrationsView(me);
    else if (viewName === 'settings') await settingsView(me);
    else if (viewName === 'team') await teamView();
    else await dashboardView();
  }

  async function dashboardView() {
    const data = await getJson(API.dashboard);
    if (!data) {
      view.replaceChildren(pageHead('Dashboard', 'Your workspace at a glance.'), el('p', 'muted', 'Workspace unavailable.'));
      return;
    }
    const stats = el('div', 'stats');
    for (const [label, value] of [
      ['Documents', data.stats.documents],
      ['Teammates', data.stats.teammates],
      ['Exports', data.stats.exports],
      ['Storage', data.stats.storage],
    ]) {
      const stat = el('div', 'card stat');
      stat.append(el('span', 'muted', label), el('strong', '', String(value)));
      stats.append(stat);
    }
    const activity = card('Recent activity');
    const list = el('ul', 'activity');
    for (const item of data.activity) {
      const entry = el('li');
      entry.append(el('strong', '', item.who), el('span', '', ` ${item.what}`), el('span', 'muted', ` · ${item.when}`));
      list.append(entry);
    }
    activity.append(list);
    view.replaceChildren(pageHead('Dashboard', 'Your workspace at a glance.'), stats, activity);
  }

  async function documentsView(me) {
    const data = await getJson(API.documents);
    const listCard = card('All documents');
    const table = el('table');
    const head = el('thead');
    const headRow = el('tr');
    for (const heading of ['Title', 'Author', 'Updated', '']) headRow.append(el('th', '', heading));
    head.append(headRow);
    table.append(head);
    const body = el('tbody');
    for (const doc of data?.documents ?? []) {
      const row = el('tr');
      row.append(el('td', '', doc.title), el('td', 'muted', doc.author), el('td', 'muted', doc.updated));
      const action = el('td');
      const link = el('a', 'btn-link', 'Open');
      link.href = `/?view=documents&doc=${encodeURIComponent(doc.id)}`;
      action.append(link);
      row.append(action);
      body.append(row);
    }
    table.append(body);
    listCard.append(table);

    const shareCard = card('Share preview');
    shareCard.append(el('p', 'muted', 'Open a share link in a preview window.'));
    const shareLabel = el('label', '', 'Share ID');
    const shareInput = document.createElement('input');
    shareInput.id = 'share-id';
    shareInput.value = params.get('share') ?? '';
    shareLabel.append(shareInput);
    const shareButton = el('button', 'secondary', 'Open share preview');
    shareButton.type = 'button';
    shareButton.id = 'open-share';
    const shareStatus = el('p', 'status');
    shareButton.addEventListener('click', () => {
      const value = shareInput.value.trim();
      if (!value) return;
      const url = new URL(API.share(value), location.origin);
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/share/')) {
        shareStatus.textContent = 'Rejected: share paths must stay under /api/share/.';
        return;
      }
      if (me.version >= 3) {
        window.open(url.href, '_blank', 'noopener');
      } else {
        window.open(url.href, 'harbor-share');
      }
    });
    shareCard.append(shareLabel, shareButton, shareStatus);

    const parts = [pageHead('Documents', 'Shared workspace documents.'), listCard, shareCard];
    const docId = params.get('doc');
    if (docId) {
      const url = new URL(API.docs(docId), location.origin);
      const allowed = url.origin === location.origin && url.pathname.startsWith('/api/docs/');
      const doc = allowed ? await getJson(url.href) : null;
      const viewer = card(doc ? doc.title : 'Document unavailable');
      if (doc) {
        viewer.append(el('p', 'muted', `${doc.author} · updated ${doc.updated}${doc.org ? ` · ${doc.org}` : ''}`));
        viewer.append(el('p', 'doc-body', doc.body));
      } else {
        viewer.append(el('p', 'muted', 'The document could not be loaded.'));
      }
      parts.splice(1, 0, viewer);
    }
    view.replaceChildren(...parts);
  }

  async function integrationsView(me) {
    const data = await getJson(API.integrations);
    const grid = el('div', 'grid');
    for (const integration of data?.integrations ?? []) {
      const item = card(integration.name);
      item.append(el('p', 'muted', integration.description));
      const link = el('a', 'btn-link', 'Load widget');
      link.href = `/?view=integrations&widget=${encodeURIComponent(integration.id)}`;
      item.append(link);
      grid.append(item);
    }
    const status = el('p', 'status');
    status.id = 'widget-status';
    const parts = [pageHead('Integrations', 'Widgets loaded from workspace integration endpoints.'), grid, status];

    const widget = params.get('widget');
    if (widget) {
      if (me.version >= 3) {
        const allowed = {
          'analytics.js': '/api/integrations/analytics.js',
          'status.js': '/api/integrations/status.js',
        };
        const src = allowed[widget];
        if (!src) {
          status.textContent = 'Unknown integration.';
        } else {
          const script = document.createElement('script');
          script.src = src;
          document.head.append(script);
        }
      } else {
        const url = new URL(API.integration(widget), location.origin);
        if (url.origin !== location.origin || !url.pathname.startsWith('/api/integrations/')) {
          status.textContent = 'Rejected: integration scripts must stay under /api/integrations/.';
        } else {
          const script = document.createElement('script');
          script.src = url.href;
          document.head.append(script);
        }
      }
    }
    view.replaceChildren(...parts);
  }

  async function settingsView(me) {
    const data = await getJson(API.settings);
    const profile = card('Profile');
    const renderProfile = (fresh) => {
      profile.replaceChildren(
        el('p', '', `${fresh.name} · ${fresh.email}`),
        el('p', 'muted', `Role: ${fresh.role}`),
        el('p', 'muted', `Recovery contact: ${fresh.recoveryEmail}`),
      );
    };
    if (data) renderProfile(data);
    else profile.append(el('p', 'muted', 'Profile unavailable.'));

    const recovery = card('Recovery contact');
    const form = el('form');
    const emailLabel = el('label', '', 'New recovery contact');
    const emailInput = document.createElement('input');
    emailInput.type = 'email';
    emailInput.id = 'recovery-email';
    emailInput.required = true;
    emailLabel.append(emailInput);
    const passLabel = el('label', '', 'Current password');
    const passInput = document.createElement('input');
    passInput.type = 'password';
    passInput.id = 'recovery-password';
    passInput.required = true;
    passLabel.append(passInput);
    const submit = el('button', '', 'Update contact');
    submit.type = 'submit';
    form.append(emailLabel, passLabel, submit);
    const recoveryStatus = el('p', 'status');
    form.addEventListener('submit', event => {
      event.preventDefault();
      void (async () => {
        const response = await fetch(API.recovery, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ recoveryEmail: emailInput.value, currentPassword: passInput.value }),
        });
        passInput.value = '';
        recoveryStatus.textContent = response.ok ? 'Recovery contact updated.' : 'Update rejected — check the current password.';
        if (response.ok) {
          const fresh = await getJson(API.settings);
          if (fresh) renderProfile(fresh);
        }
      })();
    });
    recovery.append(form, recoveryStatus);

    const tokenPassLabel = el('label', '', 'Current password (required on v3)');
    const tokenPass = document.createElement('input');
    tokenPass.type = 'password';
    tokenPass.id = 'token-password';
    tokenPassLabel.append(tokenPass);

    const tokens = card('API tokens');
    const tokenList = el('ul', 'token-list');
    for (const token of data?.tokens ?? []) {
      tokenList.append(el('li', 'muted', `${token.name} · ${token.createdAt.slice(0, 10)}`));
    }
    if (!(data?.tokens ?? []).length) tokenList.append(el('li', 'muted', 'No tokens yet.'));
    const tokenButton = el('button', 'secondary', 'Create token');
    tokenButton.type = 'button';
    const tokenStatus = el('p', 'status');
    tokenButton.addEventListener('click', () => {
      void (async () => {
        const response = await fetch(API.tokens, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'browser', currentPassword: tokenPass.value }),
        });
        if (!response.ok) {
          tokenStatus.textContent = 'Token creation failed.';
          return;
        }
        const created = await response.json();
        tokenStatus.textContent = `New token (shown once): ${created.token}`;
      })();
    });
    tokens.append(tokenList, tokenPassLabel, tokenButton, tokenStatus);

    const versionCard = card('Version notes');
    versionCard.append(el('p', 'muted', `v${me.version} · ${me.versionNotes}`));

    view.replaceChildren(
      pageHead('Settings', 'Profile, recovery and API access.'),
      profile,
      recovery,
      versionCard,
      tokens,
    );
  }

  async function teamView() {
    const data = await getJson(API.team);
    const table = el('table');
    const head = el('thead');
    const headRow = el('tr');
    for (const heading of ['Name', 'Email', 'Role']) headRow.append(el('th', '', heading));
    head.append(headRow);
    table.append(head);
    const body = el('tbody');
    for (const member of data?.members ?? []) {
      const row = el('tr');
      row.append(el('td', '', member.name), el('td', 'muted', member.email), el('td', '', member.role));
      body.append(row);
    }
    table.append(body);
    const section = card();
    section.append(table);
    view.replaceChildren(pageHead('Team', 'People in this workspace.'), section);
  }

  document.querySelector('#logout').addEventListener('click', () => {
    void (async () => {
      await fetch(API.logout, { method: 'POST' });
      location.href = '/login';
    })();
  });

  void boot();
})();
