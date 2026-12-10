import { addLog, resolvePath } from './lab.js';

const template = document.querySelector('#template');
const load = document.querySelector('#load');
const status = document.querySelector('#status');
const preview = document.querySelector('#preview');
const log = document.querySelector('#log');

load.addEventListener('click', loadTemplate);
template.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadTemplate();
});

async function loadTemplate() {
  const name = template.value.trim();
  if (!name) return;
  const attempted = `/api/templates/${name}`;
  const resolved = resolvePath(attempted);
  load.disabled = true;
  status.textContent = 'Loading…';
  try {
    const response = await fetch(attempted);
    if (!response.ok) {
      addLog(log, attempted, resolved, `HTTP ${response.status}`, false);
      status.textContent = `Template unavailable (HTTP ${response.status})`;
      preview.replaceChildren();
      return;
    }
    preview.innerHTML = await response.text();
    addLog(log, attempted, resolved, `HTTP ${response.status}`, true);
    status.textContent = 'Template rendered.';
  } catch {
    status.textContent = 'Request failed.';
  } finally {
    load.disabled = false;
  }
}
