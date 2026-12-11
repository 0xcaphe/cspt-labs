(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const FIELDS = {
    vendorName: '#vendor-name', slug: '#vendor-slug', payTo: '#vendor-payto', amount: '#vendor-amount',
    reference: '#vendor-reference', bio: '#vendor-bio', statusHtml: '#vendor-status',
  };
  const statusUrl = `http://${location.hostname}:57464/status/mallory`;

  function fill(data) {
    for (const [key, selector] of Object.entries(FIELDS)) $(selector).value = data[key] ?? '';
  }

  $('#vendor-status-link').href = statusUrl;
  $('#vendor-status-link').textContent = statusUrl;

  $('#vendor-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(Object.entries(FIELDS).map(([key, selector]) => [key, $(selector).value]));
    const response = await fetch('/ledger/api/vendor-portal', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      $('#vendor-result').textContent = `Not saved: ${data.error}`;
      return;
    }
    fill(data);
    $('#vendor-result').textContent = 'Saved.';
  });

  fetch('/ledger/api/vendor-portal').then((r) => r.json()).then(fill);
})();
