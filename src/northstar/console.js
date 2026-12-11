import { json, page, asset, api } from '../http.js';
import { GUIDE } from './guide.js';
import { lab, labKey, setStage, verify, CHAINS, COOKIE_CHAINS, NS_PARENT, PUBLIC_PORTS } from './state.js';
import { northstarItem, trackHint, trackWalkthrough, trackSolved } from '../tracker.js';

function statePayload() {
  const key = labKey();
  const chain = GUIDE[lab.focus];
  const stage = chain.stages[lab.focus === 'boss' ? 0 : lab.stage];
  const hintsUnlocked = lab.hints.get(key) ?? 0;
  return {
    focus: lab.focus,
    stage: lab.stage,
    stageSetAt: lab.stageSetAt,
    trackerItem: northstarItem(lab.focus, lab.stage),
    parent: NS_PARENT,
    cookieChains: COOKIE_CHAINS,
    chains: [
      ...CHAINS.map((id) => ({ id, title: GUIDE[id].title, stages: 4 })),
      { id: 'boss', title: GUIDE.boss.title, stages: 1 },
    ],
    ports: PUBLIC_PORTS,
    guide: {
      title: chain.title,
      objective: stage.objective,
      release: stage.release,
      setup: stage.setup,
      realWorld: chain.realWorld,
      hintsUnlocked,
      totalHints: stage.hints.length,
      hints: stage.hints.slice(0, hintsUnlocked),
      walkthrough: lab.walkthroughs.has(key) ? stage.walkthrough : null,
    },
    solved: [...lab.solved].map(([k, flag]) => ({ key: k, flag })),
  };
}

export const consoleRoutes = [
  ['GET /northstar', page('northstar/console.html')],
  ['GET /assets/northstar-console.js', asset('northstar/console.js', 'text/javascript')],
  ['GET /api/northstar/state', (_req, res) => json(res, 200, statePayload())],
  ['POST /api/northstar/stage', api((_req, res, _session, input) => {
    if (!setStage(input.focus, input.stage)) {
      json(res, 400, { error: 'invalid_stage' });
      return;
    }
    json(res, 200, statePayload());
  }, { body: true })],
  ['POST /api/northstar/hints', api((req, res) => {
    const key = labKey();
    lab.hints.set(key, Math.min(3, (lab.hints.get(key) ?? 0) + 1));
    trackHint(req, northstarItem(lab.focus, lab.stage), lab.hints.get(key));
    json(res, 200, statePayload());
  })],
  ['POST /api/northstar/walkthrough', api((req, res) => {
    lab.walkthroughs.add(labKey());
    trackWalkthrough(req, northstarItem(lab.focus, lab.stage));
    json(res, 200, statePayload());
  })],
  ['GET /api/northstar/verify', (req, res) => {
    const result = verify();
    if (result.solved) trackSolved(req, northstarItem(lab.focus, lab.stage), result.flag);
    json(res, 200, result);
  }],
];
