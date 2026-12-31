/**
 * Universal Unknown-Bug Discovery Oracles for Pachinchemy (zero DOM dependencies).
 * - Oracle #2: Replay Determinism, Mid-Stage Skip Parity, and Snapshot Round-Trip Parity
 * - Oracle #3: Differential Card Audit (No-Op detection, Tier Monotonicity, Universal Sealed-Slot Leak Audit)
 * - Oracle #4: Randomized Shop / Backpack / Alchemy / Part / Rewind / Snapshot Fuzzer
 */
import { createBoard } from '../../src/engine/board.js';
import { World } from '../../src/engine/world.js';
import { createRng } from '../../src/engine/rng.js';
import { CLASSIC_CABINET } from '../../src/cabinets/classic.js';
import { createHookBus } from '../../src/cards/hooks.js';
import { createStageController } from '../../src/rules/stage.js';
import { TUNING } from '../../src/rules/tuning.js';
import { createRun } from '../../src/run/run.js';
import { generatePackChoices } from '../../src/run/shop.js';
import { runHeadlessStage, applyPartHeadless, regenerateShopShelf } from './headless-runner.js';

function snapshotSignature(res, run) {
  return JSON.stringify({
    score: res.score,
    actualCleared: res.actualCleared,
    goldEarned: res.goldEarned,
    currencyStonesGained: res.currencyStonesGained,
    feverWaves: res.feverWaves,
    highFever: res.highFever,
    bossRemaining: res.bossRemaining,
    finalGold: run.gold,
    finalStones: run.redStoneCurrency,
    equipped: run.equippedCards.map((c) => (c ? { id: c.id, state: c.state || {} } : null))
  });
}

function buildScenario({ catalog, seed, stageIndex, modKey, cardIds, gold = 35, stones = 3, splitGroups = [], steamJets = [] }) {
  const run = createRun({ seed, cabinet: CLASSIC_CABINET });
  run.jumpToStage(stageIndex);
  run.setStageModifier(stageIndex, modKey);
  run.gold = gold;
  run.redStoneCurrency = stones;
  run.permanentSlotSplits = [0, 1, 2, 3, 4].map((g) => splitGroups.includes(g));
  run.stageSteamJets = Array.from({ length: 10 }, (_, i) => steamJets.includes(i));
  run.equippedCards = Array.from({ length: run.cardSlotCap }, (_, i) =>
    cardIds[i] ? catalog.createInstance(cardIds[i], run.nextCardUid()) : null
  );
  const board = createBoard(CLASSIC_CABINET);
  for (const g of splitGroups) board.setSlotSplit(g, true);
  board.setSteamJets(run.stageSteamJets);
  return { run, board };
}

function runWithMidSkip(run, board, power = 0.6, skipAfterSeconds = 3.0) {
  const stageDef = run.getCurrentStage();
  const world = new World(board, { seed: run.getStageRng(stageDef.index).nextUint32() });
  let stage = null;
  const hookBus = createHookBus(() => run.equippedCards, (idx) => stage?.isSlotSealed(idx) ?? false, 8);
  stage = createStageController({
    world,
    run,
    stageDef,
    hookBus,
    rng: run.getStageRng(stageDef.index).fork('rules'),
    onVisualEvent: null,
    canAdvancePhase: null
  });
  run.macroMode = 'play';
  stage.startLaunch(power);
  const steps = Math.ceil(skipAfterSeconds / 0.05);
  for (let i = 0; i < steps; i++) {
    stage.tick(0.05);
    if (stage.state.phase === 'settle') break;
  }
  if (stage.state.phase !== 'settle') {
    stage.fastForwardStage(240 * 260);
  }
  const s = stage.state.settlement || {};
  return {
    score: s.score ?? stage.state.score,
    actualCleared: Boolean(s.actualCleared),
    goldEarned: s.goldEarned ?? 0,
    currencyStonesGained: s.currencyStonesGained ?? 0,
    feverWaves: s.feverWaves ?? stage.state.wave ?? 0,
    highFever: Boolean(s.highFever),
    bossRemaining: s.bossRemaining ?? null
  };
}

/**
 * Oracle #2: Replay Determinism, Mid-Stage Skip Parity, and Snapshot Round-Trip Parity.
 */
