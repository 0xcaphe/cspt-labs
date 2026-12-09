import { PREVIEW_ORIGIN } from './config.js';
import { isPreviewReady } from './preview-message.js';

const signIn = document.getElementById('sign-in');
const workspace = document.getElementById('workspace');
const workspaceStatus = document.getElementById('workspace-status');
const loginForm = document.getElementById('login-form');
const loginEmail = document.getElementById('login-email');
const loginPassword = document.getElementById('login-password');
const loginSubmit = document.getElementById('login-submit');
const reportTitle = document.getElementById('report-title');
const reportBody = document.getElementById('report-body');
const accountEmail = document.getElementById('account-email');
const recoveryEmail = document.getElementById('recovery-email');
const recoveryForm = document.getElementById('recovery-form');
const newRecoveryEmail = document.getElementById('new-recovery-email');
const recoveryPassword = document.getElementById('recovery-password');
const recoverySubmit = document.getElementById('recovery-submit');
const recoveryStatus = document.getElementById('recovery-status');
const logout = document.getElementById('logout');
const preview = document.getElementById('vendor-preview');
const previewStatus = document.getElementById('preview-status');
const isolationLink = document.getElementById('isolation-link');

window.addEventListener('message', event => {
  if (isPreviewReady(event, PREVIEW_ORIGIN, preview.contentWindow)) {
    previewStatus.textContent = 'Preview ready';
  }
});
preview.src = `${PREVIEW_ORIGIN}/preview`;
isolationLink.href = `${PREVIEW_ORIGIN}/isolation`;

const reportRoutes = new Map([
  ['weekly', '/api/reports/weekly'],
  ['queue', '/api/reports/queue'],
]);
const reportKeys = new URLSearchParams(location.search).getAll('report');
const reportRoute = reportKeys.length <= 1 ? reportRoutes.get(reportKeys[0] ?? 'weekly') : undefined;

function setReport(title, body = '') {
  reportTitle.textContent = title;
  reportBody.textContent = body;
}

function showSignIn() {
  workspace.hidden = true;
  accountEmail.textContent = '';
  recoveryEmail.textContent = '';
  recoveryStatus.textContent = '';
  recoveryForm.reset();
  setReport('');
  signIn.hidden = false;
}

async function loadReport() {
  if (reportRoute) {
    setReport('Loading report…');
    try {
      const response = await request(reportRoute);
      if (response?.ok) {
        const { title, body } = await response.json();
        setReport(title, body);
        return;
      }
    } catch {
      // A failed request never supplies text, markup, or a destination.
    }
  }
  setReport('Report unavailable');
}

async function loadWorkspace() {
  const response = await request('/api/account');
  if (!response) return;
  if (response.status === 401) return showSignIn();
  if (!response.ok) {
    workspaceStatus.textContent = 'Account unavailable';
    return;
  }
  const { email, recoveryEmail: contact } = await response.json();
  accountEmail.textContent = email;
  recoveryEmail.textContent = contact;
  signIn.hidden = true;
  workspace.hidden = false;
  await loadReport();
}

async function request(path, options) {
  const response = await fetch(path, options);
  if (response.status === 431) {
    workspaceStatus.textContent = 'Request rejected: cookie header too large. Clear site data or use a fresh browser profile.';
    return;
  }
  return response;
}

function post(path, body) {
  return request(path, body === undefined ? { method: 'POST' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let busy = false;
async function run(action) {
  if (busy) return;
  busy = loginSubmit.disabled = recoverySubmit.disabled = logout.disabled = true;
  workspaceStatus.textContent = '';
  try {
    await action();
  } catch {
    workspaceStatus.textContent = 'Request failed. Try again.';
  } finally {
    busy = loginSubmit.disabled = recoverySubmit.disabled = logout.disabled = false;
  }
}

loginForm.addEventListener('submit', event => {
  event.preventDefault();
  void run(async () => {
    const pending = post('/api/login', { email: loginEmail.value, password: loginPassword.value });
    loginPassword.value = '';
    const response = await pending;
    if (!response) return;
    if (response.ok) await loadWorkspace();
    else workspaceStatus.textContent = response.status === 401 ? 'Sign-in details incorrect' : 'Sign-in rejected';
  });
});

recoveryForm.addEventListener('submit', event => {
  event.preventDefault();
  void run(async () => {
    recoveryStatus.textContent = '';
    const pending = post('/api/account/recovery', {
      recoveryEmail: newRecoveryEmail.value,
      password: recoveryPassword.value,
    });
    recoveryPassword.value = '';
    const response = await pending;
    if (!response) return;
    if (response.status === 401) return showSignIn();
    if (response.ok) {
      const { recoveryEmail: contact } = await response.json();
      recoveryEmail.textContent = contact;
      recoveryForm.reset();
      recoveryStatus.textContent = 'Recovery contact updated';
    } else {
      const wrongPassword = response.status === 403 && (await response.json()).error === 'password_incorrect';
      recoveryStatus.textContent = wrongPassword ? 'Password incorrect' : 'Recovery contact not updated';
    }
  });
});

logout.addEventListener('click', () => {
  void run(async () => {
    const response = await post('/api/logout');
    if (!response) return;
    if (response.ok || response.status === 401) showSignIn();
    else workspaceStatus.textContent = 'Sign-out rejected';
  });
});

void run(loadWorkspace);
