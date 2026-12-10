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

// Real viewers accept deep links; this also gives URL-source scanners
// (like Gecko) a source to match against the request path.
const deepLink = new URLSearchParams(location.search).get('doc');
if (deepLink) {
  doc.value = deepLink;
  void loadDoc();
}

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
    if (!response.ok) {
      addLog(log, attempted, resolved, `HTTP ${response.status}`, false);
      status.textContent = `No document (HTTP ${response.status})`;
      return;
    }
    const data = await response.json();
    addLog(log, attempted, resolved, `HTTP ${response.status}`, true);
    if (data.trainingFlag) {
      const count = Array.isArray(data.entries) ? data.entries.length : 0;
      output.textContent = `${data.trainingFlag}\nAudit ${data.auditId} · ${count} entries · actor ${data.actor}`;
      status.textContent = 'Internal audit API reached — level complete.';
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
