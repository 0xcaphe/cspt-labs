import { APP_ORIGIN } from './config.js';

window.parent.postMessage({ type: 'opsdesk.preview.ready' }, APP_ORIGIN);
