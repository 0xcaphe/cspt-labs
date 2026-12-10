// Legacy App Bridge relay (pre-2020 apps): re-posts #<type>:<payload> to the admin window.
const raw = decodeURIComponent(location.hash.slice(1));
const i = raw.indexOf(':');
if (i > 0 && parent !== window) parent.postMessage({ type: 'ns:' + raw.slice(0, i), html: raw.slice(i + 1) }, '*');
