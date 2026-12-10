const check = document.querySelector('#coop-check');
check.textContent = window.opener === null
  ? 'window.opener is null — COOP isolated this window.'
  : 'window.opener is available — this window is NOT isolated.';
