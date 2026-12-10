import { addLog } from './lab.js';

const doc = document.querySelector('#doc');
const load = document.querySelector('#load');
const status = document.querySelector('#status');
const preview = document.querySelector('#preview');
const log = document.querySelector('#log');

load.addEventListener('click', loadDocument);
doc.addEventListener('keydown', event => {
  if (event.key === 'Enter') loadDocument();
});

async function loadDocument() {
  const name = doc.value.trim();
  if (!name) return;
  const url = new URL(`/api/docs/${name}`, location.origin);
  const resolved = url.pathname + url.search;
  load.disabled = true;
  status.textContent = 'Loading…';
  preview.replaceChildren();
  try {
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/docs/')) {
      addLog(log, url.href, resolved, 'rejected by the client path check', false);
      status.textContent = 'Rejected: the document path must stay under /api/docs/.';
      return;
    }
    const response = await fetch(url);
    const finalUrl = response.url;
    addLog(
      log,
      url.href,
      resolved,
      `HTTP ${response.status}${response.redirected ? ` · redirected to ${finalUrl}` : ''}`,
      response.ok,
    );
    if (!response.ok) {
      status.textContent = `Document unavailable (HTTP ${response.status})`;
      return;
    }
    preview.innerHTML = await response.text();
    status.textContent = response.redirected ? 'Response followed a redirect — rendered.' : 'Document rendered.';
  } catch {
    status.textContent = 'Request failed.';
  } finally {
    load.disabled = false;
  }
}