export function runDeterminismAudit({ catalog, cases = 8, seedStart = 9000, onProgress = null }) {
  const rng = createRng(seedStart);
  const allSlotIds = (catalog.byKind.card || []).filter((d) => !d.isTestCard).map((d) => d.id);
  const statefulBias = ['element_array', 'advanced_fuse', 'super_fuse', 'death_alchemy', 'gold_reserve', 'forged_bullet', 'ice_bullet', 'steam_bullet', 'forbidden_stone', 'compound_chamber', 'high_purity_alchemy', 'perfect_alchemy'].filter((id) => allSlotIds.includes(id));
  const anomalies = [];
  let passedCases = 0;
  let checksRun = 0;

  for (let c = 0; c < cases; c++) {
    const seed = seedStart + c * 31;
    const stageIndex = c === cases - 1 ? 14 : (c % 2 === 0 ? 2 : 0);
    const modKey = c === cases - 1 ? 'reinforced_armor' : (c % 3 === 1 ? 'sealed_slot' : null);
    const cardIds = [];
    for (let s = 0; s < 5; s++) {
      const pool = s < 3 && statefulBias.length ? statefulBias : allSlotIds;
      cardIds.push(pool[rng.int(pool.length)]);
    }
    const power = Number((0.25 + rng.next() * 0.65).toFixed(2));
    const splitGroups = c % 2 === 0 ? [2] : [];
    const steamJets = c % 3 === 0 ? [4, 5] : [];
    const baseCfg = { catalog, seed, stageIndex, modKey, cardIds, gold: 40, stones: 3, splitGroups, steamJets };

    let caseOk = true;
    // Run A (reference)
    const a = buildScenario(baseCfg);
    const resA = runHeadlessStage({ run: a.run, board: a.board, catalog, power, maxSimSeconds: 180, trackPhysics: false });
    const sigA = snapshotSignature(resA, a.run);

    // 1. Replay determinism
    const b = buildScenario(baseCfg);
    const resB = runHeadlessStage({ run: b.run, board: b.board, catalog, power, maxSimSeconds: 180, trackPhysics: false });
    const sigB = snapshotSignature(resB, b.run);
    checksRun += 1;
    if (sigA !== sigB) {
      caseOk = false;
      anomalies.push({
        code: 'NONDETERMINISM',
        severity: 'CRITICAL',
        seed,
        archetypeId: 'oracle_det',
        stageCode: a.run.stages[stageIndex].code,
        modKey,
        equippedIds: cardIds,
        detail: `同種子重跑結果不一致：A=${sigA.slice(0, 140)} vs B=${sigB.slice(0, 140)}`
      });
    }

    // 2. Skip parity
    const d = buildScenario(baseCfg);
    const resSkip = runWithMidSkip(d.run, d.board, power, 3.0);
    const sigSkip = snapshotSignature(resSkip, d.run);
    checksRun += 1;
    if (sigA !== sigSkip) {
      caseOk = false;
      anomalies.push({
        code: 'SKIP_DIVERGENCE',
        severity: 'CRITICAL',
        seed,
        archetypeId: 'oracle_skip',
        stageCode: a.run.stages[stageIndex].code,
        modKey,
        equippedIds: cardIds,
        detail: `中途 Skip 結果與完整模擬不一致：score ${resA.score} vs ${resSkip.score}, gold ${a.run.gold} vs ${d.run.gold}`
      });
    }

    // 3. Snapshot round-trip parity
    const eInit = buildScenario(baseCfg);
    const rawSnap = JSON.parse(JSON.stringify(eInit.run.exportSnapshot(eInit.board.exportPinsState())));
    const eRun = createRun({ seed, cabinet: CLASSIC_CABINET });
    eRun.restoreSnapshot(rawSnap, catalog);
    const eBoard = createBoard(CLASSIC_CABINET);
    if (Array.isArray(rawSnap.boardPins)) eBoard.restorePinsState(rawSnap.boardPins);
    for (let g = 0; g < 5; g++) eBoard.setSlotSplit(g, Boolean(eRun.permanentSlotSplits[g]));
    eBoard.setSteamJets(eRun.stageSteamJets);
    const resSnap = runHeadlessStage({ run: eRun, board: eBoard, catalog, power, maxSimSeconds: 180, trackPhysics: false });
    const sigSnap = snapshotSignature(resSnap, eRun);
    checksRun += 1;
    if (sigA !== sigSnap) {
      caseOk = false;
      anomalies.push({
        code: 'SNAPSHOT_DIVERGENCE',
        severity: 'CRITICAL',
        seed,
        archetypeId: 'oracle_snap',
        stageCode: a.run.stages[stageIndex].code,
        modKey,
        equippedIds: cardIds,
        detail: `快照序列化還原後結果不一致：score ${resA.score} vs ${resSnap.score}, state=${sigSnap.slice(0, 120)}`
      });
    }

    if (caseOk) passedCases += 1;
    if (onProgress) onProgress(c + 1, cases, `決定性／Skip／快照 #${c + 1}/${cases}`);
  }

  return { totalCases: cases, passedCases, checksRun, anomalies };
}

