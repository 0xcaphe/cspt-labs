// Shared level guide: objective, up to three progressive hints, then the walkthrough.
// Guide text is rendered with textContent only; `backtick` spans become <code> elements.
(() => {
  const panel = document.querySelector('#guide[data-level]');
  if (!panel) return;
  const level = panel.dataset.level;
  const base = `/api/guide/${encodeURIComponent(level)}`;

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'text') node.textContent = value;
      else if (key === 'className') node.className = value;
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  }

  function rich(tag, text, props) {
    const node = el(tag, props);
    String(text).split('`').forEach((part, index) => {
      if (!part) return;
      node.append(index % 2 ? el('code', { text: part }) : document.createTextNode(part));
    });
    return node;
  }

  const objective = el('p', { className: 'guide-objective' });
  const gecko = el('p', { className: 'guide-gecko muted', id: 'guide-gecko' });
  const hintList = el('ol', { className: 'hint-list', id: 'hint-list' });
  const hintEmpty = el('p', { className: 'muted', text: 'No hints unlocked yet. Each hint is more specific than the last.' });
  const unlockButton = el('button', { id: 'unlock-hint', type: 'button' });
  const walkthroughButton = el('button', { id: 'show-walkthrough', type: 'button', className: 'secondary', text: 'Show walkthrough' });
  const walkthrough = el('div', { className: 'walkthrough', id: 'walkthrough' });
  const status = el('p', { className: 'status guide-status', role: 'status' });
  walkthrough.hidden = true;
  unlockButton.textContent = 'Unlock hint';
  unlockButton.disabled = true;
  walkthroughButton.disabled = true;

  // Completion: submit the flag (or let the widget spot it on the page), or
  // confirm the defense held on levels without a flag.
  const trackingOff = localStorage.getItem('chainlab.tracking') === 'off';
  const solvedLine = el('p', { className: 'guide-solved', id: 'guide-solved', role: 'status' });
  const flagInput = el('input', { id: 'flag-input', placeholder: 'LAB{…}', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Flag' });
  const flagSubmit = el('button', { id: 'flag-submit', type: 'submit', text: 'Submit flag' });
  const flagForm = el('form', { className: 'guide-flag' }, [flagInput, flagSubmit]);
  const confirmButton = el('button', { id: 'confirm-defense', type: 'button', className: 'secondary', text: 'Mark defense confirmed' });
  const completion = el('div', { className: 'guide-completion' }, [solvedLine, flagForm, confirmButton]);
  solvedLine.hidden = true;
  flagForm.hidden = true;
  confirmButton.hidden = true;

  panel.replaceChildren(
    el('div', { className: 'guide-head' }, [
      el('h2', { text: 'Guide' }),
      el('span', { className: 'chip', text: 'Hints → walkthrough' }),
    ]),
    objective,
    gecko,
    completion,
    hintList,
    hintEmpty,
    el('div', { className: 'guide-actions' }, [
      unlockButton,
      walkthroughButton,
      el('a', { className: 'chip', href: `/tracker?item=${encodeURIComponent(level)}`, text: 'Log a session' }),
    ]),
    status,
    walkthrough,
  );

  function renderWalkthrough(data) {
    const children = [el('h3', { text: 'Walkthrough' })];
    if (data.steps.length) children.push(el('ol', {}, data.steps.map(step => rich('li', step))));
    if (data.payload) {
      const payload = el('pre', { className: 'code', text: data.payload });
      const copy = el('button', { type: 'button', className: 'secondary small', text: 'Copy payload' });
      copy.addEventListener('click', () => {
        navigator.clipboard?.writeText(data.payload).then(
          () => { copy.textContent = 'Copied'; },
          () => { copy.textContent = 'Copy failed — select the text'; },
        );
      });
      children.push(el('h4', { text: 'Payload' }), payload, el('div', { className: 'guide-actions' }, [copy]));
    }
    children.push(el('h4', { text: 'Root cause' }), rich('p', data.rootCause));
    children.push(el('h4', { text: 'Fix' }), rich('p', data.fix));
    walkthrough.replaceChildren(...children);
    walkthrough.hidden = false;
  }

  let state;
  function render(next) {
    state = next;
    objective.replaceChildren(el('strong', { text: 'Objective: ' }), rich('span', state.objective));
    gecko.hidden = !state.gecko;
    if (state.gecko) gecko.replaceChildren(el('strong', { text: 'Gecko: ' }), rich('span', state.gecko));
    hintList.replaceChildren(...state.hints.map(hint => rich('li', hint)));
    hintEmpty.hidden = state.hints.length > 0;
    unlockButton.textContent = state.hintsUnlocked >= state.totalHints
      ? `All hints unlocked (${state.hintsUnlocked}/${state.totalHints})`
      : `Unlock hint (${state.hintsUnlocked}/${state.totalHints})`;
    unlockButton.disabled = state.hintsUnlocked >= state.totalHints;
    walkthroughButton.hidden = Boolean(state.walkthrough);
    walkthroughButton.disabled = false;
    if (state.walkthrough) renderWalkthrough(state.walkthrough);
    else walkthrough.hidden = true;

    solvedLine.hidden = !state.solved;
    if (state.solved) {
      const saved = trackingOff ? 'tracking is paused in this browser' : 'saved to your tracker';
      solvedLine.replaceChildren(
        el('span', { className: 'flag-chip', text: state.flag ?? 'Defense confirmed' }),
        el('span', { text: ` Level complete — ${saved}.` }),
      );
    }
    flagForm.hidden = state.solved || state.completion !== 'flag';
    confirmButton.hidden = state.solved || state.completion !== 'confirm';
  }

  async function call(path, method = 'GET', body) {
    status.textContent = '';
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (trackingOff && method !== 'GET') headers['X-Practice-Tracker'] = 'off';
    try {
      const response = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      render(data);
      return data;
    } catch (error) {
      status.textContent = `Guide unavailable: ${error.message}`;
      return null;
    }
  }

  async function submitFlag(flag, { auto = false } = {}) {
    const result = await call(`${base}/submit`, 'POST', { flag });
    if (!result) return;
    if (result.correct) {
      status.textContent = auto ? 'Flag detected on the page — level complete.' : 'Correct flag — level complete.';
      solvedLine.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (!auto) {
      status.textContent = 'That is not the flag for this level.';
    }
  }

  flagForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (flagInput.value.trim()) void submitFlag(flagInput.value);
  });
  confirmButton.addEventListener('click', () => {
    if (confirm('Mark this defended level as confirmed? Do it once your attack from the earlier level no longer works here.')) {
      void call(`${base}/complete`, 'POST');
    }
  });

  // Watch the page (outside this panel) for a flag the exploit revealed.
  const tried = new Set();
  function scanForFlag() {
    if (!state || state.solved || state.completion !== 'flag') return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: node => (panel.contains(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const [flag] of node.data.matchAll(/LAB\{[a-z0-9-]+\}/g)) {
        if (tried.has(flag)) continue;
        tried.add(flag);
        void submitFlag(flag, { auto: true });
        return;
      }
    }
  }
  let scanTimer = null;
  new MutationObserver(() => {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanForFlag, 250);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  unlockButton.addEventListener('click', () => { void call(`${base}/hints`, 'POST'); });
  walkthroughButton.addEventListener('click', () => {
    const remaining = state ? state.totalHints - state.hintsUnlocked : 0;
    if (remaining > 0 && !confirm(`You have ${remaining} hint${remaining === 1 ? '' : 's'} left to unlock. Show the full walkthrough anyway?`)) return;
    void call(`${base}/walkthrough`, 'POST');
  });

  void call(base).then(scanForFlag);
})();
