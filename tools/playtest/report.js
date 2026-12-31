/**
 * Report aggregator and compact AI-ready summary formatters for Pachinchemy Playtest Lab.
 * Pure ES module: zero DOM dependencies.
 */
import { TUNING } from '../../src/rules/tuning.js';

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function dedupeAnomalies(rawList) {
  const map = new Map();
  for (const a of rawList || []) {
    const key = `${a.severity}|${a.code}|${a.stageCode || ''}|${(a.modKey || '')}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        code: a.code,
        severity: a.severity || 'WARN',
        stageCode: a.stageCode || null,
        modKey: a.modKey || null,
        count: 0,
        samples: []
      };
      map.set(key, entry);
    }
    entry.count += 1;
    if (entry.samples.length < 3) {
      entry.samples.push({
        seed: a.seed ?? null,
        archetypeId: a.archetypeId || null,
        stageCode: a.stageCode || null,
        equippedIds: Array.isArray(a.equippedIds) ? a.equippedIds.slice(0, 5) : [],
        detail: String(a.detail || '').slice(0, 180)
      });
    }
  }
  const sevOrder = { CRITICAL: 0, WARN: 1, INFO: 2 };
  return Array.from(map.values()).sort(
    (a, b) => (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9) || b.count - a.count
  );
}

/**
 * Aggregates Mode 1 full-run results into a unified report object.
 */
export function aggregateArchetypeReport({ runs, catalog, elapsedMs = 0, seedStart = 1000, strictMode = false, paramOverrides = null, label = null }) {
  const byArch = new Map();
  const stageBuckets = Array.from({ length: 15 }, (_, i) => ({
    stageIndex: i,
    stageCode: `${Math.floor(i / 3) + 1}-${(i % 3) + 1}`,
    stageType: i === 14 ? 'boss' : ((i % 3) + 1 === 3 ? 'mid' : 'small'),
    target: TUNING.STAGE_TARGETS[i],
    scores: [],
    sims: [],
    sampleRefs: [],
    clears: 0,
    total: 0,
    retries: 0,
    feverCount: 0,
    highFeverCount: 0,
    waves: []
  }));
  const cardMap = new Map();
  const modMap = new Map();
  const rawAnomalies = [];
  let totalStages = 0;
  let sumP1Score = 0, sumP2Score = 0, sumP3Score = 0, sumP3ScoreFever = 0;
  let sumP1ComboHits = 0, sumMaxP1Combo = 0, p1AnyComboCount = 0;
  let sumP3ComboHits = 0, sumMaxP3Combo = 0, totalFeverStages = 0;

  for (const r of runs) {
    let arch = byArch.get(r.archetypeId);
    if (!arch) {
      arch = {
        id: r.archetypeId,
        name: r.archetypeName || r.archetypeId,
        runs: 0,
        strictWins: 0,
        bossClears: 0,
        totalScoreSum: 0,
        stageClearsSum: 0,
        stagePlayedSum: 0,
        rewindsSum: 0,
        feverSum: 0,
        wavesSum: 0,
        fatalStages: []
      };
      byArch.set(r.archetypeId, arch);
    }
    arch.runs += 1;
    if (r.strictSurvived) arch.strictWins += 1;
    if (r.bossCleared) arch.bossClears += 1;
    arch.totalScoreSum += r.totalScore || 0;
    arch.stageClearsSum += r.clearedCount || 0;
    arch.stagePlayedSum += r.stagesPlayed || 0;
    arch.rewindsSum += r.rewindsUsed || 0;
    if (r.firstFatalStageIndex !== null && r.firstFatalStageIndex !== undefined) {
      arch.fatalStages.push(r.firstFatalStageIndex + 1);
    }

    for (const a of r.anomalies || []) rawAnomalies.push(a);

    // Track stage counts to estimate retries per stage index
    const seenInRun = new Map();
    for (const sr of r.stageResults || []) {
      totalStages += 1;
      sumP1Score += sr.p1Score || 0;
      sumP2Score += sr.p2Score || 0;
      sumP3Score += sr.p3Score || 0;
      sumP1ComboHits += sr.p1ComboHits || 0;
      sumMaxP1Combo += sr.maxP1Combo || 0;
      if ((sr.maxP1Combo || 0) >= 2) p1AnyComboCount += 1;
      if (sr.enteredFever) {
        totalFeverStages += 1;
        sumP3ScoreFever += sr.p3Score || 0;
        sumP3ComboHits += sr.p3ComboHits || 0;
        sumMaxP3Combo += sr.maxP3Combo || 0;
      }
      const idx = sr.stageIndex;
      const prev = seenInRun.get(idx) || 0;
      seenInRun.set(idx, prev + 1);

      const b = stageBuckets[idx];
      if (b) {
        b.total += 1;
        b.scores.push(sr.score || 0);
        b.sims.push(sr.simSeconds || 0);
        b.sampleRefs.push({ seed: r.seed, archetypeId: r.archetypeId, stageCode: sr.stageCode, equippedIds: sr.equippedIds || [], score: sr.score || 0, simSeconds: sr.simSeconds || 0 });
        if (sr.actualCleared) b.clears += 1;
        if (prev > 0) b.retries += 1;
        if (sr.enteredFever) b.feverCount += 1;
        if (sr.highFever) b.highFeverCount += 1;
        if (sr.feverWaves > 0) b.waves.push(sr.feverWaves);
      }
      if (sr.enteredFever) arch.feverSum += 1;
      if (sr.feverWaves > 0) arch.wavesSum += sr.feverWaves;

      if (sr.modKey) {
        let m = modMap.get(sr.modKey);
        if (!m) {
          m = { key: sr.modKey, name: sr.modName || sr.modKey, stageType: sr.stageType, total: 0, clears: 0, anomalyCount: 0 };
          modMap.set(sr.modKey, m);
        }
        m.total += 1;
        if (sr.actualCleared) m.clears += 1;
        m.anomalyCount += (sr.anomalies || []).length;
      }

      const eqUnique = new Set(sr.equippedIds || []);
      for (const id of eqUnique) {
        let c = cardMap.get(id);
        if (!c) {
          const def = catalog?.byId?.get(id);
          c = {
            id,
            name: def?.name || id,
            rarity: def?.rarity || '?',
            catGroup: def?.catGroup || 'card',
            stagesEquipped: 0,
            clears: 0,
            triggerSum: 0,
            zeroTriggerStages: 0
          };
          cardMap.set(id, c);
        }
        const trig = sr.cardTriggers?.[id] || 0;
        c.stagesEquipped += 1;
        if (sr.actualCleared) c.clears += 1;
        c.triggerSum += trig;
        if (trig === 0) c.zeroTriggerStages += 1;
      }
    }
  }

  const archetypeStats = Array.from(byArch.values()).map((a) => ({
    id: a.id,
    name: a.name,
    runs: a.runs,
    strictWinRate: Number((a.strictWins / Math.max(1, a.runs)).toFixed(3)),
    bossClearRate: Number((a.bossClears / Math.max(1, a.runs)).toFixed(3)),
    stagePassRate: Number((a.stageClearsSum / Math.max(1, a.stagePlayedSum)).toFixed(3)),
    avgTotalScore: Math.round(a.totalScoreSum / Math.max(1, a.runs)),
    avgFeverRate: Number((a.feverSum / Math.max(1, a.stagePlayedSum)).toFixed(3)),
    avgWaves: Number((a.wavesSum / Math.max(1, a.feverSum)).toFixed(2)),
    avgRewindsUsed: Number((a.rewindsSum / Math.max(1, a.runs)).toFixed(2)),
    avgFirstFatalStage: a.fatalStages.length ? Number(avg(a.fatalStages).toFixed(1)) : null
  })).sort((a, b) => b.strictWinRate - a.strictWinRate || b.stagePassRate - a.stagePassRate);

  const stageCurve = stageBuckets.map((b) => {
    const sorted = b.scores.slice().sort((x, y) => x - y);
    const p25 = Math.round(percentile(sorted, 0.25));
    const p50 = Math.round(percentile(sorted, 0.5));
    const p90 = Math.round(percentile(sorted, 0.9));
    const passRate = b.total ? Number((b.clears / b.total).toFixed(3)) : null;
    const medianRatio = b.target > 0 ? Number((p50 / b.target).toFixed(2)) : 0;
    let diagnosis = 'OK';
    if (passRate !== null) {
      if (passRate < 0.35) diagnosis = 'BOTTLENECK';
      else if (passRate > 0.92 && medianRatio > 2.2) diagnosis = 'TOO_EASY';
    }
    return {
      stageIndex: b.stageIndex,
      stageCode: b.stageCode,
      stageType: b.stageType,
      target: b.target,
      samples: b.total,
      passRate,
      p25,
      p50,
      p90,
      medianRatio,
      feverRate: b.total ? Number((b.feverCount / b.total).toFixed(3)) : 0,
      highFeverRate: b.feverCount ? Number((b.highFeverCount / b.feverCount).toFixed(3)) : 0,
      avgWaves: b.waves.length ? Number(avg(b.waves).toFixed(2)) : 0,
      retryRate: b.total ? Number((b.retries / b.total).toFixed(3)) : 0,
      diagnosis
    };
  });

  // Include never-equipped implemented slot cards in watchlist
  const cardStats = Array.from(cardMap.values()).map((c) => {
    const avgTriggers = Number((c.triggerSum / Math.max(1, c.stagesEquipped)).toFixed(2));
    const passRate = Number((c.clears / Math.max(1, c.stagesEquipped)).toFixed(3));
    const flags = [];
    if (c.stagesEquipped >= 3 && c.triggerSum === 0) flags.push('ZERO_TRIGGER');
    else if (c.stagesEquipped >= 5 && c.zeroTriggerStages / c.stagesEquipped >= 0.85) flags.push('LOW_TRIGGER');
    if (c.stagesEquipped >= 5 && passRate >= 0.8) flags.push('HIGH_PASS');
    return {
      id: c.id,
      name: c.name,
      rarity: c.rarity,
      catGroup: c.catGroup,
      stagesEquipped: c.stagesEquipped,
      avgTriggersPerStage: avgTriggers,
      passRate,
      flags
    };
  });
  for (const def of catalog?.byKind?.card || []) {
    if (!cardMap.has(def.id)) {
      cardStats.push({
        id: def.id,
        name: def.name,
        rarity: def.rarity,
        catGroup: def.catGroup,
        stagesEquipped: 0,
        avgTriggersPerStage: 0,
        passRate: null,
        flags: ['NEVER_EQUIPPED']
      });
    }
  }
  cardStats.sort((a, b) => b.stagesEquipped - a.stagesEquipped || (b.passRate ?? -1) - (a.passRate ?? -1));

  const modifierStats = Array.from(modMap.values()).map((m) => ({
    key: m.key,
    name: m.name,
    stageType: m.stageType,
    samples: m.total,
    passRate: Number((m.clears / Math.max(1, m.total)).toFixed(3)),
    anomalyCount: m.anomalyCount
  })).sort((a, b) => a.passRate - b.passRate);

  // Statistical Outlier / Exploit Detection across stage buckets
  for (const b of stageBuckets) {
    if (b.sampleRefs.length < 6) continue;
    const sortedScores = b.scores.slice().sort((x, y) => x - y);
    const p50 = percentile(sortedScores, 0.5);
    const scoreThresh = Math.max(8000, p50 * 40);
    const sortedSims = b.sims.slice().sort((x, y) => x - y);
    const medSim = percentile(sortedSims, 0.5);
    const simThresh = Math.max(45, medSim * 5);
    for (const ref of b.sampleRefs) {
      if (ref.score > scoreThresh) {
        rawAnomalies.push({
          code: 'SCORE_OUTLIER_EXPLOIT',
          severity: 'WARN',
          seed: ref.seed,
          archetypeId: ref.archetypeId,
          stageCode: ref.stageCode,
          modKey: null,
          equippedIds: ref.equippedIds,
          detail: `分數異常離群 ${ref.score.toLocaleString()}（中位數 ${Math.round(p50).toLocaleString()}，超過 ${Math.round(scoreThresh).toLocaleString()}）`
        });
      }
      if (ref.simSeconds > simThresh) {
        rawAnomalies.push({
          code: 'DURATION_OUTLIER',
          severity: 'WARN',
          seed: ref.seed,
          archetypeId: ref.archetypeId,
          stageCode: ref.stageCode,
          modKey: null,
          equippedIds: ref.equippedIds,
          detail: `單關模擬時間異常偏長 ${ref.simSeconds.toFixed(1)}s（中位數 ${medSim.toFixed(1)}s）`
        });
      }
    }
  }

  const anomalies = dedupeAnomalies(rawAnomalies);
  const overallStrictWins = runs.filter((r) => r.strictSurvived).length;

  const phaseComboSummary = {
    avgP1Score: Number((sumP1Score / Math.max(1, totalStages)).toFixed(1)),
    avgP2Score: Number((sumP2Score / Math.max(1, totalStages)).toFixed(1)),
    avgP3Score: Number((sumP3Score / Math.max(1, totalStages)).toFixed(1)),
    avgP3ScoreWhenFever: Number((sumP3ScoreFever / Math.max(1, totalFeverStages)).toFixed(1)),
    avgP1ComboHits: Number((sumP1ComboHits / Math.max(1, totalStages)).toFixed(2)),
    avgMaxP1Combo: Number((sumMaxP1Combo / Math.max(1, totalStages)).toFixed(2)),
    p1AnyComboRate: Number((p1AnyComboCount / Math.max(1, totalStages)).toFixed(3)),
    avgP3ComboHits: Number((sumP3ComboHits / Math.max(1, totalFeverStages)).toFixed(2)),
    avgMaxP3Combo: Number((sumMaxP3Combo / Math.max(1, totalFeverStages)).toFixed(2)),
    feverStages: totalFeverStages
  };

  return {
    meta: {
      appVersion: TUNING.APP_VERSION,
      mode: 'archetypes',
      label,
      paramOverrides,
      strictMode,
      seedStart,
      totalRuns: runs.length,
      totalStages,
      cardPoolCount: (catalog?.all || []).length,
      elapsedMs: Math.round(elapsedMs),
      overallStrictWinRate: Number((overallStrictWins / Math.max(1, runs.length)).toFixed(3)),
      criticalCount: anomalies.filter((a) => a.severity === 'CRITICAL').length,
      warnCount: anomalies.filter((a) => a.severity === 'WARN').length
    },
    phaseComboSummary,
    archetypeStats,
    stageCurve,
    cardStats,
    modifierStats,
    anomalies
  };
}

export function aggregateExploreReport(raw, catalog, elapsedMs = 0) {
  const anomalies = dedupeAnomalies(raw.anomalies || []);
  return {
    meta: {
      appVersion: TUNING.APP_VERSION,
      mode: 'explore',
      stageCode: raw.stageCode,
      generations: raw.generations,
      populationSize: raw.populationSize,
      seedsPerEval: raw.seedsPerEval,
      cardPoolCount: (catalog?.all || []).length,
      elapsedMs: Math.round(elapsedMs),
      criticalCount: anomalies.filter((a) => a.severity === 'CRITICAL').length,
      warnCount: anomalies.filter((a) => a.severity === 'WARN').length
    },
    history: raw.history || [],
    topCombos: raw.topCombos || [],
    cardAppearance: raw.cardAppearance || [],
    anomalies
  };
}

export function aggregateMatrixReport(raw, catalog, elapsedMs = 0) {
  const anomalies = dedupeAnomalies(raw.anomalies || []);
  return {
    meta: {
      appVersion: TUNING.APP_VERSION,
      mode: 'matrix',
      stageCode: raw.stageCode,
      baseline: raw.baseline,
      cardPoolCount: (catalog?.all || []).length,
      elapsedMs: Math.round(elapsedMs),
      criticalCount: anomalies.filter((a) => a.severity === 'CRITICAL').length,
      warnCount: anomalies.filter((a) => a.severity === 'WARN').length
    },
    soloResults: raw.soloResults || [],
    pairResults: raw.pairResults || [],
    modifierResults: raw.modifierResults || [],
    anomalies
  };
}

export function aggregateOracleReport(raw, catalog, elapsedMs = 0) {
  const anomalies = dedupeAnomalies(raw.anomalies || []);
  return {
    meta: {
      appVersion: TUNING.APP_VERSION,
      mode: 'oracles',
      cardPoolCount: (catalog?.all || []).length,
      elapsedMs: Math.round(elapsedMs),
      detChecksRun: raw.determinism?.checksRun ?? 0,
      detPassedCases: raw.determinism?.passedCases ?? 0,
      detTotalCases: raw.determinism?.totalCases ?? 0,
      cardsAudited: raw.differential?.cardsAudited ?? 0,
      noopCount: raw.differential?.noopCards?.length ?? 0,
      fuzzSteps: raw.fuzzer?.totalSteps ?? 0,
      criticalCount: anomalies.filter((a) => a.severity === 'CRITICAL').length,
      warnCount: anomalies.filter((a) => a.severity === 'WARN').length
    },
    determinism: raw.determinism || null,
    differential: raw.differential || null,
    fuzzer: raw.fuzzer || null,
    anomalies
  };
}

function pctDiff(a, b) {
  if (!a) return b ? null : 0;
  return Number((((b - a) / a) * 100).toFixed(1));
}

export function aggregateAbReport({ reportA, reportB, labelA = 'A (基準)', labelB = 'B (實驗)', paramsA = {}, paramsB = {}, elapsedMs = 0 }) {
  const pcA = reportA.phaseComboSummary || {};
  const pcB = reportB.phaseComboSummary || {};
  const mapArchB = new Map((reportB.archetypeStats || []).map((x) => [x.id, x]));
  const archetypeDiff = (reportA.archetypeStats || []).map((a) => {
    const b = mapArchB.get(a.id) || {};
    return {
      id: a.id,
      name: a.name,
      aScore: a.avgTotalScore,
      bScore: b.avgTotalScore ?? 0,
      scorePct: pctDiff(a.avgTotalScore, b.avgTotalScore ?? 0),
      aPass: a.stagePassRate,
      bPass: b.stagePassRate ?? 0,
      passDiff: Number(((b.stagePassRate ?? 0) - a.stagePassRate).toFixed(3)),
      aBoss: a.bossClearRate,
      bBoss: b.bossClearRate ?? 0,
      aWaves: a.avgWaves,
      bWaves: b.avgWaves ?? 0
    };
  });

  const stageDiff = (reportA.stageCurve || []).map((a, idx) => {
    const b = (reportB.stageCurve || [])[idx] || {};
    return {
      stageCode: a.stageCode,
      stageType: a.stageType,
      target: a.target,
      aPass: a.passRate,
      bPass: b.passRate ?? 0,
      passDiff: Number((((b.passRate ?? 0) - (a.passRate ?? 0))).toFixed(3)),
      aP50: a.p50,
      bP50: b.p50 ?? 0,
      p50Pct: pctDiff(a.p50, b.p50 ?? 0),
      aP90: a.p90,
      bP90: b.p90 ?? 0,
      p90Pct: pctDiff(a.p90, b.p90 ?? 0)
    };
  });

  const avgPassA = reportA.archetypeStats?.length ? avg(reportA.archetypeStats.map((x) => x.stagePassRate)) : 0;
  const avgPassB = reportB.archetypeStats?.length ? avg(reportB.archetypeStats.map((x) => x.stagePassRate)) : 0;
  const avgScoreA = reportA.archetypeStats?.length ? Math.round(avg(reportA.archetypeStats.map((x) => x.avgTotalScore))) : 0;
  const avgScoreB = reportB.archetypeStats?.length ? Math.round(avg(reportB.archetypeStats.map((x) => x.avgTotalScore))) : 0;

  return {
    meta: {
      appVersion: TUNING.APP_VERSION,
      mode: 'ab_compare',
      labelA,
      labelB,
      paramsA,
      paramsB,
      totalRuns: (reportA.meta?.totalRuns || 0) + (reportB.meta?.totalRuns || 0),
      runsPerGroup: reportA.meta?.totalRuns || 0,
      seedStart: reportA.meta?.seedStart,
      cardPoolCount: reportA.meta?.cardPoolCount,
      elapsedMs: Math.round(elapsedMs),
      criticalCount: (reportA.meta?.criticalCount || 0) + (reportB.meta?.criticalCount || 0),
      warnCount: (reportA.meta?.warnCount || 0) + (reportB.meta?.warnCount || 0)
    },
    overallDelta: {
      aStrictWinRate: reportA.meta?.overallStrictWinRate ?? 0,
      bStrictWinRate: reportB.meta?.overallStrictWinRate ?? 0,
      aStagePassRate: Number(avgPassA.toFixed(3)),
      bStagePassRate: Number(avgPassB.toFixed(3)),
      stagePassDiff: Number((avgPassB - avgPassA).toFixed(3)),
      aAvgTotalScore: avgScoreA,
      bAvgTotalScore: avgScoreB,
      totalScorePct: pctDiff(avgScoreA, avgScoreB),
      phaseComboA: pcA,
      phaseComboB: pcB,
      phaseComboPct: {
        avgP1Score: pctDiff(pcA.avgP1Score, pcB.avgP1Score),
        avgP1ComboHits: pctDiff(pcA.avgP1ComboHits, pcB.avgP1ComboHits),
        avgMaxP1Combo: pctDiff(pcA.avgMaxP1Combo, pcB.avgMaxP1Combo),
        avgP3ScoreWhenFever: pctDiff(pcA.avgP3ScoreWhenFever, pcB.avgP3ScoreWhenFever),
        avgP3ComboHits: pctDiff(pcA.avgP3ComboHits, pcB.avgP3ComboHits),
        avgMaxP3Combo: pctDiff(pcA.avgMaxP3Combo, pcB.avgMaxP3Combo)
      }
    },
    archetypeDiff,
    stageDiff,
    anomalies: reportB.anomalies || []
  };
}

/**
 * Compact JSON summary (<= ~8KB) for low-token Agent inspection.
 */
export function buildAiCompactJson(report) {
  if (!report) return '{}';
  if (report.meta?.mode === 'ab_compare') {
    return JSON.stringify({
      meta: report.meta,
      overallDelta: report.overallDelta,
      archetypeDiff: report.archetypeDiff,
      stageDiff: report.stageDiff.map((s) => ({
        s: s.stageCode,
        aP: s.aPass, bP: s.bPass, dP: s.passDiff,
        a50: s.aP50, b50: s.bP50, pct50: s.p50Pct,
        a90: s.aP90, b90: s.bP90, pct90: s.p90Pct
      }))
    }, null, 2);
  }
  if (report.meta?.mode === 'oracles') {
    return JSON.stringify({
      meta: report.meta,
      determinism: report.determinism ? {
        totalCases: report.determinism.totalCases,
        passedCases: report.determinism.passedCases,
        checksRun: report.determinism.checksRun
      } : null,
      noopCards: report.differential?.noopCards || [],
      monotonicityChains: (report.differential?.monotonicityChains || []).map((c) => ({
        chain: c.chain,
        status: c.status,
        tiers: c.tiers
      })),
      fuzzer: report.fuzzer ? {
        fuzzRuns: report.fuzzer.fuzzRuns,
        totalSteps: report.fuzzer.totalSteps,
        actionsExecuted: report.fuzzer.actionsExecuted
      } : null,
      anomalies: report.anomalies.slice(0, 15)
    }, null, 2);
  }
  if (report.meta?.mode === 'archetypes') {
    const compact = {
      meta: report.meta,
      archetypeStats: report.archetypeStats,
      bottlenecks: report.stageCurve.filter((s) => s.diagnosis === 'BOTTLENECK').map((s) => ({
        stage: s.stageCode, passRate: s.passRate, p50: s.p50, target: s.target, ratio: s.medianRatio
      })),
      tooEasy: report.stageCurve.filter((s) => s.diagnosis === 'TOO_EASY').map((s) => ({
        stage: s.stageCode, passRate: s.passRate, p50: s.p50, target: s.target, ratio: s.medianRatio
      })),
      stageCurve: report.stageCurve.map((s) => ({
        s: s.stageCode, pr: s.passRate, p50: s.p50, tgt: s.target, r: s.medianRatio, fv: s.feverRate, w: s.avgWaves
      })),
      phaseComboSummary: report.phaseComboSummary,
      watchlistCards: report.cardStats.filter((c) => c.flags.includes('ZERO_TRIGGER') || c.flags.includes('LOW_TRIGGER') || c.flags.includes('NEVER_EQUIPPED')).slice(0, 15).map((c) => ({
        id: c.id, name: c.name, eq: c.stagesEquipped, trig: c.avgTriggersPerStage, flags: c.flags
      })),
      topCards: report.cardStats.filter((c) => c.stagesEquipped >= 3).sort((a, b) => (b.passRate ?? 0) - (a.passRate ?? 0)).slice(0, 8).map((c) => ({
        id: c.id, name: c.name, eq: c.stagesEquipped, pr: c.passRate, trig: c.avgTriggersPerStage
      })),
      modifiers: report.modifierStats.slice(0, 12),
      anomalies: report.anomalies.slice(0, 12)
    };
    return JSON.stringify(compact, null, 2);
  }
  if (report.meta?.mode === 'explore') {
    return JSON.stringify({
      meta: report.meta,
      history: report.history,
      topCombos: report.topCombos.slice(0, 8),
      bestCards: report.cardAppearance.slice(0, 8),
      weakCards: report.cardAppearance.slice(-6),
      anomalies: report.anomalies.slice(0, 10)
    }, null, 2);
  }
  return JSON.stringify({
    meta: report.meta,
    topSolo: report.soloResults.slice(0, 10),
    zeroTriggerSolo: report.soloResults.filter((s) => s.avgTriggers === 0).slice(0, 10),
    topPairs: report.pairResults.slice(0, 10),
    modifiers: report.modifierResults,
    anomalies: report.anomalies.slice(0, 10)
  }, null, 2);
}

/**
 * Human/AI-readable Markdown summary for quick copy-paste into chat.
 */
export function buildMarkdownSummary(report) {
  if (!report) return '';
  const m = report.meta || {};
  const lines = [`## Pachinchemy 自動試玩報告（${m.appVersion || ''}｜${m.mode}）`];
  lines.push(`- 耗時：${(m.elapsedMs / 1000).toFixed(2)}s｜卡池數：${m.cardPoolCount}｜CRITICAL：${m.criticalCount}｜WARN：${m.warnCount}`);

  if (m.mode === 'ab_compare') {
    const od = report.overallDelta || {};
    const pA = od.phaseComboA || {};
    const pB = od.phaseComboB || {};
    const pct = od.phaseComboPct || {};
    lines.push(`- **組別 A**：\`${JSON.stringify(m.paramsA)}\` vs **組別 B**：\`${JSON.stringify(m.paramsB)}\`（各 ${m.runsPerGroup} 局，同種子）`);
    lines.push(`- 整體均分：${od.aAvgTotalScore?.toLocaleString()} → **${od.bAvgTotalScore?.toLocaleString()}**（${od.totalScorePct ?? '-'}%）｜單關過關率：${(od.aStagePassRate * 100).toFixed(1)}% → **${(od.bStagePassRate * 100).toFixed(1)}%**`);
    lines.push('');
    lines.push('### P1 / P3 Combo 與分階段得分影響');
    lines.push('| 指標 | A (基準) | B (實驗) | 變化 |');
    lines.push('| :--- | :---: | :---: | :---: |');
    lines.push(`| P1 平均得分 | ${pA.avgP1Score} | ${pB.avgP1Score} | ${pct.avgP1Score ?? '-'}% |`);
    lines.push(`| P1 平均觸發連擊 (≥2) 次數 | ${pA.avgP1ComboHits} | ${pB.avgP1ComboHits} | ${pct.avgP1ComboHits ?? '-'}% |`);
    lines.push(`| P1 平均最高 Combo | ${pA.avgMaxP1Combo} | ${pB.avgMaxP1Combo} | ${pct.avgMaxP1Combo ?? '-'}% |`);
    lines.push(`| P3 狂熱關平均得分 | ${pA.avgP3ScoreWhenFever} | ${pB.avgP3ScoreWhenFever} | ${pct.avgP3ScoreWhenFever ?? '-'}% |`);
    lines.push(`| P3 平均連擊 (≥2) 次數 | ${pA.avgP3ComboHits} | ${pB.avgP3ComboHits} | ${pct.avgP3ComboHits ?? '-'}% |`);
    lines.push(`| P3 平均最高 Combo | ${pA.avgMaxP3Combo} | ${pB.avgMaxP3Combo} | ${pct.avgMaxP3Combo ?? '-'}% |`);
    lines.push('');
    lines.push('### 各流派差異');
    lines.push('| 流派 | A 均分 | B 均分 | 變化 | A 過關率 | B 過關率 |');
    lines.push('| :--- | :---: | :---: | :---: | :---: | :---: |');
    for (const a of report.archetypeDiff || []) {
      lines.push(`| ${a.name} | ${a.aScore.toLocaleString()} | ${a.bScore.toLocaleString()} | ${a.scorePct ?? '-'}% | ${(a.aPass * 100).toFixed(1)}% | ${(a.bPass * 100).toFixed(1)}% |`);
    }
    return lines.join('\n');
  }

  if (m.mode === 'archetypes') {
    lines.push(`- 總局數：${m.totalRuns}（${m.totalStages} 關次）｜整體嚴格通關率：${(m.overallStrictWinRate * 100).toFixed(1)}%｜模式：${m.strictMode ? '嚴格肉鴿' : '原型續打'}`);
    lines.push('');
    lines.push('### 流派表現');
    lines.push('| 流派 | 局數 | 嚴格通關率 | Boss 擊破率 | 單關過關率 | 平均總分 | 進狂熱率 | 平均波次 | 平均發條 |');
    lines.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const a of report.archetypeStats) {
      lines.push(`| ${a.name} | ${a.runs} | ${(a.strictWinRate * 100).toFixed(1)}% | ${(a.bossClearRate * 100).toFixed(1)}% | ${(a.stagePassRate * 100).toFixed(1)}% | ${a.avgTotalScore.toLocaleString()} | ${(a.avgFeverRate * 100).toFixed(1)}% | ${a.avgWaves} | ${a.avgRewindsUsed} |`);
    }
    lines.push('');
    lines.push('### 關卡難度曲線');
    lines.push('| 關卡 | 目標 | 過關率 | P50 分數 | 中位/目標 | 進狂熱率 | 診斷 |');
    lines.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const s of report.stageCurve) {
      lines.push(`| ${s.stageCode} (${s.stageType}) | ${s.target.toLocaleString()} | ${s.passRate !== null ? (s.passRate * 100).toFixed(1) + '%' : '-'} | ${s.p50.toLocaleString()} | ${s.medianRatio}× | ${(s.feverRate * 100).toFixed(0)}% | ${s.diagnosis} |`);
    }
    const watch = report.cardStats.filter((c) => c.flags.includes('ZERO_TRIGGER') || c.flags.includes('LOW_TRIGGER'));
    if (watch.length) {
      lines.push('');
      lines.push('### 疑似零／低觸發卡牌觀察');
      for (const c of watch.slice(0, 12)) {
        lines.push(`- **${c.name}** (\`${c.id}\`)：裝 ${c.stagesEquipped} 關次，平均觸發 ${c.avgTriggersPerStage}（${c.flags.join(', ')}）`);
      }
    }
  } else if (m.mode === 'explore') {
    lines.push(`- 目標關卡：${m.stageCode}｜世代數：${m.generations}｜族群：${m.populationSize}`);
    lines.push('');
    lines.push('### 前 8 強自主組合');
    for (const c of (report.topCombos || []).slice(0, 8)) {
      lines.push(`- **${c.avgScore.toLocaleString()} 分**（過關 ${(c.clearRate * 100).toFixed(0)}%）：${c.names.join(' + ')}`);
    }
  } else if (m.mode === 'oracles') {
    if (report.determinism) {
      lines.push(`- 決定性／Skip／快照重播：${report.determinism.passedCases}/${report.determinism.totalCases} 組全數通過（共 ${report.determinism.checksRun} 項核對）`);
    }
    if (report.differential) {
      lines.push(`- 差分對照：檢查 ${report.differential.cardsAudited} 張卡｜疑似 No-Op 死卡 ${report.differential.noopCards.length} 張｜封印穿透掃描 ${report.differential.sealedCardsAudited} 張`);
      if (report.differential.noopCards.length) {
        lines.push(`  - 疑似無效卡：${report.differential.noopCards.map((c) => `${c.name}(\`${c.id}\`)`).join(', ')}`);
      }
      if (report.differential.monotonicityChains.length) {
        lines.push('');
        lines.push('### 精煉階級單調性');
        lines.push('| 精煉線 | 狀態 | 各階均分 / 觸發 / 暗道 |');
        lines.push('| :--- | :---: | :--- |');
        for (const ch of report.differential.monotonicityChains) {
          const desc = ch.tiers.map((t) => `${t.id}:${t.avgScore}/${t.avgTriggers}/${t.avgViaValve}`).join(' → ');
          lines.push(`| ${ch.chain[0]} | ${ch.status} | ${desc} |`);
        }
      }
    }
    if (report.fuzzer) {
      lines.push(`- 商店／鍊成／零件 Fuzzer：${report.fuzzer.fuzzRuns} 局 × ${report.fuzzer.totalSteps} 步（執行 ${report.fuzzer.actionsExecuted} 次操作）`);
    }
  } else if (m.mode === 'matrix') {
    lines.push(`- 目標關卡：${m.stageCode}｜空槽基準分：${m.baseline?.avgScore ?? 0}`);
    lines.push('');
    lines.push('### 單卡增量 Top 10');
    for (const s of (report.soloResults || []).slice(0, 10)) {
      lines.push(`- ${s.name} (\`${s.id}\`)：+${s.deltaVsBase.toLocaleString()} 分｜觸發 ${s.avgTriggers}`);
    }
  }

  if (report.anomalies?.length) {
    lines.push('');
    lines.push('### 異常清單');
    for (const a of report.anomalies.slice(0, 10)) {
      const samp = a.samples[0] || {};
      lines.push(`- **[${a.severity}] ${a.code}** ×${a.count}（關卡 ${a.stageCode || '-'}｜seed=${samp.seed ?? '-'}）：${samp.detail || ''}`);
    }
  }
  return lines.join('\n');
}
