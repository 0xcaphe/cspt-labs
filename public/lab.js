export function resolvePath(attempted) {
  const url = new URL(attempted, location.origin);
  return url.pathname + url.search;
}

export function addLog(list, attempt, resolved, outcome, ok) {
  const item = document.createElement('li');
  item.className = ok ? 'ok' : 'bad';
  item.textContent = `${attempt} → ${resolved} · ${outcome}`;
  list.prepend(item);
}
