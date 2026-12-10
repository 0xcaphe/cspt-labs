import { addLog, resolvePath } from './lab.js';

const doc = document.querySelector('#doc');
const load = document.querySelector('#load');
const status = document.querySelector('#status');
const output = document.querySelector('#output');
const log = document.querySelector('#log');
const identity = document.querySelector('#identity');
const echo = document.querySelector('#echo');
const echoOutput = document.querySelector('#echo-output');

async function inspect() {
  const response = await fetch('/api/echo-headers');
  const data = await response.json();
  echoOutput.textContent = JSON.stringify(data, null, 2);
  identity.textContent = data.proxyHeader
    ? `Behind the edge proxy · X-Proxy: ${data.proxyHeader} · X-Forwarded-For: ${data.forwardedFor ?? '(none)'}`
    : 'Direct to the app. Open http://localhost:57465/proxy to go through the proxy.';
}

echo.addEventListener('click', () => void inspect());
load.addEventListener('click', loadDoc);
doc.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadDoc();
});

async function loadDoc() {
  const name = doc.value.trim();
  if (!name) return;
  const attempted = `/api/docs/${name}`;
  const resolved = resolvePath(attempted);
  load.disabled = true;
  status.textContent = 'Loading…';
  output.textContent = '';
  try {
    const response = await fetch(attempted);
    const server = response.headers.get('server') ?? 'app';
    const edge = response.headers.get('x-proxy');
    addLog(
      log,
      attempted,
      resolved,
      `HTTP ${response.status} · server: ${server}${edge ? ` · edge: ${edge}` : ''}`,
      response.ok,
    );
    if (!response.ok) {
      status.textContent = `HTTP ${response.status}${server === 'nginx' ? ' from the edge proxy — the app never answered' : ''}`;
      return;
    }
    const data = await response.json();
    if (data.proxySecret) {
      output.textContent = data.proxySecret;
      status.textContent = 'Edge proxy bypassed — level complete.';
    } else {
      output.textContent = JSON.stringify(data, null, 2);
      status.textContent = 'Document loaded.';
    }
  } catch {
    status.textContent = 'Request failed.';
  } finally {
    load.disabled = false;
  }
}

void inspect();
