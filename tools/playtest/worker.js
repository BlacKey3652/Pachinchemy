/**
 * Module Web Worker executing headless Pachinchemy playtest tasks off the UI thread.
 */
import { loadCardCatalog } from '../../src/cards/catalog.js';
import { runFull15StageRun, runExploreEvolution, runMatrixScan } from './headless-runner.js';
import { runFullOracleSuite } from './oracles.js';

let catalogPromise = null;
async function ensureCatalog() {
  if (!catalogPromise) {
    catalogPromise = loadCardCatalog(new URL('../../data/cards.json', import.meta.url));
  }
  return catalogPromise;
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  try {
    const catalog = await ensureCatalog();
    if (msg.type === 'run_batch') {
      const { jobs, archetypesConfig, strictMode } = msg;
      const results = [];
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        const res = runFull15StageRun({
          catalog,
          archetype: job.archetype,
          archetypesConfig,
          seed: job.seed,
          strictMode: Boolean(strictMode),
          paramOverrides: job.paramOverrides || msg.paramOverrides || null
        });
        results.push(res);
        self.postMessage({ type: 'progress', workerId: msg.workerId, delta: 1, label: `${job.archetype.name} #${job.seed}` });
      }
      self.postMessage({ type: 'result', workerId: msg.workerId, payload: results });
      return;
    }

    if (msg.type === 'explore') {
      const payload = runExploreEvolution({
        catalog,
        ...msg.params,
        onProgress: (done, total, label) => self.postMessage({ type: 'progress_abs', done, total, label })
      });
      self.postMessage({ type: 'result', payload });
      return;
    }

    if (msg.type === 'matrix') {
      const payload = runMatrixScan({
        catalog,
        ...msg.params,
        onProgress: (done, total, label) => self.postMessage({ type: 'progress_abs', done, total, label })
      });
      self.postMessage({ type: 'result', payload });
      return;
    }

    if (msg.type === 'oracles') {
      const payload = runFullOracleSuite({
        catalog,
        ...msg.params,
        onProgress: (done, total, label) => self.postMessage({ type: 'progress_abs', done, total, label })
      });
      self.postMessage({ type: 'result', payload });
      return;
    }

    throw new Error(`Unknown worker message type: ${msg.type}`);
  } catch (err) {
    self.postMessage({ type: 'error', message: err?.message || String(err), stack: err?.stack || '' });
  }
};
