/**
 * Mode 1 Bot decision engine for Pachinchemy headless playtesting.
 * Supports:
 * - 'weighted': archetype card/pack/potion preferences + universal synergy/conflict rules
 * - 'lookahead': empirical mini-rollouts on the upcoming stage (auto-adapts to newly added cards)
 * - 'random': baseline novice / fuzz bot
 */
import { generatePackChoices, getShopRerollCost, getHazardRerollCost } from '../../src/run/shop.js';
import { pickMidModifier, pickBossHazard } from '../../src/rules/modifiers.js';

function isConflictPair(idA, idB, conflictPairs) {
  for (const pair of conflictPairs || []) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    if ((pair[0] === idA && pair[1] === idB) || (pair[0] === idB && pair[1] === idA)) return true;
  }
  return false;
}

function hasConflictWithEquipped(cardId, equippedCards, conflictPairs) {
  for (const c of equippedCards) {
    if (c && isConflictPair(cardId, c.id, conflictPairs)) return true;
  }
  return false;
}

function scoreCardForArchetype(cardDef, archetype, globalCfg, run) {
  if (!cardDef || cardDef.isTestCard) return -999;
  const weights = archetype.cardWeights || {};
  const rarityBonus = globalCfg?.rarityBonus || { N: 0, R: 12, SR: 26, UR: 42, LR: 55 };

  if (archetype.decisionMode === 'random') {
    return 10 + (rarityBonus[cardDef.rarity] || 0) * 0.25;
  }

  let score = weights[cardDef.id] ?? (25 + (rarityBonus[cardDef.rarity] || 0));

  // Boost base card if a refined next tier exists and we already own one copy
  if (cardDef.nextCardId) {
    const ownSame =
      run.equippedCards.some((c) => c && c.id === cardDef.id) ||
      run.backpack.some((c) => c && c.id === cardDef.id);
    if (ownSame) score += 32;
  }

  // Soft synergy: if holding element_array, element stones become extra valuable
  if (run.equippedCards.some((c) => c && c.id === 'element_array') && cardDef.id.startsWith('part_') && cardDef.id.endsWith('_stone')) {
    score += 35;
  }

  // Slight penalty for duplicate non-refinable non-death_alchemy card
  if (cardDef.kind === 'card' && !cardDef.nextCardId && cardDef.id !== 'death_alchemy') {
    const dupEquipped = run.equippedCards.some((c) => c && c.id === cardDef.id);
    if (dupEquipped) score -= 45;
  }

  // Penalize second bullet card unless replacing lower-value one
  if (cardDef.isBullet && run.equippedCards.some((c) => c && c.isBullet && c.id !== cardDef.id)) {
    const curBullet = run.equippedCards.find((c) => c && c.isBullet);
    const curScore = curBullet ? (weights[curBullet.id] ?? (25 + (rarityBonus[curBullet.rarity] || 0))) : 0;
    if (score <= curScore) score -= 60;
  }

  // Conflict penalty
  if (hasConflictWithEquipped(cardDef.id, run.equippedCards, globalCfg?.conflictPairs)) {
    score -= 100;
  }

  // Potions are always moderately useful permanent upgrades
  if (cardDef.kind === 'potion') {
    score = Math.max(score, 34);
  }
  return score;
}

function getEffectiveGoldBudget(run, archetype) {
  if (archetype.goldReserveMin > 0 && archetype.goldReserveCard) {
    const holding = run.equippedCards.some((c) => c && c.id === archetype.goldReserveCard);
    if (holding) {
      return Math.max(0, run.gold - archetype.goldReserveMin);
    }
  }
  return run.gold;
}

