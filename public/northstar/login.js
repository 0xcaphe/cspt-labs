(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const status = $('#login-status');

  async function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const response = await post('/admin/api/auth/login', { username: $('#ns-username').value.trim(), password: $('#ns-password').value });
    if (!response.ok) {
      status.textContent = 'Incorrect username or password.';
      return;
    }
    const { sessionToken } = await response.json();
    localStorage['ns.sessionToken'] = sessionToken;
    location.href = '/admin';
  });

  $('#reset-request-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    await post('/admin/api/auth/password_reset', { email: $('#reset-email').value.trim() });
    status.textContent = 'If that email belongs to an account, a reset token is on its way.';
  });

  $('#reset-confirm-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const response = await post('/admin/api/auth/password_reset/confirm', { token: $('#reset-token').value.trim(), password: $('#reset-new-password').value });
    status.textContent = response.ok ? 'Password updated. Log in with your new password.' : 'That reset token is not valid.';
  });
})();
