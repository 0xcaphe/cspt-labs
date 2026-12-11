import { startServer } from '../http.js';
import {
  NS_ADMIN_PORT, NS_STORE_PORT, NS_EXPLOIT_PORT, NS_IDP_PORT, NS_PREVIEW_PORT, makeResolver, adminResolverFlags, storeResolverFlags,
} from './state.js';
import { adminRoutes, adminBeforeRoute, adminFallback } from './admin.js';
import { storeRoutes, storeBeforeRoute, storeFallback } from './storefront.js';
import { exploitRoutes, exploitFallback } from './exploit.js';
import { idpRoutes } from './idp.js';
import { previewRoutes, previewFallback } from './preview.js';

export function startNorthstar() {
  startServer(adminRoutes, NS_ADMIN_PORT, 'Northstar admin', adminBeforeRoute, adminFallback, makeResolver(adminResolverFlags));
  startServer(storeRoutes, NS_STORE_PORT, 'Northstar storefront', storeBeforeRoute, storeFallback, makeResolver(storeResolverFlags));
  startServer(exploitRoutes, NS_EXPLOIT_PORT, 'Northstar exploit server', null, exploitFallback);
  startServer(idpRoutes, NS_IDP_PORT, 'Partner ID');
  startServer(previewRoutes, NS_PREVIEW_PORT, 'Northstar theme previews', null, previewFallback);
}
