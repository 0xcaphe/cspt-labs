(() => {
  const form = document.querySelector('#login-form');
  const status = document.querySelector('#login-status');
  const version = document.querySelector('#version');
  const versionNotes = document.querySelector('#version-notes');
  const notes = {
    1: 'Original deployment: legacy workspace routes, path-based widget scripts, session-only tokens.',
    2: 'Fix: legacy workspace document routes now enforce the session workspace.',
    3: 'Fix: widget scripts are allowlisted and legacy JSONP is disabled; share redirects are validated and previews use noopener; recovery and token changes require the current password.',
  };
  const updateNotes = () => {
    versionNotes.textContent = notes[version.value];
  };
  version.addEventListener('change', updateNotes);
  updateNotes();

  form.addEventListener('submit', event => {
    event.preventDefault();
    void (async () => {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: document.querySelector('#username').value,
          password: document.querySelector('#password').value,
          version: Number(version.value),
        }),
      });
      if (!response.ok) {
        status.textContent = 'Sign-in failed';
        return;
      }
      location.href = '/';
    })();
  });
})();
