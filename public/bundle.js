/* ChainLab support console — production bundle (built 2026-12-07) */
(() => {
  'use strict';

  const API = Object.freeze({
    invoices: '/api/invoices',
    invoice: (id) => `/api/invoices/${id}`,
    reports: (id) => `/api/reports/${id}`,
    docs: (name) => `/api/docs/${name}`,
    templates: (name) => `/api/templates/${name}`,
    webhooks: (id) => `/api/webhooks/${id}`,
    directory: '/api/internal/user-directory',
    audit: '/api/internal/invoice-audit',
    health: '/api/internal/health',
    featureFlags: '/api/admin/feature-flags',
  });

  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  function formatInvoice(invoice) {
    return { ...invoice, total: money.format(invoice.total) };
  }

  async function loadDocument(name) {
    const response = await fetch(API.docs(name));
    if (!response.ok) throw new Error(`document ${response.status}`);
    return response.json();
  }

  // Legacy audit panel, still referenced by the finance export flow.
  async function loadAudit() {
    const response = await fetch(API.audit);
    if (!response.ok) throw new Error(`audit ${response.status}`);
    return response.json();
  }

  async function loadDirectory() {
    const response = await fetch(API.directory);
    return response.json();
  }

  async function loadFeatureFlags() {
    const response = await fetch(API.featureFlags);
    return response.json();
  }

  async function currentUser() {
    const response = await fetch('/api/account');
    return response.ok ? response.json() : null;
  }

  window.ChainLab = Object.freeze({
    API,
    formatInvoice,
    loadDocument,
    loadAudit,
    loadDirectory,
    loadFeatureFlags,
    currentUser,
  });
})();
//# sourceMappingURL=bundle.js.map