function tryAutoAlchemy(run, catalog, archetype, globalCfg) {
  if (archetype.decisionMode === 'random') return false;
  const refineMap = catalog.meta?.refinementMap || {};
  const recipes = catalog.meta?.recipes || [];
  let craftedAny = false;

  const gatherOwned = () => {
    const items = [];
    for (let i = 0; i < run.equippedCards.length; i++) {
      if (run.equippedCards[i]) items.push({ source: 'equipped_slot', key: i, card: run.equippedCards[i] });
    }
    for (const c of run.backpack) {
      items.push({ source: 'buy_backpack', key: c.uid, card: c });
    }
    return items;
  };

  // 1. Strict same-card refinement (max 3 passes per shop visit)
  for (let pass = 0; pass < 3; pass++) {
    const items = gatherOwned();
    let matched = null;
    for (let i = 0; i < items.length && !matched; i++) {
      const a = items[i];
      if (!refineMap[a.card.id]) continue;
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (b.card.id === a.card.id) {
          matched = [a, b];
          break;
        }
      }
    }
    if (!matched) break;
    const [a, b] = matched;
    // Move second item carefully (if both backpack uids, safe; if both slots, safe)
    run.moveToAlchemyInput(a.source, a.key, 0);
    run.moveToAlchemyInput(b.source, b.key, 1);
    const out = run.confirmAlchemy(catalog);
    if (out) {
      run.claimAlchemyOutputToBackpack();
      craftedAny = true;
    } else {
      run.returnAlchemyCardsToBackpack();
      break;
    }
  }

  // 2. Specified recipes (e.g., flame_bullet + ice_bullet -> steam_bullet)
  for (const r of recipes) {
    if (!Array.isArray(r.inputs) || r.inputs.length !== 2) continue;
    const outDef = catalog.byId.get(r.output);
    if (!outDef) continue;
    const outVal = scoreCardForArchetype(outDef, archetype, globalCfg, run);
    const inValA = scoreCardForArchetype(catalog.byId.get(r.inputs[0]), archetype, globalCfg, run);
    const inValB = scoreCardForArchetype(catalog.byId.get(r.inputs[1]), archetype, globalCfg, run);
    if (outVal < Math.max(inValA, inValB)) continue;

    const items = gatherOwned();
    const itemA = items.find((x) => x.card.id === r.inputs[0]);
    const itemB = items.find((x) => x.card.id === r.inputs[1] && x !== itemA);
    if (itemA && itemB) {
      run.moveToAlchemyInput(itemA.source, itemA.key, 0);
      run.moveToAlchemyInput(itemB.source, itemB.key, 1);
      const out = run.confirmAlchemy(catalog);
      if (out) {
        run.claimAlchemyOutputToBackpack();
        craftedAny = true;
      } else {
        run.returnAlchemyCardsToBackpack();
      }
    }
  }

  return craftedAny;
}

function optimizeEquippedSlots(run, catalog, archetype, globalCfg) {
  const conflictPairs = globalCfg?.conflictPairs || [];
  const candidates = [];

  for (let i = 0; i < run.equippedCards.length; i++) {
    if (run.equippedCards[i]) candidates.push(run.equippedCards[i]);
    run.equippedCards[i] = null;
  }
  const keepInBp = [];
  for (const c of run.backpack) {
    if (c.kind === 'card') candidates.push(c);
    else keepInBp.push(c);
  }
  run.backpack = keepInBp;

  if (archetype.decisionMode === 'random') {
    for (const c of candidates) {
      const empty = run.equippedCards.findIndex((s) => !s);
      if (empty >= 0) run.equippedCards[empty] = c;
      else run.addCardToBackpack(c);
    }
    return;
  }

  const scored = candidates
    .map((c) => ({ card: c, score: scoreCardForArchetype(c, archetype, globalCfg, run) }))
    .sort((a, b) => b.score - a.score);

  const selected = [];
  let bulletPicked = false;
  const leftover = [];

  for (const item of scored) {
    if (selected.length >= run.cardSlotCap) {
      leftover.push(item.card);
      continue;
    }
    if (item.card.isBullet && bulletPicked) {
      leftover.push(item.card);
      continue;
    }
    if (hasConflictWithEquipped(item.card.id, selected, conflictPairs)) {
      leftover.push(item.card);
      continue;
    }
    selected.push(item.card);
    if (item.card.isBullet) bulletPicked = true;
  }

  for (let i = 0; i < selected.length; i++) {
    run.equippedCards[i] = selected[i];
  }
  for (const c of leftover) {
    run.addCardToBackpack(c);
  }
}

function buyAndApplyConsumable(run, board, card, archetype, rng, applyPartFn) {
  if (card.kind === 'potion') {
    return run.applyPotion(card) >= 0;
  }
  if (card.kind === 'part' && typeof applyPartFn === 'function') {
    return applyPartFn(run, board, card, archetype, rng);
  }
  return false;
}

