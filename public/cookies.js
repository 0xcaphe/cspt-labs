const defended = document.body.dataset.mode === 'defended';
const prefix = defended ? '/api/cookie-e' : '/api/cookie';

const form = document.querySelector('#cookie-form');
const username = document.querySelector('#cookie-username');
const password = document.querySelector('#cookie-password');
const status = document.querySelector('#cookie-status');
const accountLine = document.querySelector('#account-line');
const reset = document.querySelector('#reset');
const siblingLink = document.querySelector('#sibling-link');

async function refreshAccount() {
  const response = await fetch(`${prefix}/account`);
  if (!response.ok) {
    accountLine.textContent = 'Not signed in.';
    return;
  }
  const { username: name, cookieName } = await response.json();
  accountLine.textContent = `Signed in as ${name} · session cookie: ${cookieName}`;
}

form.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    const response = await fetch(`${prefix}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.value, password: password.value }),
    });
    if (!response.ok) {
      status.textContent = 'Sign-in failed';
      return;
    }
    status.textContent = defended
      ? 'Signed in. The server generated a fresh session ID and issued __Host-lab_sid.'
      : 'Signed in. Check the sibling app to see which session it believes you have.';
    await refreshAccount();
  })();
});

reset.addEventListener('click', () => {
  void (async () => {
    const response = await fetch('/api/cookie/reset', { method: 'POST' });
    status.textContent = response.ok
      ? 'Session state reset. Plant the cookie again from the sibling app, then sign in.'
      : 'Reset failed';
    accountLine.textContent = '';
  })();
});

fetch('/api/config').then(response => response.json()).then(({ siblingOrigin }) => {
  siblingLink.href = `${siblingOrigin}/`;
});

void refreshAccount();
