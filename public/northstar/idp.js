(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);

  function continueTarget() {
    const value = new URLSearchParams(location.search).get('continue');
    if (!value) return null;
    try {
      const url = new URL(value, location.origin);
      return url.origin === location.origin ? url.href : null;
    } catch {
      return null;
    }
  }

  async function showMe() {
    const response = await fetch('/api/me');
    if (!response.ok) {
      $('#idp-me').textContent = 'Not signed in.';
      return null;
    }
    const { subject } = await response.json();
    $('#idp-me').textContent = `Signed in as ${subject}`;
    return subject;
  }

  $('#idp-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('#idp-username').value.trim(), password: $('#idp-password').value }),
    });
    if (!response.ok) {
      $('#idp-status').textContent = 'Wrong Partner ID or password.';
      return;
    }
    $('#idp-status').textContent = 'Signed in.';
    const target = continueTarget();
    if (target) {
      location.href = target;
      return;
    }
    await showMe();
  });

  showMe();
})();
