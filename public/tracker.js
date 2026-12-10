(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const STATUS_LABELS = { todo: 'To do', started: 'Started', solved: 'Solved', reviewed: 'Reviewed' };
  let state = null;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const minutesOf = (item) => item.sessions.reduce((sum, s) => sum + s.minutes, 0);
  const formatMinutes = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
  const day = (at) => new Date(at).toLocaleDateString();

  async function post(path, body) {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
    return data;
  }

  function renderSummary() {
    const s = state.summary;
    const cards = Object.entries(s.tracks).map(([track, t]) => {
      const card = el('div', undefined, 'card stat');
      const bar = el('div', undefined, 'progress-bar');
      const fill = el('span');
      fill.style.width = `${t.total ? Math.round((t.solved / t.total) * 100) : 0}%`;
      bar.append(fill);
      card.append(el('span', track, 'muted'), el('strong', `${t.solved} / ${t.total}`), bar);
      return card;
    });
    const time = el('div', undefined, 'card stat');
    time.append(el('span', 'Time logged', 'muted'), el('strong', formatMinutes(s.totalMinutes)));
    const streak = el('div', undefined, 'card stat');
    streak.append(el('span', 'Streak', 'muted'), el('strong', `${s.streak} day${s.streak === 1 ? '' : 's'}`));
    $('#summary').replaceChildren(...cards, time, streak);

    const max = Math.max(30, ...s.last14.map((d) => d.minutes));
    $('#activity').replaceChildren(...s.last14.map((d) => {
      const col = el('div', undefined, 'activity-day');
      const bar = el('span', undefined, d.active ? 'active' : '');
      bar.style.height = `${Math.max(d.active ? 6 : 2, Math.round((d.minutes / max) * 100))}%`;
      col.title = `${d.day}: ${d.minutes} min`;
      col.append(bar, el('small', d.day.slice(8)));
      return col;
    }));
  }

  function renderLogSelect() {
    const select = $('#log-item');
    const current = select.value || new URLSearchParams(location.search).get('item');
    const groups = new Map();
    for (const item of state.items) {
      if (!groups.has(item.track)) groups.set(item.track, el('optgroup'));
      const group = groups.get(item.track);
      group.label = item.track;
      group.append(new Option(item.title, item.id));
    }
    select.replaceChildren(...groups.values());
    if (current && state.items.some((i) => i.id === current)) select.value = current;
  }

  function statusSelect(item) {
    const select = el('select');
    select.setAttribute('aria-label', `Status of ${item.title}`);
    for (const status of state.statuses) select.append(new Option(STATUS_LABELS[status], status));
    select.value = item.status;
    select.dataset.status = item.status;
    select.addEventListener('change', async () => {
      render(await post('/api/tracker/status', { id: item.id, status: select.value }));
    });
    return select;
  }

  function renderTracks() {
    const tracks = [...new Set(state.items.map((i) => i.track))];
    $('#tracks').replaceChildren(...tracks.map((track) => {
      const section = el('section', undefined, 'card');
      section.append(el('h2', track));
      const table = el('table');
      const head = el('tr');
      for (const h of ['Item', 'Status', 'Hints', 'Walkthrough', 'Time', 'Sessions', 'Flag']) head.append(el('th', h));
      table.append(head);
      for (const item of state.items.filter((i) => i.track === track)) {
        const row = el('tr');
        row.dataset.item = item.id;
        const name = el('td');
        const link = el('a', item.title);
        link.href = item.href;
        name.append(link);
        const status = el('td');
        status.append(statusSelect(item));
        const sessions = el('td');
        if (item.sessions.length) {
          const details = el('details');
          details.append(el('summary', String(item.sessions.length)));
          const list = el('ul', undefined, 'log');
          for (const s of [...item.sessions].reverse()) list.append(el('li', `${day(s.at)} · ${s.minutes} min${s.note ? ` — ${s.note}` : ''}`));
          details.append(list);
          sessions.append(details);
        } else {
          sessions.append(el('span', '—', 'muted'));
        }
        const flag = el('td');
        if (item.flag) flag.append(el('span', item.flag, 'flag-chip'));
        row.append(
          name,
          status,
          el('td', `${item.hintsUsed}/3`),
          el('td', item.walkthrough ? 'Opened' : '—', item.walkthrough ? '' : 'muted'),
          el('td', formatMinutes(minutesOf(item))),
          sessions,
          flag,
        );
        table.append(row);
      }
      section.append(table);
      return section;
    }));
  }

  function render(next) {
    state = next;
    const warning = $('#persist-warning');
    warning.hidden = state.persisted;
    warning.textContent = state.persisted ? '' : `Progress could not be saved to ${state.file}; it will be lost on restart. Check that the data directory is writable.`;
    renderSummary();
    renderLogSelect();
    renderTracks();
  }

  $('#log-save').addEventListener('click', async () => {
    const minutes = Number($('#log-minutes').value);
    const body = { id: $('#log-item').value, minutes, note: $('#log-note').value };
    if ($('#log-status').value) body.status = $('#log-status').value;
    try {
      render(await post('/api/tracker/log', body));
      $('#log-note').value = '';
      $('#log-status').value = '';
      $('#log-result').textContent = `Logged ${minutes} min.`;
    } catch (error) {
      $('#log-result').textContent = error.message === 'invalid_log'
        ? 'Enter 0–600 minutes, and a note if you log 0 minutes.'
        : `Not saved: ${error.message}`;
    }
  });

  const paused = $('#tracking-paused');
  paused.checked = localStorage.getItem('chainlab.tracking') === 'off';
  paused.addEventListener('change', () => {
    if (paused.checked) localStorage.setItem('chainlab.tracking', 'off');
    else localStorage.removeItem('chainlab.tracking');
  });

  fetch('/api/tracker').then((r) => r.json()).then(render);
})();