/**
 * Discovers all linear refinement chains automatically from catalog.meta.refinementMap.
 */
function discoverRefinementChains(catalog) {
  const refineMap = catalog.meta?.refinementMap || {};
  const targets = new Set(Object.values(refineMap));
  const roots = Object.keys(refineMap).filter((id) => !targets.has(id));
  const chains = [];
  for (const root of roots) {
    const chain = [root];
    let cur = root;
    const seen = new Set(chain);
    while (refineMap[cur] && !seen.has(refineMap[cur])) {
      cur = refineMap[cur];
      seen.add(cur);
      chain.push(cur);
    }
    if (chain.length >= 2) chains.push(chain);
  }
  return chains;
}

/**
 * Oracle #3: Differential Card Auditor (No-Op detection, Tier Monotonicity, Universal Sealed-Slot Leak Audit).
 */
export function runDifferentialCardAudit({ catalog, seedsPerCard = 3, seedStart = 12000, onProgress = null }) {
  const slotCards = (catalog.byKind.card || []).filter((d) => !d.isTestCard);
  const normalSeeds = Array.from({ length: seedsPerCard }, (_, i) => seedStart + i * 41);
  const feverSeeds = [seedStart + 501, seedStart + 613];
  const monoSeeds = Array.from({ length: 5 }, (_, i) => seedStart + 900 + i * 73);
  const anomalies = [];

  const evalKit = (cardIds, seeds, { startInPhase = null, modKey = null, stageIndex = 2, trackPhysics = true } = {}) => {
    let sumScore = 0;
    let sumGold = 0;
    let sumStones = 0;
    let sumWaves = 0;
    let sumViaValve = 0;
    let sumCatalyst = 0;
    let sumTriggers = 0;
    let diffKeys = [];
    for (const s of seeds) {
      const { run, board } = buildScenario({ catalog, seed: s, stageIndex, modKey, cardIds, gold: 40, stones: 2 });
      const res = runHeadlessStage({ run, board, catalog, power: 0.6, maxSimSeconds: 120, trackPhysics, startInPhase });
      sumScore += res.score || 0;
      sumGold += res.goldEarned || 0;
      sumStones += res.currencyStonesGained || 0;
      sumWaves += res.feverWaves || 0;
      sumViaValve += res.viaValveCount || 0;
      sumCatalyst += res.catalystHits || 0;
      for (const id of cardIds) sumTriggers += res.cardTriggers[id] || 0;
      diffKeys.push(`${res.score}|${res.goldEarned}|${res.currencyStonesGained}|${res.feverWaves}|${res.highFever}|${res.fuseBurned}|${res.viaValveCount}`);
      for (const a of res.anomalies) anomalies.push({ ...a, seed: s, archetypeId: 'oracle_diff' });
    }
    const n = Math.max(1, seeds.length);
    return {
      avgScore: sumScore / n,
      avgGold: sumGold / n,
      avgStones: sumStones / n,
      avgWaves: sumWaves / n,
      avgViaValve: sumViaValve / n,
      avgCatalyst: sumCatalyst / n,
      avgTriggers: sumTriggers / n,
      totalTriggers: sumTriggers,
      sig: diffKeys.join(';')
    };
  };

  const chains = discoverRefinementChains(catalog);
  const sealedBatches = Math.ceil(slotCards.length / 5);
  const totalSteps = slotCards.length + chains.length + sealedBatches;
  let doneSteps = 0;

  // 1. Empty baseline for No-Op audit
  const baseNormal = evalKit([], normalSeeds, { trackPhysics: false });
  const baseFever = evalKit([], feverSeeds, { startInPhase: 'fever', trackPhysics: false });
  const noopCards = [];

  for (const def of slotCards) {
    const rN = evalKit([def.id], normalSeeds, { trackPhysics: false });
    const rF = evalKit([def.id], feverSeeds, { startInPhase: 'fever', trackPhysics: false });
    const totalTrigs = rN.totalTriggers + rF.totalTriggers;
    const sameAsBase = rN.sig === baseNormal.sig && rF.sig === baseFever.sig;
    if (sameAsBase && totalTrigs === 0) {
      noopCards.push({ id: def.id, name: def.name, rarity: def.rarity });
      anomalies.push({
        code: 'NOOP_CARD_SUSPECT',
        severity: 'WARN',
        seed: normalSeeds[0],
        archetypeId: 'oracle_noop',
        stageCode: '1-3',
        modKey: null,
        equippedIds: [def.id],
        detail: `《${def.name}》(${def.id}) 在一般與狂熱對照場次中，結果與空槽完全相同且觸發數為 0（可能條件極端或效果未接線）`
      });
    }
    doneSteps += 1;
    if (onProgress) onProgress(doneSteps, totalSteps, `空槽對照：${def.name}`);
  }

  // 2. Automatic Refinement Tier Monotonicity audit
  const monotonicityChains = [];
  for (const chain of chains) {
    const tiers = chain.map((id) => {
      const def = catalog.byId.get(id);
      const r = evalKit([id], monoSeeds, { trackPhysics: false });
      return {
        id,
        name: def?.name || id,
        rarity: def?.rarity || '?',
        avgScore: Math.round(r.avgScore),
        avgTriggers: Number(r.avgTriggers.toFixed(2)),
        avgViaValve: Number(r.avgViaValve.toFixed(2)),
        avgCatalyst: Number(r.avgCatalyst.toFixed(2))
      };
    });
    let status = 'OK';
    for (let i = 0; i < tiers.length - 1; i++) {
      const lo = tiers[i];
      const hi = tiers[i + 1];
      if (lo.avgTriggers > 0 && hi.avgTriggers === 0) {
        status = 'CRITICAL';
        anomalies.push({
          code: 'TIER_MONOTONICITY_ANOMALY',
          severity: 'CRITICAL',
          seed: monoSeeds[0],
          archetypeId: 'oracle_mono',
          stageCode: '1-3',
          modKey: null,
          equippedIds: [lo.id, hi.id],
          detail: `高階《${hi.name}》(${hi.id}) 觸發歸零，但低階 (${lo.id}) 平均觸發 ${lo.avgTriggers}`
        });
      } else if (lo.avgViaValve >= 1.4 && hi.avgViaValve < lo.avgViaValve * 0.7) {
        status = 'CRITICAL';
        anomalies.push({
          code: 'TIER_MONOTONICITY_ANOMALY',
          severity: 'CRITICAL',
          seed: monoSeeds[0],
          archetypeId: 'oracle_mono',
          stageCode: '1-3',
          modKey: null,
          equippedIds: [lo.id, hi.id],
          detail: `高階 (${hi.id}) 暗道進洞均數 ${hi.avgViaValve} 異常低於低階 (${lo.id}) 的 ${lo.avgViaValve}`
        });
      } else if (lo.avgScore > 120 && hi.avgScore < lo.avgScore * 0.55) {
        status = 'CRITICAL';
        anomalies.push({
          code: 'TIER_MONOTONICITY_ANOMALY',
          severity: 'CRITICAL',
          seed: monoSeeds[0],
          archetypeId: 'oracle_mono',
          stageCode: '1-3',
          modKey: null,
          equippedIds: [lo.id, hi.id],
          detail: `高階 (${hi.id}) 均分 ${hi.avgScore} 遠低於低階 (${lo.id}) 的 ${lo.avgScore}`
        });
      }
    }
    monotonicityChains.push({ chain, tiers, status });
    doneSteps += 1;
    if (onProgress) onProgress(doneSteps, totalSteps, `單調性：${chain.join(' → ')}`);
  }

  // 3. Universal Sealed-Slot Leak audit across ALL implemented slot cards
  for (let i = 0; i < slotCards.length; i += 5) {
    const batch = slotCards.slice(i, i + 5).map((d) => d.id);
    evalKit(batch, [seedStart + 1400 + i], { modKey: 'sealed_slot', stageIndex: 2, trackPhysics: true });
    doneSteps += 1;
    if (onProgress) onProgress(doneSteps, totalSteps, `封印穿透檢查 ${Math.min(i + 5, slotCards.length)}/${slotCards.length}`);
  }

  return {
    cardsAudited: slotCards.length,
    noopCards,
    monotonicityChains,
    sealedCardsAudited: slotCards.length,
    anomalies
  };
}

