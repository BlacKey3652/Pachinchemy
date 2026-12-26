/**
 * Top HUD controller: Combat <-> Arc Map orb-glide carousel + Boss portrait / P3 full-HUD banner
 * + armored Boss percentage HP bar + long-press modifier inspection.
 */
import { SVG_TARGET, SVG_BLOOD_DROP, SVG_CROSSHAIR_HOME, SVG_BACK_ARROW } from './icons.js';
import { createNumberRoller } from './number-roller.js';

export function createHudController({
  run,
  onInspectStage,
  onMapStep,
  getPhoneDims,
  getStageSnapshot
}) {
  const hud = document.getElementById('topHud');
  const scoreNowEl = document.getElementById('scoreNow');
  const anteTextEl = document.getElementById('anteText');
  const hpTrackEl = document.getElementById('hpTrack');
  const hpDrainTrailEl = document.getElementById('hpDrainTrail');
  const hpFillEl = document.getElementById('hpFill');
  const leftBtn = document.getElementById('btnHudLeft');
  const arcStage = document.getElementById('arcStage');
  const arcNodesEl = document.getElementById('arcNodes');
  const rightTargetVal = document.getElementById('rightTargetVal');
  const targetIcon = document.getElementById('targetIcon');
  const bossHpRemEl = document.getElementById('bossHpRem');
  const scoreTargetEl = document.getElementById('scoreTarget');

  let hudMapOpen = false;
  let mapFocus = 0;
  let lastNotch = -1;
  let arcNodeEls = [];
  let holdTimer = null;
  let holdTriggered = false;
  let arcDrag = false;
  let arcStartX = 0;
  let arcStartFocus = 0;
  let arcRawFocus = 0;
  let arcDraggingMoved = false;

  // Visual Boss HP & Normal Score lag cleanly behind logic until cascades/beams land.
  let visualBossHp = null;
  let visualBossMaxHp = null;
  let projectedBossHp = null;
  let visualNormalScore = 0;

  // Damage/drain trail state (FB-033)
  let barPct = 0;
  let trailPct = 0;
  let drainDelay = 0;
  let lastWasBossCombat = false;
  let lastFocusedTargetIdx = -1;

  // Low-cost generic numeric rollers (FB-032)
  const scoreRoller = createNumberRoller({
    initial: 0,
    duration: 0.26,
    onRender: (txt) => { scoreNowEl.textContent = txt; }
  });
  const targetRoller = createNumberRoller({
    initial: 120,
    duration: 0.24,
    onRender: (txt) => { scoreTargetEl.textContent = txt; }
  });
  const bossRemRoller = createNumberRoller({
    initial: 0,
    duration: 0.32,
    onRender: (txt) => { if (bossHpRemEl) bossHpRemEl.textContent = txt; }
  });

  function hideDrainTrail() {
    if (!hpDrainTrailEl) return;
    hpDrainTrailEl.style.opacity = '0';
    hpDrainTrailEl.style.width = '0%';
  }

  function applyBarPercent(nextPct, immediateDrop = false) {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(nextPct) ? nextPct : 0));
    const isDrop = clamped < barPct - 1e-4;
    const isGain = clamped > barPct + 1e-4;
    if (isDrop && immediateDrop) {
      trailPct = Math.max(trailPct, barPct);
      drainDelay = 0.36;
      hpFillEl.classList.add('no-transition');
      hpFillEl.style.width = `${clamped.toFixed(3)}%`;
      void hpFillEl.offsetWidth;
      hpFillEl.classList.remove('no-transition');
      if (hpDrainTrailEl) {
        hpDrainTrailEl.style.opacity = '1';
        hpDrainTrailEl.style.width = `${trailPct.toFixed(3)}%`;
      }
    } else if (isGain) {
      // FB-048: Positive increase (score gain or Boss heal) must NEVER expose white trail ahead of #hpFill transition
      if (trailPct <= clamped + 0.05) {
        trailPct = clamped;
        drainDelay = 0;
        hideDrainTrail();
      } else if (hpDrainTrailEl) {
        hpDrainTrailEl.style.opacity = '1';
        hpDrainTrailEl.style.width = `${trailPct.toFixed(3)}%`;
      }
      hpFillEl.style.width = `${clamped.toFixed(3)}%`;
    } else if (isDrop) {
      hpFillEl.style.width = `${clamped.toFixed(3)}%`;
    }
    barPct = clamped;
  }

  function resetBarImmediate(pct) {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
    barPct = clamped;
    trailPct = clamped;
    drainDelay = 0;
    hpFillEl.classList.add('no-transition');
    hpFillEl.style.width = `${clamped.toFixed(2)}%`;
    hideDrainTrail();
    void hpFillEl.offsetWidth;
    hpFillEl.classList.remove('no-transition');
  }

  function initNodes() {
    arcNodesEl.innerHTML = '';
    arcNodeEls = run.stages.map((s, i) => {
      const el = document.createElement('div');
      el.className = 'arc-node animating';
      el.innerHTML = `<span class="stage-orb orb-${s.type}"></span><span class="arc-node-code">${s.code}</span>`;

      el.addEventListener('pointerdown', () => {
        holdTriggered = false;
        clearTimeout(holdTimer);
        const showMap = run.macroMode === 'buy' || hudMapOpen;
        const currIdx = run.currentStageIndex;
        const canInspect = (!showMap && i === currIdx) || (showMap && Math.round(mapFocus) === i);
        if (!canInspect || s.type === 'small') return;
        holdTimer = setTimeout(() => {
          if (arcDraggingMoved) return;
          holdTriggered = true;
          onInspectStage(run.stages[i]);
        }, 280);
      });
      const cancelHold = () => clearTimeout(holdTimer);
      el.addEventListener('pointerup', cancelHold);
      el.addEventListener('pointerleave', cancelHold);
      el.addEventListener('pointercancel', cancelHold);

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (arcDraggingMoved || holdTriggered) {
          holdTriggered = false;
          return;
        }
        const showMap = run.macroMode === 'buy' || hudMapOpen;
        if (!showMap) {
          mapFocus = run.currentStageIndex;
          lastNotch = Math.round(mapFocus);
          hudMapOpen = true;
          update();
          return;
        }
        if (Math.round(mapFocus) !== i) {
          mapFocus = i;
          if (lastNotch !== i) {
            lastNotch = i;
            onMapStep?.();
          }
          layoutArcMap(true);
        } else if (s.type !== 'small') {
          onInspectStage(run.stages[i]);
        }
      });

      arcNodesEl.appendChild(el);
      return el;
    });
  }

  function layoutArcMap(animate = true) {
    const { w, h } = getPhoneDims();
    const showMap = run.macroMode === 'buy' || hudMapOpen;
    const currIdx = run.currentStageIndex;
    const snapped = Math.max(0, Math.min(run.stages.length - 1, Math.round(mapFocus)));

    const arcCenterX = w * 0.5;
    const arcCenterY = h * 0.5;
    const stepX = w <= 365 ? 38 : 43;
    const combatOrbX = 30;
    const combatOrbY = (h - 18) / 2 + 2;

    run.stages.forEach((s, i) => {
      const el = arcNodeEls[i];
      if (!el) return;
      el.classList.toggle('animating', animate);
      const isDone = i < currIdx;
      const isCurr = i === currIdx;
      el.classList.toggle('done', isDone);
      el.classList.toggle('curr-stage', isCurr);
      el.classList.toggle('preview-focus', showMap && i === snapped);

      const orb = el.querySelector('.stage-orb');
      const icon = isDone ? '✓' : (s.modifier?.icon || (s.type === 'boss' ? '👑' : ''));
      orb.textContent = icon;
      const codeEl = el.querySelector('.arc-node-code');

      if (!showMap) {
        if (isCurr) {
          el.style.transform = `translate3d(${combatOrbX}px, ${combatOrbY.toFixed(1)}px, 0) scale(0.92)`;
          el.style.opacity = '1';
          el.style.zIndex = '10';
          el.style.pointerEvents = 'auto';
        } else {
          const dir = i < currIdx ? -1 : 1;
          el.style.transform = `translate3d(${combatOrbX + dir * 10}px, ${(combatOrbY + 4).toFixed(1)}px, 0) scale(0.35)`;
          el.style.opacity = '0';
          el.style.zIndex = '1';
          el.style.pointerEvents = 'none';
        }
        codeEl.style.opacity = '0';
      } else {
        const rel = i - mapFocus;
        const absRel = Math.abs(rel);
        const x = arcCenterX + rel * stepX;
        const y = arcCenterY + rel * rel * 3.1;
        const scale = Math.max(0.46, 1 - absRel * 0.25);

        let opacity = 0;
        if (absRel <= 2.05) opacity = Math.max(0.36, 1 - absRel * 0.27);
        else if (absRel < 2.45) opacity = ((2.45 - absRel) / 0.4) * 0.36;

        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(10 - Math.round(absRel * 3));
        el.style.pointerEvents = absRel <= 2.15 ? 'auto' : 'none';
        codeEl.style.opacity = absRel < 0.38 ? '1' : '0';
      }
    });

    updateRightPanel();
  }

  function updateRightPanel() {
    const showMap = run.macroMode === 'buy' || hudMapOpen;
    const currIdx = run.currentStageIndex;
    const focusedIdx = showMap ? Math.max(0, Math.min(run.stages.length - 1, Math.round(mapFocus))) : currIdx;
    const s = run.stages[focusedIdx];
    const snap = getStageSnapshot?.();
    const isBossCombat = !showMap && s.type === 'boss';

    const nextIconHtml = s.type === 'boss' ? SVG_BLOOD_DROP : SVG_TARGET;
    if (targetIcon.dataset.kind !== s.type) {
      targetIcon.dataset.kind = s.type;
      targetIcon.innerHTML = nextIconHtml;
    }
    if (s.type === 'boss') {
      const maxHp = (isBossCombat && snap?.boss) ? (visualBossMaxHp !== null ? visualBossMaxHp : snap.boss.maxHp) : s.target;
      const rem = (isBossCombat && snap?.boss) ? (visualBossHp !== null ? visualBossHp : snap.boss.hp) : maxHp;
      if (isBossCombat && snap?.boss) {
        if (!lastWasBossCombat) {
          // Switching from Arc Map -> Boss Combat: roll remaining HP upward from ~35% of remaining HP (FB-032)
          const startFrom = Math.round(Math.max(0, rem) * 0.35);
          bossRemRoller.setTarget(Math.max(0, Math.round(rem)), { startFrom, duration: 0.34 });
        } else {
          bossRemRoller.setTarget(Math.max(0, Math.round(rem)), { duration: 0.24 });
        }
      }
      if (focusedIdx !== lastFocusedTargetIdx) {
        targetRoller.setTarget(maxHp, { duration: 0.24 });
      } else {
        targetRoller.setTarget(maxHp, { duration: 0.18 });
      }
    } else {
      if (focusedIdx !== lastFocusedTargetIdx) {
        targetRoller.setTarget(s.target, { duration: 0.24 });
      } else {
        targetRoller.setTarget(s.target, { duration: 0.18 });
      }
    }
    lastFocusedTargetIdx = focusedIdx;
    lastWasBossCombat = isBossCombat && Boolean(snap?.boss);

    rightTargetVal.classList.toggle('show-boss-rem', isBossCombat && Boolean(snap?.boss));
    rightTargetVal.classList.toggle('is-boss', s.type === 'boss');
    rightTargetVal.classList.toggle('is-preview', showMap && focusedIdx !== currIdx);
    hud.classList.toggle('map-focus-boss', showMap && s.type === 'boss');

    if (run.macroMode === 'buy') {
      if (leftBtn.dataset.mode !== 'buy') {
        leftBtn.dataset.mode = 'buy';
        leftBtn.innerHTML = SVG_CROSSHAIR_HOME;
      }
      leftBtn.title = '回到當前關卡置中';
      leftBtn.classList.toggle('at-current', focusedIdx === currIdx);
    } else {
      if (leftBtn.dataset.mode !== 'play') {
        leftBtn.dataset.mode = 'play';
        leftBtn.innerHTML = SVG_BACK_ARROW;
      }
      leftBtn.title = '返回戰況';
      leftBtn.classList.remove('at-current');
    }
  }

  function update() {
    const showMap = run.macroMode === 'buy' || hudMapOpen;
    const currStage = run.getCurrentStage();
    const snap = getStageSnapshot?.();
    const isBoss = currStage.type === 'boss';
    const isFever = snap?.phase === 'fever';
    const bossCombat = isBoss && !showMap;
    const armor = bossCombat && snap?.boss ? snap.boss.armor : 0;

    hud.classList.toggle('hud-map-mode', showMap);
    hud.classList.toggle('is-boss-combat', bossCombat);
    hud.classList.toggle('boss-shielded', bossCombat && armor === 1);
    hud.classList.toggle('boss-shielded-2', bossCombat && armor >= 2);
    hud.classList.toggle('boss-fever', bossCombat && isFever);

    anteTextEl.textContent = isBoss ? (currStage.bossName || '黃銅鍋爐偶') : currStage.code;
    if (!isBoss) {
      const targetScore = snap?.phase === 'ready' ? (snap?.score ?? 0) : visualNormalScore;
      if (snap?.phase === 'ready') {
        visualNormalScore = targetScore;
        scoreRoller.snap(targetScore);
      } else {
        scoreRoller.setTarget(targetScore, { duration: 0.24 });
      }
    }

    hpTrackEl.classList.toggle('is-boss', isBoss);
    hpTrackEl.classList.toggle('boss-armored', isBoss && armor === 1);
    hpTrackEl.classList.toggle('boss-armored-2', isBoss && armor >= 2);
    hpFillEl.classList.toggle('boss', isBoss);

    if (isBoss && snap?.boss) {
      const rem = visualBossHp !== null ? visualBossHp : snap.boss.hp;
      const maxHp = visualBossMaxHp !== null ? visualBossMaxHp : snap.boss.maxHp;
      const pct = maxHp > 0 ? Math.max(0, Math.min(100, (rem / maxHp) * 100)) : 0;
      applyBarPercent(pct, false);
    } else {
      const pct = currStage.target > 0
        ? Math.max(0, Math.min(100, (visualNormalScore / currStage.target) * 100))
        : 0;
      applyBarPercent(pct, false);
    }

    layoutArcMap(true);
  }

  function syncBossVisualHp(hp, maxHp) {
    visualBossHp = hp;
    visualBossMaxHp = maxHp;
    projectedBossHp = hp;
    bossRemRoller.snap(Math.max(0, Math.round(hp)));
    const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
    resetBarImmediate(pct);
    update();
  }

  function syncNormalVisualScore(score) {
    visualNormalScore = Number.isFinite(score) ? score : 0;
    scoreRoller.snap(visualNormalScore);
    const currStage = run.getCurrentStage();
    const pct = currStage.target > 0 ? Math.max(0, Math.min(100, (visualNormalScore / currStage.target) * 100)) : 0;
    resetBarImmediate(pct);
    update();
  }

  function applyVisualScoreDelta(delta) {
    const snap = getStageSnapshot?.();
    if (!snap || snap.isBoss) return;
    const prev = visualNormalScore;
    visualNormalScore = Math.max(0, prev + delta);
    scoreRoller.setTarget(visualNormalScore, { duration: 0.24 });
    const currStage = run.getCurrentStage();
    const nextPct = currStage.target > 0
      ? Math.max(0, Math.min(100, (visualNormalScore / currStage.target) * 100))
      : 0;
    // Negative delta (forbidden_stone) exposes white drain trail & shakes score text (FB-033 / FB-053)
    if (delta < 0 && scoreNow) {
      scoreNow.classList.remove('score-hurt-shake');
      void scoreNow.offsetWidth;
      scoreNow.classList.add('score-hurt-shake');
    }
    applyBarPercent(nextPct, delta < 0);
  }

  /**
   * Reserves the Boss HP slice for an outgoing beam and returns the exact center ratio
   * of the white drain segment this beam will carve out (FB-033).
   * Negative delta (forbidden_stone heal) aims at current HP bar edge without reserving drain.
   */
  function reserveBossBeamTarget(damage) {
    const snap = getStageSnapshot?.();
    if (!snap?.boss) return 0.5;
    const maxHp = visualBossMaxHp !== null ? visualBossMaxHp : snap.boss.maxHp;
    if (!maxHp || maxHp <= 0) return 0.5;
    const curVis = visualBossHp !== null ? visualBossHp : snap.boss.maxHp;
    if (damage < 0) {
      return Math.max(0.03, Math.min(0.97, curVis / maxHp));
    }
    if (projectedBossHp === null || projectedBossHp > curVis) {
      projectedBossHp = curVis;
    }
    const minHp = snap.boss.hpLocked ? 1 : 0;
    const beforeHp = projectedBossHp;
    const afterHp = Math.max(minHp, beforeHp - Math.max(0, damage));
    projectedBossHp = afterHp;
    const midHp = (beforeHp + afterHp) * 0.5;
    return Math.max(0.03, Math.min(0.97, midHp / maxHp));
  }

  function applyVisualBossDamage(dmg, tier = 1) {
    const snap = getStageSnapshot?.();
    if (!snap?.boss) return;
    if (visualBossHp === null) visualBossHp = snap.boss.maxHp;
    visualBossMaxHp = snap.boss.maxHp;

    if (dmg < 0) {
      // Forbidden stone heal: linear positive increase, no white drain bar
      visualBossHp = Math.min(snap.boss.maxHp, visualBossHp + Math.abs(dmg));
      bossRemRoller.setTarget(Math.max(0, Math.round(visualBossHp)), { duration: 0.24 });
      const pct = visualBossMaxHp > 0 ? Math.max(0, Math.min(100, (visualBossHp / visualBossMaxHp) * 100)) : 0;
      applyBarPercent(pct, false);
      update();
      return;
    }

    const minHp = snap.boss.hpLocked ? 1 : 0;
    visualBossHp = Math.max(minHp, Math.max(snap.boss.hp, visualBossHp - dmg));
    if (projectedBossHp !== null && projectedBossHp > visualBossHp) {
      projectedBossHp = visualBossHp;
    }
    bossRemRoller.setTarget(Math.max(0, Math.round(visualBossHp)), { duration: 0.24 });
    const pct = visualBossMaxHp > 0 ? Math.max(0, Math.min(100, (visualBossHp / visualBossMaxHp) * 100)) : 0;
    applyBarPercent(pct, true);

    hud.classList.remove('hit-shake-1', 'hit-shake-2', 'hit-shake-3');
    void hud.offsetWidth;
    const cls = tier >= 3 ? 'hit-shake-3' : tier === 2 ? 'hit-shake-2' : 'hit-shake-1';
    hud.classList.add(cls);
    update();
  }

  function tick(dtSec, speedMult = 1) {
    scoreRoller.update(dtSec, speedMult);
    targetRoller.update(dtSec, 1);
    bossRemRoller.update(dtSec, speedMult);

    if (trailPct > barPct + 0.05) {
      if (drainDelay > 0) {
        drainDelay = Math.max(0, drainDelay - dtSec * speedMult);
      } else {
        // Smooth ease-out drain (~0.36s feel)
        const rate = 1 - Math.exp(-dtSec * speedMult * 8.2);
        trailPct += (barPct - trailPct) * rate;
        if (trailPct - barPct < 0.08) {
          trailPct = barPct;
          hideDrainTrail();
        } else if (hpDrainTrailEl) {
          hpDrainTrailEl.style.opacity = '1';
          hpDrainTrailEl.style.width = `${trailPct.toFixed(2)}%`;
        }
      }
    }
  }

  function setMapOpen(open) {
    hudMapOpen = Boolean(open);
    if (hudMapOpen) {
      mapFocus = run.currentStageIndex;
      lastNotch = Math.round(mapFocus);
    }
    update();
  }

  function centerOnCurrentStage() {
    const target = run.currentStageIndex;
    if (lastNotch !== target) {
      lastNotch = target;
      onMapStep?.();
    }
    mapFocus = target;
    layoutArcMap(true);
  }

  function rebuild() {
    initNodes();
    mapFocus = run.currentStageIndex;
    visualBossHp = null;
    visualBossMaxHp = null;
    projectedBossHp = null;
    visualNormalScore = 0;
    lastWasBossCombat = false;
    lastFocusedTargetIdx = -1;
    scoreRoller.snap(0);
    targetRoller.snap(run.getCurrentStage().target);
    resetBarImmediate(0);
    update();
  }

  // Bind events
  anteTextEl.addEventListener('click', (e) => {
    e.stopPropagation();
    mapFocus = run.currentStageIndex;
    hudMapOpen = true;
    update();
  });

  leftBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (run.macroMode === 'buy') {
      centerOnCurrentStage();
    } else {
      hudMapOpen = false;
      update();
    }
  });

  arcStage.addEventListener('pointerdown', (e) => {
    const showMap = run.macroMode === 'buy' || hudMapOpen;
    if (!showMap) return;
    arcDrag = true;
    arcDraggingMoved = false;
    arcStartX = e.clientX;
    arcStartFocus = mapFocus;
    arcRawFocus = mapFocus;
    arcStage.classList.add('dragging');
    try { arcStage.setPointerCapture(e.pointerId); } catch {}
  });

  arcStage.addEventListener('pointermove', (e) => {
    if (!arcDrag) return;
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      endArcDrag();
      return;
    }
    const dx = e.clientX - arcStartX;
    if (Math.abs(dx) > 4) {
      arcDraggingMoved = true;
      clearTimeout(holdTimer);
    }
    const stepX = getPhoneDims().w <= 365 ? 38 : 43;
    const raw = arcStartFocus - dx / stepX;
    const maxI = run.stages.length - 1;
    arcRawFocus = raw;
    if (raw < 0) mapFocus = raw * 0.3;
    else if (raw > maxI) mapFocus = maxI + (raw - maxI) * 0.3;
    else mapFocus = raw - 0.19 * Math.sin(2 * Math.PI * raw);
    const notch = Math.max(0, Math.min(maxI, Math.round(mapFocus)));
    if (notch !== lastNotch) {
      lastNotch = notch;
      onMapStep?.();
    }
    layoutArcMap(false);
  });

  function endArcDrag() {
    if (!arcDrag) return;
    arcDrag = false;
    arcStage.classList.remove('dragging');
    mapFocus = Math.max(0, Math.min(run.stages.length - 1, Math.round(arcRawFocus)));
    layoutArcMap(true);
    setTimeout(() => { arcDraggingMoved = false; }, 0);
  }
  arcStage.addEventListener('pointerup', endArcDrag);
  arcStage.addEventListener('pointercancel', endArcDrag);
  arcStage.addEventListener('lostpointercapture', endArcDrag);

  let wheelLock = 0;
  arcStage.addEventListener('wheel', (e) => {
    if (run.macroMode !== 'buy' && !hudMapOpen) return;
    e.preventDefault();
    const now = Date.now();
    if (now - wheelLock < 120) return;
    wheelLock = now;
    const dir = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
    const next = Math.max(0, Math.min(run.stages.length - 1, Math.round(mapFocus) + dir));
    if (next !== lastNotch) {
      lastNotch = next;
      onMapStep?.();
    }
    mapFocus = next;
    layoutArcMap(true);
  }, { passive: false });

  initNodes();

  function getBossVisualHpRatio() {
    const snap = getStageSnapshot?.();
    if (!snap?.boss) return 0.5;
    const rem = visualBossHp !== null ? visualBossHp : snap.boss.hp;
    const maxHp = visualBossMaxHp !== null ? visualBossMaxHp : snap.boss.maxHp;
    if (!maxHp || maxHp <= 0) return 0;
    return Math.max(0, Math.min(1, rem / maxHp));
  }

  return {
    update,
    tick,
    rebuild,
    setMapOpen,
    isMapOpen: () => hudMapOpen,
    centerOnCurrentStage,
    syncBossVisualHp,
    syncNormalVisualScore,
    applyVisualScoreDelta,
    reserveBossBeamTarget,
    applyVisualBossDamage,
    getBossVisualHpRatio,
    layoutArcMap
  };
}
