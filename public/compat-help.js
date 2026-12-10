const check = document.querySelector('#coop-check');
const tokenLine = document.querySelector('#stolen-token');
const openerWindow = window.opener;

if (!openerWindow) {
  check.textContent = 'No opener — this window is isolated.';
} else {
  let token = '(token unavailable)';
  try {
    token = openerWindow.document.getElementById('support-token').textContent;
  } catch {
    token = '(blocked by the browser)';
  }
  check.textContent = 'window.opener is available — this help window is not isolated.';
  tokenLine.textContent = `Opener token: ${token} · Flag: LAB{cspt-coop-opener}`;
  try {
    const status = openerWindow.document.getElementById('coop-status');
    if (status) {
      status.textContent = `COOP bypassed — the help window read this window. Token: ${token} · Flag: LAB{cspt-coop-opener}`;
    }
  } catch {
    // If the opener cannot be reached, the isolation worked.
  }
}
