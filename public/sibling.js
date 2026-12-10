const plant = document.querySelector('#plant');
const check = document.querySelector('#check');
const plantStatus = document.querySelector('#plant-status');
const checkResult = document.querySelector('#check-result');
const back = document.querySelector('#back');

plant.addEventListener('click', () => {
  document.cookie = 'lab_session=attacker-fixed-0001; Path=/api/; SameSite=Lax';
  plantStatus.textContent = 'Planted lab_session=attacker-fixed-0001 with Path=/api/. It is sent to every /api/ route on this host, on any port.';
});

check.addEventListener('click', () => {
  void (async () => {
    const response = await fetch('/api/session-check');
    const data = await response.json();
    const identity = data.authenticated ? `authenticated as ${data.username}` : 'not authenticated';
    checkResult.textContent = `session ${data.sessionId ?? '(none)'} → ${identity}${data.flag ? ` — ${data.flag}` : ''}`;
  })();
});

fetch('/api/config').then(response => response.json()).then(({ mainOrigin }) => {
  back.href = `${mainOrigin}/cookies`;
});
