import { addLog, resolvePath } from './lab.js';

const doc = document.querySelector('#doc');
const load = document.querySelector('#load');
const status = document.querySelector('#status');
const output = document.querySelector('#output');
const log = document.querySelector('#log');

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
    if (name.includes('..')) {
      addLog(log, attempted, resolved, 'blocked by input filter', false);
      status.textContent = 'Blocked: the filter rejected the value.';
      return;
    }
    const response = await fetch(attempted);
    if (!response.ok) {
      addLog(log, attempted, resolved, `HTTP ${response.status}`, false);
      status.textContent = `No document (HTTP ${response.status})`;
      return;
    }
    const data = await response.json();
    addLog(log, attempted, resolved, `HTTP ${response.status}`, true);
    if (data.diagnostics) {
      output.textContent = data.diagnostics;
      status.textContent = 'Filter bypassed and internal API reached — level complete.';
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