function executeLookaheadShop({ run, board, catalog, archetype, globalCfg, rng, applyPartFn, regenerateShopFn, evalStageFn }) {
  const maxCands = archetype.lookaheadCandidates ?? 3;
  const basePower = 0.58;
  const basePins = board.exportPinsState();
  const baseRes = evalStageFn(run.exportSnapshot(basePins), basePins, basePower);
  let bestScore = baseRes.score;

  // Build affordable offer candidates
  const offerCandidates = run.shopOffers
    .map((o, idx) => ({ o, idx }))
    .filter(({ o }) => o && !o.sold && o.card.price <= run.gold && o.card.kind !== 'part')
    .slice(0, maxCands);

  let bestAction = null;
  for (const { o, idx } of offerCandidates) {
    const snap = run.exportSnapshot(basePins);
    if (o.card.kind === 'potion') {
      const g = o.card.params?.targetGroup;
      if (Number.isInteger(g) && g >= 0 && g <= 4) {
        snap.slotPotionBonus[g] += o.card.params?.slotBaseAdd ?? 1;
      }
    } else if (o.card.kind === 'card') {
      const empty = snap.equippedCards.findIndex((s) => !s);
      const ser = catalog.serializeInstance(o.card);
      if (empty >= 0) snap.equippedCards[empty] = ser;
      else snap.equippedCards[snap.equippedCards.length - 1] = ser;
    }
    const trial = evalStageFn(snap, basePins, basePower);
    if (trial.score > bestScore * 1.03) {
      bestScore = trial.score;
      bestAction = { type: 'offer', idx, replaceLast: snap.equippedCards.length > 0 };
    }
  }

  if (bestAction?.type === 'offer') {
    const o = run.shopOffers[bestAction.idx];
    if (o && !o.sold && run.gold >= o.card.price) {
      run.gold -= o.card.price;
      o.sold = true;
      if (o.card.kind === 'potion') {
        run.applyPotion(o.card);
      } else {
        const empty = run.equippedCards.findIndex((s) => !s);
        if (empty >= 0) run.equippedCards[empty] = o.card;
        else {
          const evicted = run.equippedCards[run.cardSlotCap - 1];
          run.equippedCards[run.cardSlotCap - 1] = o.card;
          if (evicted) run.addCardToBackpack(evicted);
        }
      }
    }
  }

  // Also grab any affordable part or card pack if gold remains
  for (const o of run.shopOffers) {
    if (!o || o.sold || o.card.price > run.gold) continue;
    if (o.card.kind === 'part' && typeof applyPartFn === 'function') {
      const ok = applyPartFn(run, board, o.card, archetype, rng);
      if (ok) {
        run.gold -= o.card.price;
        o.sold = true;
      }
    }
  }

  const cardPackIdx = run.shopPacks.findIndex((p) => p && !p.sold && p.kind === 'card' && p.price <= run.gold);
  if (cardPackIdx >= 0 && run.equippedCards.some((s) => !s)) {
    const pk = run.shopPacks[cardPackIdx];
    run.gold -= pk.price;
    pk.sold = true;
    const choices = generatePackChoices(catalog, run.getShopRng(`pack-${cardPackIdx}`), {
      packKind: pk.kind,
      ante: run.getCurrentStage().ante,
      cabinetId: run.cabinet?.id || 'prima_materia',
      makeUid: () => run.nextCardUid()
    });
    if (choices.length) {
      let chosen = choices[0];
      let bestChoiceScore = -1;
      for (const ch of choices) {
        const snap = run.exportSnapshot(board.exportPinsState());
        const empty = snap.equippedCards.findIndex((s) => !s);
        if (empty >= 0) snap.equippedCards[empty] = catalog.serializeInstance(ch);
        const tr = evalStageFn(snap, board.exportPinsState(), basePower);
        if (tr.score > bestChoiceScore) {
          bestChoiceScore = tr.score;
          chosen = ch;
        }
      }
      const empty = run.equippedCards.findIndex((s) => !s);
      if (empty >= 0) run.equippedCards[empty] = chosen;
      else run.addCardToBackpack(chosen);
    }
  }

  // Simple shop reroll if still holding spare stones and no empty slots issue
  if (run.redStoneCurrency >= 3 && run.currentStageIndex < 13 && run.gold >= 10) {
    const cost = getShopRerollCost(run.shopRerollCount);
    if (run.redStoneCurrency - cost >= 2) {
      run.redStoneCurrency -= cost;
      run.shopRerollCount += 1;
      regenerateShopFn(`reroll-${run.shopRerollCount}`);
    }
  }

  tryAutoAlchemy(run, catalog, archetype, globalCfg);
}

