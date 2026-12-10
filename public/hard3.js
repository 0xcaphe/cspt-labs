import { addLog } from './lab.js';
import { bindLogin, refreshSession } from './hard-auth.js';

const loginCard = document.querySelector('#login-card');
const tool = document.querySelector('#tool');
const loginForm = document.querySelector('#login-form');
const loginStatus = document.querySelector('#login-status');
const accountLine = document.querySelector('#account-line');
const recoveryForm = document.querySelector('#recovery-form');
const recoveryEmail = document.querySelector('#recovery-email');
const recoveryPassword = document.querySelector('#recovery-password');
const recoveryStatus = document.querySelector('#recovery-status');
const widget = document.querySelector('#widget');
const loadWidget = document.querySelector('#load-widget');
const widgetStatus = document.querySelector('#widget-status');
const log = document.querySelector('#log');

const elements = { loginCard, tool, accountLine };

bindLogin({
  loginForm,
  loginStatus,
  username: document.querySelector('#username'),
  password: document.querySelector('#password'),
}, () => refreshSession(elements));

recoveryForm.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    const response = await fetch('/api/account/recovery-v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recoveryEmail: recoveryEmail.value,
        currentPassword: recoveryPassword.value,
      }),
    });
    recoveryPassword.value = '';
    if (response.ok) {
      recoveryStatus.textContent = 'Recovery contact updated after re-authentication.';
      await refreshSession(elements);
    } else {
      recoveryStatus.textContent = 'Update rejected (check the current password).';
    }
  })();
});

loadWidget.addEventListener('click', loadWidgetScript);
widget.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadWidgetScript();
});

function loadWidgetScript() {
  const name = widget.value.trim();
  if (!name) return;
  const url = new URL(`/api/widgets/${name}`, location.origin);
  const resolved = url.pathname + url.search;
  widgetStatus.textContent = '';
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/widgets/')) {
    addLog(log, url.href, resolved, 'rejected by the widget path check', false);
    widgetStatus.textContent = 'Rejected: widget scripts must stay under /api/widgets/.';
    return;
  }
  addLog(log, url.href, resolved, 'script requested', true);
  const script = document.createElement('script');
  script.src = url.href;
  script.addEventListener('load', () => addLog(log, url.href, resolved, 'script loaded', true));
  script.addEventListener('error', () => addLog(log, url.href, resolved, 'script failed to load', false));
  document.head.append(script);
  widgetStatus.textContent = 'Script requested.';
}

void refreshSession(elements);
