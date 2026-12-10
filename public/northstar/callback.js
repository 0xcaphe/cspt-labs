(() => {
  'use strict';

  const status = document.querySelector('#callback-status');
  const fail = () => {
    status.textContent = 'Sign-in failed';
  };

  async function complete() {
    const params = new URLSearchParams(location.search);
    const provider = params.get('provider') ?? '';
    const code = params.get('code') ?? '';
    const state = params.get('state') ?? '';
    const flags = await (await fetch('/admin/api/flags')).json();
    const c5 = flags.stages.c5;
    const path = `/admin/api/auth/${provider}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;

    let target = path;
    if (c5 === 1 || c5 === 2) {
      const url = new URL(path, location.origin);
      if (!url.pathname.startsWith('/admin/api/auth/')) return fail();
      target = url.href;
    } else if (c5 === 3 && provider !== 'partnerid') {
      return fail();
    }

    const response = await fetch(target);
    if (response.status !== 200) return fail();
    let data;
    try {
      data = await response.json();
    } catch {
      return fail();
    }
    if (!data.sessionToken) return fail();
    localStorage['ns.sessionToken'] = data.sessionToken;
    location.href = '/admin';
  }

  complete().catch(fail);
})();
