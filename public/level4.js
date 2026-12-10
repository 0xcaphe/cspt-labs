import { addLog, resolvePath } from './lab.js';

const loginCard = document.querySelector('#login-card');
const tool = document.querySelector('#tool');
const loginForm = document.querySelector('#login-form');
const loginStatus = document.querySelector('#login-status');
const accountLine = document.querySelector('#account-line');
const refreshAccountButton = document.querySelector('#refresh-account');
const card = document.querySelector('#card');
const loadCardButton = document.querySelector('#load-card');
const status = document.querySelector('#status');
const preview = document.querySelector('#preview');
const log = document.querySelector('#log');

async function refreshAccount() {
  const response = await fetch('/api/account');
  if (!response.ok) {
    loginCard.hidden = false;
    tool.hidden = true;
    return;
  }
  const { username, recoveryEmail } = await response.json();
  accountLine.textContent = `Signed in as ${username} · recovery contact: ${recoveryEmail}`;
  loginCard.hidden = true;
  tool.hidden = false;
}

loginForm.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: document.querySelector('#username').value,
        password: document.querySelector('#password').value,
      }),
    });
    if (!response.ok) {
      loginStatus.textContent = 'Sign-in failed';
      return;
    }
    loginStatus.textContent = '';
    await refreshAccount();
  })();
});

refreshAccountButton.addEventListener('click', () => void refreshAccount());
loadCardButton.addEventListener('click', loadCard);
card.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadCard();
});

async function loadCard() {
  const name = card.value.trim();
  if (!name) return;
  const attempted = `/api/cards/${name}`;
  const resolved = resolvePath(attempted);
  loadCardButton.disabled = true;
  status.textContent = 'Loading…';
  try {
    const response = await fetch(attempted);
    if (!response.ok) {
      addLog(log, attempted, resolved, `HTTP ${response.status}`, false);
      status.textContent = `Card unavailable (HTTP ${response.status})`;
      preview.replaceChildren();
      return;
    }
    preview.innerHTML = await response.text();
    addLog(log, attempted, resolved, `HTTP ${response.status}`, true);
    status.textContent = 'Card rendered.';
  } catch {
    status.textContent = 'Request failed.';
  } finally {
    loadCardButton.disabled = false;
  }
}

void refreshAccount();
