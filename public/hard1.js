import { addLog } from './lab.js';
import { bindLogin, refreshSession } from './hard-auth.js';

const loginCard = document.querySelector('#login-card');
const tool = document.querySelector('#tool');
const loginForm = document.querySelector('#login-form');
const loginStatus = document.querySelector('#login-status');
const accountLine = document.querySelector('#account-line');
const doc = document.querySelector('#doc');
const load = document.querySelector('#load');
const status = document.querySelector('#status');
const output = document.querySelector('#output');
const log = document.querySelector('#log');

const elements = { loginCard, tool, accountLine };

bindLogin({
  loginForm,
  loginStatus,
  username: document.querySelector('#username'),
  password: document.querySelector('#password'),
}, () => refreshSession(elements));

load.addEventListener('click', loadDoc);
doc.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadDoc();
});

async function loadDoc() {
  const name = doc.value.trim();
  if (!name) return;
  const url = new URL(`/api/docs-h1/${name}`, location.origin);
  const resolved = url.pathname + url.search;
  output.textContent = '';
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/docs-h1/')) {
    addLog(log, url.href, resolved, 'rejected by the client prefix check', false);
    status.textContent = 'Rejected: the resolved path escapes /api/docs-h1/.';
    return;
  }
  load.disabled = true;
  status.textContent = 'Loading…';
  try {
    const response = await fetch(url);
    if (!response.ok) {
      addLog(log, url.href, resolved, `HTTP ${response.status}`, false);
      status.textContent = `No document (HTTP ${response.status})`;
      return;
    }
    const data = await response.json();
    addLog(log, url.href, resolved, `HTTP ${response.status}`, true);
    if (data.secret) {
      output.textContent = data.secret;
      status.textContent = 'Both path checks bypassed — level complete.';
    } else {
      output.textContent = data.text ?? JSON.stringify(data, null, 2);
      status.textContent = 'Document loaded.';
    }
  } catch {
    status.textContent = 'Request failed.';
  } finally {
    load.disabled = false;
  }
}

void refreshSession(elements);