/**
 * Oracle #4: Randomized Shop / Backpack / Alchemy / Part / Rewind / Snapshot Fuzzer.
 */
export function runShopAlchemyFuzzer({ catalog, fuzzRuns = 6, stepsPerRun = 80, seedStart = 15000, onProgress = null }) {
  const anomalies = [];
  let totalSteps = 0;
  let actionsExecuted = 0;

  const countOwnedCards = (run) => {
    let n = 0;
    for (const c of run.equippedCards) if (c) n += 1;
    n += run.backpack.length;
    for (const c of run.alchemyInputs) if (c) n += 1;
    if (run.alchemyOutput) n += 1;
    return n;
  };

  const checkFuzzInvariants = (run, board, seed, step, recentActions) => {
    const pushFuzz = (code, detail) => {
      anomalies.push({
        code,
        severity: 'CRITICAL',
        seed,
        archetypeId: 'oracle_fuzz',
        stageCode: run.getCurrentStage()?.code || '-',
        modKey: null,
        equippedIds: run.equippedCards.filter(Boolean).map((c) => c.id),
        detail: `${detail} | actions=[${recentActions.join(',')}]`
      });
    };

    // 1. Currencies non-negative & finite
    if (
      !Number.isFinite(run.gold) || run.gold < 0 ||
      !Number.isFinite(run.redStoneCurrency) || run.redStoneCurrency < 0 ||
      !Number.isFinite(run.rewindSpring) || run.rewindSpring < 0
    ) {
      pushFuzz('NEGATIVE_OR_NAN_CURRENCY', `貨幣異常 gold=${run.gold}, stone=${run.redStoneCurrency}, rewind=${run.rewindSpring} (step=${step})`);
    }

    // 2. Duplicate UIDs across all containers
    const seen = new Set();
    const allCards = [
      ...run.equippedCards.filter(Boolean),
      ...run.backpack,
      ...run.alchemyInputs.filter(Boolean),
      ...(run.alchemyOutput ? [run.alchemyOutput] : [])
    ];
    for (const c of allCards) {
      if (seen.has(c.uid)) {
        pushFuzz('DUPLICATE_CARD_UID', `發現重複 UID=${c.uid} (${c.id}) (step=${step})`);
        break;
      }
      seen.add(c.uid);
    }

    // 3. Slot & board integrity
    if (run.equippedCards.length !== run.cardSlotCap) {
      pushFuzz('SLOT_INTEGRITY_VIOLATION', `卡槽長度異常 ${run.equippedCards.length} vs ${run.cardSlotCap}`);
    }
    for (const c of run.equippedCards) {
      if (c && c.kind !== 'card') {
        pushFuzz('SLOT_INTEGRITY_VIOLATION', `非卡槽煉金卡 (${c.id}, kind=${c.kind}) 被裝進卡槽`);
      }
    }
    if ((run.stageSteamJets || []).filter(Boolean).length > TUNING.STEAM_JET_MAX_INSTALLS) {
      pushFuzz('SLOT_INTEGRITY_VIOLATION', `蒸氣噴射數量超出上限`);
    }
    for (const p of board.pins) {
      if ((p.level || 0) > 3 || (p.gear?.level || 0) > 3) {
        pushFuzz('SLOT_INTEGRITY_VIOLATION', `釘子等級超出上限 pin=${p.id} elLv=${p.level} gearLv=${p.gear?.level}`);
        break;
      }
    }
  };

  const partsPool = catalog.byKind.part || [];
  const potionsPool = catalog.byKind.potion || [];

  for (let r = 0; r < fuzzRuns; r++) {
    const seed = seedStart + r * 97;
    const rng = createRng(seed);
    const run = createRun({ seed, cabinet: CLASSIC_CABINET });
    const board = createBoard(CLASSIC_CABINET);
    run.gold = 90;
    run.redStoneCurrency = 18;
    run.rewindSpring = 3;
    regenerateShopShelf(run, catalog, 'init');

    let expectedOwned = countOwnedCards(run);
    const recentActions = [];
    const logAct = (a) => {
      recentActions.push(a);
      if (recentActions.length > 5) recentActions.shift();
    };

    for (let step = 0; step < stepsPerRun; step++) {
      totalSteps += 1;
      const beforeOwned = countOwnedCards(run);
      const act = rng.int(14);
      try {
        if (act === 0) {
          logAct('buyOffer');
          const idx = rng.int(run.shopOffers.length);
          const o = run.shopOffers[idx];
          if (o && !o.sold && run.gold >= o.card.price) {
            if (o.card.kind === 'card') {
              run.gold -= o.card.price;
              o.sold = true;
              run.addCardToBackpack(o.card);
              expectedOwned += 1;
            } else if (o.card.kind === 'potion') {
              if (run.applyPotion(o.card) >= 0) {
                run.gold -= o.card.price;
                o.sold = true;
              }
            } else if (applyPartHeadless(run, board, o.card, { decisionMode: 'random' }, rng)) {
              run.gold -= o.card.price;
              o.sold = true;
            }
          }
        } else if (act === 1) {
          logAct('buyPack');
          const idx = rng.int(run.shopPacks.length);
          const pk = run.shopPacks[idx];
          if (pk && !pk.sold && run.gold >= pk.price) {
            run.gold -= pk.price;
            pk.sold = true;
            const choices = generatePackChoices(catalog, run.getShopRng(`fuzz-pack-${step}-${idx}`), {
              packKind: pk.kind,
              ante: run.getCurrentStage().ante,
              cabinetId: run.cabinet?.id || 'prima_materia',
              makeUid: () => run.nextCardUid()
            });
            if (choices.length && rng.next() < 0.8) {
              const ch = choices[rng.int(choices.length)];
              if (ch.kind === 'card') {
                run.addCardToBackpack(ch);
                expectedOwned += 1;
              } else if (ch.kind === 'potion') {
                run.applyPotion(ch);
              } else {
                applyPartHeadless(run, board, ch, { decisionMode: 'random' }, rng);
              }
            }
          }
        } else if (act === 2 && run.backpack.length) {
          logAct('equip');
          const card = run.backpack[rng.int(run.backpack.length)];
          run.equipFromBackpack(card.uid, rng.int(run.cardSlotCap + 1) - 1);
        } else if (act === 3) {
          logAct('unequip');
          run.unequipSlot(rng.int(run.cardSlotCap + 1) - 1);
        } else if (act === 4) {
          logAct('swap');
          run.swapSlots(rng.int(run.cardSlotCap), rng.int(run.cardSlotCap));
        } else if (act === 5 && run.backpack.length) {
          logAct('sellBp');
          const card = run.backpack[rng.int(run.backpack.length)];
          if (run.sellFromBackpack(card.uid) > 0 || !run.backpack.some((c) => c.uid === card.uid)) {
            expectedOwned -= 1;
          }
        } else if (act === 6) {
          logAct('sellSlot');
          const slot = rng.int(run.cardSlotCap);
          if (run.equippedCards[slot]) {
            run.sellFromSlot(slot);
            expectedOwned -= 1;
          }
        } else if (act === 7) {
          logAct('alchemyMove');
          const srcSlot = rng.int(run.cardSlotCap);
          if (run.backpack.length && rng.next() < 0.65) {
            const card = run.backpack[rng.int(run.backpack.length)];
            run.moveToAlchemyInput('buy_backpack', card.uid, rng.int(2));
          } else if (run.equippedCards[srcSlot]) {
            run.moveToAlchemyInput('equipped_slot', srcSlot, rng.int(2));
          }
        } else if (act === 8) {
          logAct('alchemyConfirm');
          const hadBoth = Boolean(run.alchemyInputs[0] && run.alchemyInputs[1]);
          const hadOut = Boolean(run.alchemyOutput);
          const out = run.confirmAlchemy(catalog);
          if (out && hadBoth && !hadOut) {
            expectedOwned -= 1; // 2 inputs -> 1 output
            if (rng.next() < 0.7) run.claimAlchemyOutputToBackpack();
            else run.claimAlchemyOutputToSlot(rng.int(run.cardSlotCap));
          } else if (run.alchemyOutput && rng.next() < 0.5) {
            run.claimAlchemyOutputToBackpack();
          }
        } else if (act === 9) {
          logAct('returnAlch');
          run.returnAlchemyCardsToBackpack();
        } else if (act === 10 && partsPool.length) {
          logAct('edgePart');
          const pDef = partsPool[rng.int(partsPool.length)];
          const pInst = catalog.createInstance(pDef.id, run.nextCardUid());
          applyPartHeadless(run, board, pInst, { decisionMode: 'random' }, rng);
        } else if (act === 11 && potionsPool.length) {
          logAct('potion');
          const poDef = potionsPool[rng.int(potionsPool.length)];
          const poInst = catalog.createInstance(poDef.id, run.nextCardUid());
          run.applyPotion(poInst);
        } else if (act === 12) {
          logAct('snapshotRT');
          const snap = JSON.parse(JSON.stringify(run.exportSnapshot(board.exportPinsState())));
          const restored = run.restoreSnapshot(snap, catalog);
          if (!restored) throw new Error('restoreSnapshot returned false');
          if (Array.isArray(snap.boardPins)) board.restorePinsState(snap.boardPins);
          expectedOwned = countOwnedCards(run);
        } else {
          logAct('stageCycle');
          if (rng.next() < 0.5) {
            run.consumeRewindSpringForCurrentStage();
          } else {
            run.advanceToNextShop();
          }
          run.gold = Math.max(run.gold, 25);
          regenerateShopShelf(run, catalog, `fuzz-${step}`);
          expectedOwned = countOwnedCards(run);
        }
        actionsExecuted += 1;

        const afterOwned = countOwnedCards(run);
        if (afterOwned !== expectedOwned && act !== 12 && act !== 13) {
          anomalies.push({
            code: 'CARD_ACCOUNTING_MISMATCH',
            severity: 'CRITICAL',
            seed,
            archetypeId: 'oracle_fuzz',
            stageCode: run.getCurrentStage()?.code || '-',
            modKey: null,
            equippedIds: run.equippedCards.filter(Boolean).map((c) => c.id),
            detail: `卡片總數不守恆 before=${beforeOwned}, expected=${expectedOwned}, actual=${afterOwned} | actions=[${recentActions.join(',')}]`
          });
          expectedOwned = afterOwned;
        }
        checkFuzzInvariants(run, board, seed, step, recentActions);
      } catch (err) {
        anomalies.push({
          code: 'FUZZ_EXCEPTION',
          severity: 'CRITICAL',
          seed,
          archetypeId: 'oracle_fuzz',
          stageCode: run.getCurrentStage()?.code || '-',
          modKey: null,
          equippedIds: run.equippedCards.filter(Boolean).map((c) => c.id),
          detail: `${err?.message || err} | actions=[${recentActions.join(',')}]`
        });
      }
    }
    if (onProgress) onProgress(r + 1, fuzzRuns, `Fuzzer #${r + 1}/${fuzzRuns}`);
  }

  return { fuzzRuns, totalSteps, actionsExecuted, anomalies };
}

