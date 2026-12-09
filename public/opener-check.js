const status = document.getElementById('opener-status');
status.textContent = window.opener === null ? 'Opener isolated' : 'Opener connected';
