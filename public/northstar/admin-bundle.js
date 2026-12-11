/* Northstar admin bundle (built 2026-11-28) */
(() => {
  'use strict';

  const API = Object.freeze({
    flags: '/admin/api/flags',
    login: '/admin/api/auth/login',
    logout: '/admin/api/auth/logout',
    session: '/admin/api/session',
    shop: '/admin/api/shop',
    graphql: '/admin/api/graphql',
    orders: '/admin/api/orders',
    order: (id) => `/admin/api/orders/${id}`,
    timeline: (id) => `/admin/api/orders/${id}/timeline`,
    packingSlip: (id) => `/admin/api/2019-04/orders/${id}/packing_slip`,
    carrierRates: '/admin/api/2019-04/carrier_rates.js?callback=',
    email: '/admin/api/account/email',
    passwordReset: '/admin/api/auth/password_reset',
    passwordResetConfirm: '/admin/api/auth/password_reset/confirm',
    apps: '/admin/api/apps',
    launch: (handle) => `/admin/api/apps/${handle}/launch`,
    appsRedirect: '/admin/api/2019-04/apps/redirect?return_to=',
    notifications: '/admin/api/notifications',
    notification: (id) => `/admin/api/notifications/${id}`,
    ack: (id) => `/admin/api/notifications/${id}/ack`,
    identities: '/admin/api/account/identities',
    themeAssets: '/admin/api/themes/current/assets',
    themeAsset: (key) => `/admin/api/themes/current/assets/${key}`,
    themePreview: '/admin/api/themes/preview',
    linkStart: '/admin/auth/partnerid/link',
    linkCallback: '/admin/auth/partnerid/link/callback',
    ssoStart: '/admin/auth/partnerid/start',
    ssoCallback: (provider) => `/admin/api/auth/${provider}/callback`,
    legacyLogout: '/admin/api/2019-04/logout?return_to=',
    legacySession: (format) => `/admin/api/2019-04/session.${format}`,
    recommendations: '/admin/api/app_store/recommendations',
    install: (installPath) => `/admin/api/apps/${installPath}/install`,
    partnerApp: (handle) => `/admin/api/partners/apps/${handle}`,
    oauthClient: (id) => `/admin/api/oauth/clients/${id}`,
    oauthGrants: '/admin/api/oauth/grants',
    oauthToken: '/admin/oauth/access_token',
    staff: (username) => `/admin/api/staff/${username}`,
    bridgeRelay: '/admin/assets/legacy/bridge-relay.html',
  });

  window.NorthstarAPI = Object.freeze({ API });
})();
//# sourceMappingURL=admin-bundle.js.map