/**
 * Orchestrates the full Universal Oracle Suite (Mode 4).
 */
export function runFullOracleSuite({
  catalog,
  runDeterminism = true,
  runDifferential = true,
  runFuzzer = true,
  seedStart = 9000,
  onProgress = null
}) {
  const anomalies = [];
  let determinism = null;
  let differential = null;
  let fuzzer = null;

  const weightDet = runDeterminism ? 1 : 0;
  const weightDiff = runDifferential ? 2 : 0;
  const weightFuzz = runFuzzer ? 1 : 0;
  const totalWeight = Math.max(1, weightDet + weightDiff + weightFuzz);
  let doneWeight = 0;

  if (runDeterminism) {
    determinism = runDeterminismAudit({
      catalog,
      cases: 8,
      seedStart,
      onProgress: (d, t, label) => onProgress?.(doneWeight + (d / t) * weightDet, totalWeight, label)
    });
    anomalies.push(...determinism.anomalies);
    doneWeight += weightDet;
  }

  if (runDifferential) {
    differential = runDifferentialCardAudit({
      catalog,
      seedsPerCard: 3,
      seedStart: seedStart + 3000,
      onProgress: (d, t, label) => onProgress?.(doneWeight + (d / t) * weightDiff, totalWeight, label)
    });
    anomalies.push(...differential.anomalies);
    doneWeight += weightDiff;
  }

  if (runFuzzer) {
    fuzzer = runShopAlchemyFuzzer({
      catalog,
      fuzzRuns: 6,
      stepsPerRun: 80,
      seedStart: seedStart + 6000,
      onProgress: (d, t, label) => onProgress?.(doneWeight + (d / t) * weightFuzz, totalWeight, label)
    });
    anomalies.push(...fuzzer.anomalies);
    doneWeight += weightFuzz;
  }

  return {
    mode: 'oracles',
    determinism,
    differential,
    fuzzer,
    anomalies
  };
}
