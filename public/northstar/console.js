(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  let state = null;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Renders `code` spans as <code> elements; everything else is text.
  function rich(text) {
    const frag = document.createDocumentFragment();
    String(text).split(/(`[^`]+`)/).forEach((part) => {
      if (/^`[^`]+`$/.test(part)) frag.append(el('code', part.slice(1, -1)));
      else if (part) frag.append(document.createTextNode(part));
    });
    return frag;
  }

  // Tracking can be paused per browser from the tracker page.
  const trackingOff = localStorage.getItem('chainlab.tracking') === 'off';

  async function call(method, path, body) {
    const headers = body ? { 'Content-Type': 'application/json' } : {};
    if (trackingOff) headers['X-Practice-Tracker'] = 'off';
    const response = await fetch(path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
    return data;
  }

  function stageKeys() {
    const keys = [];
    for (const chain of state.chains) {
      for (let s = 0; s < chain.stages; s += 1) keys.push(`${chain.id}:${s}`);
    }
    return keys;
  }

  function render(next) {
    state = next;
    const chainSelect = $('#chain-select');
    if (!chainSelect.options.length) {
      for (const chain of state.chains) chainSelect.append(new Option(chain.title, chain.id));
    }
    chainSelect.value = state.focus;
    $('#stage-select').value = String(state.stage);
    $('#stage-select').disabled = state.focus === 'boss';

    const g = state.guide;
    $('#guide-title').textContent = `${g.title} — ${state.focus === 'boss' ? 'Boss' : `S${state.stage}`}`;
    $('#objective').replaceChildren(rich(g.objective));
    $('#release').replaceChildren(rich(g.release));
    $('#setup').replaceChildren(rich(g.setup));
    $('#real-world').replaceChildren(rich(g.realWorld));

    $('#hint-list').replaceChildren(...g.hints.map((h) => {
      const li = el('li');
      li.append(rich(h));
      return li;
    }));
    $('#unlock-hint').textContent = `Unlock hint (${g.hintsUnlocked}/${g.totalHints})`;
    $('#unlock-hint').disabled = g.hintsUnlocked >= g.totalHints;

    const walk = $('#walkthrough');
    if (g.walkthrough) {
      const steps = el('ol');
      steps.append(...g.walkthrough.steps.map((s) => {
        const li = el('li');
        li.append(rich(s));
        return li;
      }));
      const root = el('p');
      root.append(el('strong', 'Root cause. '), rich(g.walkthrough.rootCause));
      const fix = el('p');
      fix.append(el('strong', 'Fix. '), rich(g.walkthrough.fix));
      walk.replaceChildren(el('h3', 'Walkthrough'), steps, el('h3', 'Payload'), el('pre', g.walkthrough.payload, 'code'), root, fix);
      walk.hidden = false;
      $('#show-walkthrough').disabled = true;
    } else {
      walk.replaceChildren();
      walk.hidden = true;
      $('#show-walkthrough').disabled = false;
    }
    $('#log-session').href = `/tracker?item=${encodeURIComponent(state.trackerItem)}`;

    // Cookie chains need the sibling hostnames; the other chains work on any host.
    const cookieChain = state.cookieChains.includes(state.focus);
    const local = location.hostname;
    const at = (sub) => (cookieChain ? `${sub}.${state.parent}` : local);
    const links = [
      ['Admin', `http://${at('admin')}:${state.ports.admin}/admin`],
      ['Storefront', `http://${at('acme')}:${state.ports.store}/`],
      ...(cookieChain ? [['Theme preview', `http://preview.${state.parent}:${state.ports.preview}/mallory-goods/`]] : []),
      ['Exploit server', `http://${local}:${state.ports.exploit}/`],
      ['Partner ID', `http://${local}:${state.ports.idp}/`],
    ];
    $('#links').replaceChildren(...links.map(([label, href]) => {
      const a = el('a', label, 'chip');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener';
      return a;
    }));

    const solved = new Map(state.solved.map((s) => [s.key, s.flag]));
    const head = el('tr');
    head.append(el('th', 'Stage'), el('th', 'Flag'));
    const rows = stageKeys().map((key) => {
      const tr = el('tr');
      const flag = solved.get(key);
      const cell = el('td');
      if (flag) cell.append(el('span', flag, 'flag-chip'));
      else cell.append(el('span', '—', 'muted'));
      tr.append(el('td', key === 'boss:0' ? 'boss' : key.replace(':', ' · S')), cell);
      return tr;
    });
    $('#progress').replaceChildren(head, ...rows);
  }

  async function refresh() {
    render(await call('GET', '/api/northstar/state'));
  }

  $('#start-stage').addEventListener('click', async () => {
    const focus = $('#chain-select').value;
    const stage = Number($('#stage-select').value);
    try {
      render(await call('POST', '/api/northstar/stage', { focus, stage }));
      $('#stage-status').textContent = `Started ${focus === 'boss' ? 'boss' : `${focus} S${stage}`}. The world was reset.`;
      $('#verify-result').textContent = '';
    } catch (error) {
      $('#stage-status').textContent = `Could not start stage: ${error.message}`;
    }
  });

  $('#chain-select').addEventListener('change', () => {
    $('#stage-select').disabled = $('#chain-select').value === 'boss';
  });

  $('#unlock-hint').addEventListener('click', async () => {
    render(await call('POST', '/api/northstar/hints'));
  });

  $('#show-walkthrough').addEventListener('click', async () => {
    if (state.guide.hintsUnlocked < state.guide.totalHints
      && !confirm('You have not unlocked every hint yet. Show the full walkthrough anyway?')) return;
    render(await call('POST', '/api/northstar/walkthrough'));
  });

  function showResult(result) {
    const target = $('#verify-result');
    if (result.solved) {
      target.replaceChildren(
        document.createTextNode(`Takeover confirmed (${result.username} via ${result.via}). `),
        el('span', result.flag, 'flag-chip'),
        document.createTextNode(trackingOff ? ' Tracking is paused in this browser.' : ' Saved to your tracker.'),
      );
    } else {
      target.textContent = 'No takeover observed since this stage started.';
    }
  }

  // Watch the current attempt: a stage restarted after an earlier solve is watched again.
  let confirmedFor = null;

  $('#verify').addEventListener('click', async () => {
    const result = await call('GET', '/api/northstar/verify');
    if (result.solved) confirmedFor = state.stageSetAt;
    showResult(result);
    await refresh();
  });

  // Check for the takeover in the background so you see it as soon as it happens.
  setInterval(async () => {
    if (!state || document.hidden) return;
    // Pick up a stage started from another tab without clobbering this page's selects.
    const latest = await call('GET', '/api/northstar/state');
    if (latest.stageSetAt !== state.stageSetAt) render(latest);
    if (confirmedFor === state.stageSetAt) {
      $('#watch-status').textContent = 'Stage complete.';
      return;
    }
    $('#watch-status').textContent = 'Watching for a takeover (checks every 4 seconds)…';
    const result = await call('GET', '/api/northstar/verify');
    if (result.solved) {
      confirmedFor = state.stageSetAt;
      showResult(result);
      await refresh();
      $('#watch-status').textContent = 'Stage complete.';
    }
  }, 4000);

  refresh();
})();
