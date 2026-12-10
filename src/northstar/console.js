import { json, page, asset, api } from '../http.js';
import { GUIDE } from './guide.js';
import { lab, labKey, setStage, verify, CHAINS, PUBLIC_PORTS } from './state.js';

function statePayload() {
  const key = labKey();
  const chain = GUIDE[lab.focus];
  const stage = chain.stages[lab.focus === 'boss' ? 0 : lab.stage];
  const hintsUnlocked = lab.hints.get(key) ?? 0;
  return {
    focus: lab.focus,
    stage: lab.stage,
    stageSetAt: lab.stageSetAt,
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
  ['POST /api/northstar/hints', api((_req, res) => {
    const key = labKey();
    lab.hints.set(key, Math.min(3, (lab.hints.get(key) ?? 0) + 1));
    json(res, 200, statePayload());
  })],
  ['POST /api/northstar/walkthrough', api((_req, res) => {
    lab.walkthroughs.add(labKey());
    json(res, 200, statePayload());
  })],
  ['GET /api/northstar/verify', (_req, res) => json(res, 200, verify())],
];
