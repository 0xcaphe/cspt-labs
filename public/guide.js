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

  panel.replaceChildren(
    el('div', { className: 'guide-head' }, [
      el('h2', { text: 'Guide' }),
      el('span', { className: 'chip', text: 'Hints → walkthrough' }),
    ]),
    objective,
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
  }

  async function call(path, method = 'GET') {
    status.textContent = '';
    try {
      const response = await fetch(path, { method });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      render(await response.json());
    } catch (error) {
      status.textContent = `Guide unavailable: ${error.message}`;
    }
  }

  unlockButton.addEventListener('click', () => { void call(`${base}/hints`, 'POST'); });
  walkthroughButton.addEventListener('click', () => {
    const remaining = state ? state.totalHints - state.hintsUnlocked : 0;
    if (remaining > 0 && !confirm(`You have ${remaining} hint${remaining === 1 ? '' : 's'} left to unlock. Show the full walkthrough anyway?`)) return;
    void call(`${base}/walkthrough`, 'POST');
  });

  void call(base);
})();
