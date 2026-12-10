export async function refreshSession({ loginCard, tool, accountLine }, onReady) {
  const response = await fetch('/api/account');
  if (!response.ok) {
    loginCard.hidden = false;
    tool.hidden = true;
    return null;
  }
  const { username, recoveryEmail } = await response.json();
  loginCard.hidden = true;
  tool.hidden = false;
  accountLine.textContent = recoveryEmail === undefined
    ? `Signed in as ${username}`
    : `Signed in as ${username} · recovery contact: ${recoveryEmail}`;
  if (onReady) onReady();
  return { username, recoveryEmail };
}

export function bindLogin({ loginForm, loginStatus, username, password }, onSignedIn) {
  loginForm.addEventListener('submit', event => {
    event.preventDefault();
    void (async () => {
      // A clean session keeps a cookie-lab path shadow from overriding this login.
      await fetch('/api/cookie/reset', { method: 'POST' });
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.value, password: password.value }),
      });
      if (!response.ok) {
        loginStatus.textContent = 'Sign-in failed';
        return;
      }
      loginStatus.textContent = '';
      await onSignedIn();
    })();
  });
}
