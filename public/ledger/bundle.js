/* Ledger web 2026.12.1 — production build */
(() => {
  'use strict';

  const API = Object.freeze({
    login: '/ledger/api/login',
    logout: '/ledger/api/logout',
    account: '/ledger/api/account',
    payout: '/ledger/api/account/payout',
    recovery: '/ledger/api/account/recovery',
    invoices: '/ledger/api/invoices',
    invoice: (id) => `/ledger/api/invoices/${id}`,
    notes: (id) => `/ledger/api/invoices/${id}/notes`,
    approve: (id) => `/ledger/api/invoices/${id}/approve`,
    vendor: (handle) => `/ledger/api/vendors/${handle}`,
    vendorPayment: (handle) => `/ledger/api/vendors/${handle}/payment`,
    vendorBio: (handle) => `/ledger/api/vendors/${handle}/bio`,
    vendorSeen: (slug) => `/ledger/api/vendors/${slug}/seen`,
    widget: (name) => `/ledger/api/widgets/${name}`,
    notifications: '/ledger/api/notifications',
    ack: (id) => `/ledger/api/notifications/${id}/ack`,
    ssoReturn: '/ledger/api/sso/return?next=',
  });

  window.LedgerAPI = API;
})();
//# sourceMappingURL=bundle.js.map