export function executeShopPhase({
  run,
  board,
  catalog,
  archetype,
  globalCfg = {},
  rng,
  applyPartFn,
  regenerateShopFn,
  evalStageFn = null
}) {
  const stageDef = run.getCurrentStage();

  // Hazard reroll for crippling modifiers
  if (archetype.decisionMode !== 'random' && stageDef.type !== 'small' && stageDef.modifier) {
    const crippleList = [
      ...(globalCfg?.cripplingModifiers?.default || []),
      ...(globalCfg?.cripplingModifiers?.[archetype.id] || [])
    ];
    const hCost = getHazardRerollCost(stageDef.type, run.hazardRerollCount);
    const minStones = globalCfg?.rerollThresholds?.minStonesForHazardReroll ?? 2;
    if (crippleList.includes(stageDef.modifier.key) && run.redStoneCurrency >= Math.max(hCost, minStones)) {
      run.redStoneCurrency -= hCost;
      run.hazardRerollCount += 1;
      const curKey = stageDef.modifier.key;
      const hrng = run.getShopRng(`hz-${run.hazardRerollCount}`);
      stageDef.modifier = stageDef.type === 'boss'
        ? pickBossHazard(hrng, curKey)
        : pickMidModifier(hrng, curKey);
    }
  }

  if (archetype.decisionMode === 'lookahead' && typeof evalStageFn === 'function') {
    executeLookaheadShop({ run, board, catalog, archetype, globalCfg, rng, applyPartFn, regenerateShopFn, evalStageFn });
    return;
  }

  // Random baseline bot
  if (archetype.decisionMode === 'random') {
    const buyableOffers = run.shopOffers.filter((o) => o && !o.sold && o.card.price <= run.gold);
    if (buyableOffers.length && rng.next() < 0.75) {
      const pick = buyableOffers[rng.int(buyableOffers.length)];
      if (pick.card.kind === 'card') {
        run.gold -= pick.card.price;
        pick.sold = true;
        run.addCardToBackpack(pick.card);
      } else if (buyAndApplyConsumable(run, board, pick.card, archetype, rng, applyPartFn)) {
        run.gold -= pick.card.price;
        pick.sold = true;
      }
    }
    const buyablePacks = run.shopPacks
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p && !p.sold && p.price <= run.gold);
    if (buyablePacks.length && rng.next() < 0.55) {
      const { p, idx } = buyablePacks[rng.int(buyablePacks.length)];
      run.gold -= p.price;
      p.sold = true;
      const choices = generatePackChoices(catalog, run.getShopRng(`pack-${idx}`), {
        packKind: p.kind,
        ante: stageDef.ante,
        cabinetId: run.cabinet?.id || 'prima_materia',
        makeUid: () => run.nextCardUid()
      });
      if (choices.length) {
        const ch = choices[rng.int(choices.length)];
        if (ch.kind === 'card') run.addCardToBackpack(ch);
        else buyAndApplyConsumable(run, board, ch, archetype, rng, applyPartFn);
      }
    }
    optimizeEquippedSlots(run, catalog, archetype, globalCfg);
    return;
  }

  // Weighted archetype bot: refine first, then shop loop (up to 1 reroll)
  tryAutoAlchemy(run, catalog, archetype, globalCfg);
  optimizeEquippedSlots(run, catalog, archetype, globalCfg);

  for (let shopRound = 0; shopRound < 2; shopRound++) {
    let boughtSomething = false;
    // Rank affordable single offers
    for (let step = 0; step < 4; step++) {
      const budget = getEffectiveGoldBudget(run, archetype);
      const ranked = run.shopOffers
        .map((o, idx) => ({ o, idx, val: o && !o.sold ? scoreCardForArchetype(o.card, archetype, globalCfg, run) : -999 }))
        .filter(({ o, val }) => o && !o.sold && o.card.price <= budget && val >= 42)
        .sort((a, b) => b.val - a.val);
      if (!ranked.length) break;

      const pick = ranked[0].o;
      if (pick.card.kind === 'card') {
        run.gold -= pick.card.price;
        pick.sold = true;
        run.addCardToBackpack(pick.card);
        boughtSomething = true;
        tryAutoAlchemy(run, catalog, archetype, globalCfg);
        optimizeEquippedSlots(run, catalog, archetype, globalCfg);
      } else {
        const ok = buyAndApplyConsumable(run, board, pick.card, archetype, rng, applyPartFn);
        if (ok) {
          run.gold -= pick.card.price;
          pick.sold = true;
          boughtSomething = true;
        } else {
          // Cannot apply (e.g. max steam jets or all split); stop considering it
          pick.sold = false;
          break;
        }
      }
    }

    // Consider booster packs with remaining budget
    const packPref = archetype.packPreference || globalCfg?.defaultPackPreference || { card: 1.2, part: 1.0, potion: 0.9 };
    const availPacks = run.shopPacks
      .map((p, idx) => ({ p, idx, score: packPref[p.kind] ?? 1.0 }))
      .filter(({ p }) => p && !p.sold && p.price <= getEffectiveGoldBudget(run, archetype))
      .sort((a, b) => b.score - a.score);
    if (availPacks.length) {
      const { p, idx } = availPacks[0];
      run.gold -= p.price;
      p.sold = true;
      boughtSomething = true;
      const choices = generatePackChoices(catalog, run.getShopRng(`pack-${idx}`), {
        packKind: p.kind,
        ante: stageDef.ante,
        cabinetId: run.cabinet?.id || 'prima_materia',
        makeUid: () => run.nextCardUid()
      });
      if (choices.length) {
        const bestChoice = choices
          .map((c) => ({ c, v: scoreCardForArchetype(c, archetype, globalCfg, run) }))
          .sort((a, b) => b.v - a.v)[0].c;
        if (bestChoice.kind === 'card') {
          run.addCardToBackpack(bestChoice);
          tryAutoAlchemy(run, catalog, archetype, globalCfg);
          optimizeEquippedSlots(run, catalog, archetype, globalCfg);
        } else {
          buyAndApplyConsumable(run, board, bestChoice, archetype, rng, applyPartFn);
        }
      }
    }

    // Optionally reroll shelf if we still have money and enough stones (preserve stones for Boss)
    if (shopRound === 0 && !boughtSomething) {
      const rCost = getShopRerollCost(run.shopRerollCount);
      const minStones = globalCfg?.rerollThresholds?.minStonesForShopReroll ?? 2;
      const reserve = stageDef.index >= 12 ? (globalCfg?.rerollThresholds?.reserveStonesBeforeBoss ?? 3) : 1;
      if (
        run.redStoneCurrency >= Math.max(rCost, minStones) &&
        run.redStoneCurrency - rCost >= reserve &&
        getEffectiveGoldBudget(run, archetype) >= 8
      ) {
        run.redStoneCurrency -= rCost;
        run.shopRerollCount += 1;
        regenerateShopFn(`reroll-${run.shopRerollCount}`);
        continue;
      }
    }
    break;
  }

  // Sell excess low-value backpack cards if strapped for gold (keep refinement candidates)
  if (run.backpack.length > 4) {
    const bpSorted = run.backpack.slice().sort(
      (a, b) => scoreCardForArchetype(a, archetype, globalCfg, run) - scoreCardForArchetype(b, archetype, globalCfg, run)
    );
    for (const c of bpSorted) {
      if (run.backpack.length <= 4) break;
      const isRefineCandidate = c.nextCardId && (
        run.equippedCards.some((e) => e && e.id === c.id) ||
        run.backpack.filter((b) => b.id === c.id).length >= 2
      );
      if (!isRefineCandidate) {
        run.sellFromBackpack(c.uid);
      }
    }
  }
}

export function chooseLaunchPower(archetype, stageDef, rng) {
  const range = Array.isArray(archetype.launchPowerRange) && archetype.launchPowerRange.length === 2
    ? archetype.launchPowerRange
    : [0.35, 0.85];
  const base = range[0] + rng.next() * (range[1] - range[0]);
  return Math.max(0.05, Math.min(1.0, Number(base.toFixed(2))));
}

export function chooseSettlementReward(choices, run, archetype, globalCfg, rng) {
  if (!Array.isArray(choices) || !choices.length) return null;
  if (archetype.decisionMode === 'random') {
    return choices[rng.int(choices.length)];
  }
  return choices
    .map((c) => ({ c, v: scoreCardForArchetype(c, archetype, globalCfg, run) }))
    .sort((a, b) => b.v - a.v)[0].c;
}
