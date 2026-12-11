(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const view = $('#store-view');
  const bar = $('#announcement');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function field(label, input) {
    const wrap = el('label', '', `${label} `);
    wrap.append(input);
    return wrap;
  }

  function input(id, type = 'text') {
    const node = el(type === 'textarea' ? 'textarea' : 'input');
    node.id = id;
    if (type !== 'textarea') node.type = type;
    return node;
  }

  async function post(path, body) {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: response.ok, data: await response.json() };
  }

  const flags = fetch('/api/storefront/flags').then((r) => r.json());

  // Theme section: the announcement partial named by the shop config.
  async function loadAnnouncement() {
    const cfg = await (await fetch('/api/storefront/config.json')).json();
    const path = String(cfg.announcement?.path ?? '');
    const stage = (await flags).stages.c6;
    if (stage === 0) {
      bar.innerHTML = await (await fetch(`/api/storefront/${path}`)).text();
    } else if (stage === 1) {
      if (!/^announcements\//.test(path)) return;
      bar.innerHTML = await (await fetch(`/api/storefront/${path}`)).text();
    } else if (stage === 2) {
      const url = new URL(`/api/storefront/${path}`, location.origin);
      if (!url.pathname.startsWith('/api/storefront/announcements/')) return;
      bar.innerHTML = await (await fetch(url)).text();
    } else {
      const slug = path.split('/')[1];
      if (!['holiday', 'winter'].includes(slug)) return;
      const data = await (await fetch(`/api/storefront/announcements/${encodeURIComponent(slug)}`)).json();
      bar.textContent = data.text;
    }
  }

  // The theme has two cookie helpers: readCookie() returns the first match,
  // cookies() builds an object, so the last duplicate wins.
  function readCookie(name) {
    for (const part of document.cookie.split('; ')) {
      const eq = part.indexOf('=');
      if (eq > 0 && part.slice(0, eq) === name) return part.slice(eq + 1);
    }
    return null;
  }

  function cookies() {
    return Object.fromEntries(document.cookie.split('; ').filter(Boolean).map((part) => {
      const eq = part.indexOf('=');
      return [part.slice(0, eq), part.slice(eq + 1)];
    }));
  }

  function decode(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  }

  // Theme section: localized currency notice, chosen by the ns_locale cookie.
  async function loadLocaleBanner() {
    const target = $('#locale-banner');
    const stage = (await flags).stages.c8;
    const raw = readCookie('ns_locale') ?? 'en';
    $('#locale-select').value = ['en', 'fr', 'de'].includes(raw) ? raw : 'en';
    let locale;
    if (stage === 0) {
      locale = raw;
    } else if (stage === 1) {
      if (!/^[\w%.-]+$/.test(raw)) return;
      locale = decode(raw);
    } else if (stage === 2) {
      if (!/^[a-z]{2}$/.test(decode(raw) ?? '')) return;
      locale = decode(cookies().ns_locale ?? 'en');
    } else {
      const safe = ['en', 'fr', 'de'].includes(raw) ? raw : 'en';
      const data = await (await fetch(`/api/storefront/locales/${encodeURIComponent(safe)}/banner`)).json();
      target.textContent = data.text;
      return;
    }
    if (locale === null) return;
    target.innerHTML = await (await fetch(`/api/storefront/locales/${locale}/banner`)).text();
  }

  $('#locale-select').addEventListener('change', (event) => {
    document.cookie = `ns_locale=${event.target.value}; Path=/; SameSite=Lax`;
    loadLocaleBanner();
  });

  async function showCustomer() {
    const token = localStorage['ns.customerToken'];
    if (!token) return;
    const response = await fetch('/api/storefront/customer', { headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) $('#customer-me').textContent = `Signed in as ${(await response.json()).email}`;
  }

  async function accountView() {
    const email = el('strong', '', '…');
    email.id = 'account-email';
    const next = input('account-new-email', 'email');
    const save = el('button', '', 'Update email');
    save.id = 'account-save';
    save.type = 'button';
    const status = el('p', 'status');
    status.id = 'account-status';
    const section = el('section', 'card');
    const current = el('p', '', 'Email: ');
    current.append(email);
    section.append(current, field('New email', next), save, status);
    view.replaceChildren(el('h1', '', 'Your account'), section);
    save.addEventListener('click', async () => {
      const { ok, data } = await post('/api/storefront/account/email', { email: next.value.trim() });
      if (ok) email.textContent = data.email;
      status.textContent = ok ? 'Email updated.' : `Not saved: ${data.error}`;
    });
    const response = await fetch('/api/storefront/account');
    if (response.ok) {
      email.textContent = (await response.json()).email;
    } else {
      email.textContent = 'not signed in';
      status.textContent = 'Sign in at /account/login first.';
    }
  }

  function homeView() {
    const grid = el('div', 'grid');
    const product = el('a', 'card');
    product.href = '/products/wool-beanie';
    product.append(el('h2', '', 'Wool beanie'), el('p', 'muted', 'Merino, one size. $24.00'));
    grid.append(product);
    view.replaceChildren(el('h1', '', 'Winter essentials'), grid);
  }

  function productView() {
    const reviewBody = input('review-body', 'textarea');
    const reviewSubmit = el('button', '', 'Post review');
    reviewSubmit.id = 'review-submit';
    reviewSubmit.type = 'button';
    const reviewStatus = el('p', 'status');
    reviewStatus.id = 'review-status';
    reviewSubmit.addEventListener('click', async () => {
      const { ok, data } = await post('/api/storefront/reviews', { product: 'wool-beanie', body: reviewBody.value });
      reviewStatus.textContent = ok ? `Review #${data.id} posted. Thanks!` : `Not posted: ${data.error}`;
    });
    const reviews = el('section', 'card');
    reviews.append(el('h2', '', 'Write a review'), field('Review', reviewBody), reviewSubmit, reviewStatus);

    const file = input('upload-file', 'file');
    const uploadSubmit = el('button', '', 'Upload photo');
    uploadSubmit.id = 'upload-submit';
    uploadSubmit.type = 'button';
    const uploadStatus = el('p', 'status');
    uploadStatus.id = 'upload-status';
    uploadSubmit.addEventListener('click', async () => {
      const chosen = file.files[0];
      if (!chosen) return;
      const { ok, data } = await post('/api/storefront/uploads', {
        filename: chosen.name,
        contentType: chosen.type || 'application/octet-stream',
        content: await chosen.text(),
      });
      uploadStatus.textContent = ok ? `Uploaded ${data.id}: ${data.url}` : `Upload failed: ${data.error}`;
    });
    const uploads = el('section', 'card');
    uploads.append(el('h2', '', 'Share a photo'), field('File', file), uploadSubmit, uploadStatus);

    const email = input('checkout-email', 'email');
    const note = input('checkout-note', 'textarea');
    const checkoutSubmit = el('button', '', 'Buy now');
    checkoutSubmit.id = 'checkout-submit';
    checkoutSubmit.type = 'button';
    const checkoutStatus = el('p', 'status');
    checkoutStatus.id = 'checkout-status';
    checkoutSubmit.addEventListener('click', async () => {
      const { ok, data } = await post('/api/storefront/checkout', { email: email.value, note: note.value });
      checkoutStatus.textContent = ok ? `Order #${data.order} placed.` : `Checkout failed: ${data.error}`;
    });
    const buy = el('section', 'card');
    buy.append(el('h2', '', 'Checkout'), field('Email', email), field('Order note', note), checkoutSubmit, checkoutStatus);

    view.replaceChildren(el('h1', '', 'Wool beanie'), el('p', 'muted', 'Merino, one size. $24.00'), buy, reviews, uploads);
  }

  function loginView() {
    const email = input('customer-email', 'email');
    const password = input('customer-password', 'password');
    const submit = el('button', '', 'Sign in');
    submit.id = 'customer-login';
    submit.type = 'button';
    const status = el('p', 'status');
    status.id = 'customer-status';
    submit.addEventListener('click', async () => {
      const { ok, data } = await post('/api/storefront/customer/login', { email: email.value.trim(), password: password.value });
      if (!ok) {
        status.textContent = 'Wrong email or password.';
        return;
      }
      localStorage['ns.customerToken'] = data.customerToken;
      status.textContent = 'Signed in.';
      showCustomer();
    });
    const section = el('section', 'card');
    section.append(field('Email', email), field('Password', password), submit, status,
      el('p', 'muted', 'Demo customer: carol@shopper.test / carol'));
    view.replaceChildren(el('h1', '', 'Your account'), section);
  }

  const path = location.pathname;
  if (path.startsWith('/products/')) productView();
  else if (path.startsWith('/account/login')) loginView();
  else if (path === '/account' || path === '/account/') accountView();
  else homeView();
  showCustomer();
  loadAnnouncement();
  loadLocaleBanner();
})();
