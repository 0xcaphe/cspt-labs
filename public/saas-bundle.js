/* Harbor workspace bundle (built 2026-12-07) */
(() => {
  'use strict';

  const API = Object.freeze({
    me: '/api/me',
    login: '/api/auth/login',
    logout: '/api/auth/logout',
    dashboard: '/api/dashboard',
    documents: '/api/docs',
    docs: (id) => `/api/docs/${id}`,
    integrations: '/api/integrations',
    integration: (id) => `/api/integrations/${id}`,
    settings: '/api/settings',
    recovery: '/api/settings/recovery',
    tokens: '/api/settings/tokens',
    team: '/api/team',
    audit: '/api/admin/audit',
    finance: '/api/internal/finance/summary',
    share: (id) => `/api/share/${id}`,
    legacyOrgDocuments: (org) => `/api/v1/orgs/${org}/documents`,
    legacyOrgDocument: (org, id) => `/api/v1/orgs/${org}/documents/${id}`,
    legacyRecovery: '/api/v1/settings/recovery',
    legacyRedirect: '/api/v1/legacy/redirect?url=',
    legacyJsonp: '/api/v1/legacy/jsonp.js',
    tokenMe: '/api/v1/me',
  });

  window.HarborAPI = Object.freeze({ API });
})();
//# sourceMappingURL=saas-bundle.js.map
