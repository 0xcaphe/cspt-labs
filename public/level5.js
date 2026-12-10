import { addLog } from './lab.js';

const cards = new Map([
  ['standard', '/api/v2/cards/standard'],
  ['promo', '/api/v2/cards/promo'],
]);

const card = document.querySelector('#card');
const load = document.querySelector('#load');
const status = document.querySelector('#status');
const preview = document.querySelector('#preview');
const log = document.querySelector('#log');

load.addEventListener('click', loadCard);
card.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadCard();
});

async function loadCard() {
  const name = card.value.trim();
  const path = cards.get(name);
  if (!path) {
    addLog(log, `input: ${name}`, '—', 'blocked by allowlist', false);
    status.textContent = 'Unknown card. Nothing was requested.';
    preview.replaceChildren();
    return;
  }
  load.disabled = true;
  status.textContent = 'Loading…';
  try {
    const response = await fetch(path);
    if (!response.ok) {
      addLog(log, path, path, `HTTP ${response.status}`, false);
      status.textContent = `Card unavailable (HTTP ${response.status})`;
      return;
    }
    const { title, body } = await response.json();
    addLog(log, path, path, `HTTP ${response.status}`, true);
    status.textContent = 'Card loaded as text.';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const text = document.createElement('p');
    text.textContent = body;
    preview.replaceChildren(heading, text);
  } catch {
    status.textContent = 'Request failed.';
  } finally {
    load.disabled = false;
  }
}
