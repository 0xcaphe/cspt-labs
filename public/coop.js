const channel = document.querySelector('#channel');
const openHelp = document.querySelector('#open-help');
const status = document.querySelector('#coop-status');

openHelp.addEventListener('click', openWindow);
channel.addEventListener('keydown', event => {
  if (event.key === 'Enter') openWindow();
});

function openWindow() {
  const name = channel.value.trim();
  if (!name) return;
  const url = new URL(`/help/${name}`, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/help/')) {
    status.textContent = 'Rejected: the help URL must stay under /help/.';
    return;
  }
  window.open(url.href, 'chainlab-help', 'popup,width=480,height=360');
}
