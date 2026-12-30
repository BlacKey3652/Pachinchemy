/**
 * Top playfield status bar <-> slim 18px peek strip controller.
 * Includes adaptive narrow-screen pip compression and smooth P1 -> P2 stone pouch glide.
 */
export function createStatusBarController({ getPhoneDims }) {
  const bar = document.getElementById('boardStatusBar');
  const phaseEl = document.getElementById('bsbPhase');
  const goldEl = document.getElementById('bsbGoldBar');
  const pouchEl = document.getElementById('bsbStonePouch');
  const extraFlashEl = document.getElementById('bsbExtraFlash');
  const shopStonesEl = document.getElementById('bsbShopStones');
  const feverEl = document.getElementById('bsbFeverLights');
  const rightEl = document.getElementById('bsbRight');
  const menuBtnEl = document.getElementById('btnHudMenu');
  const iconStripEl = document.getElementById('stageIconStrip');
  const dimMaskEl = document.getElementById('boardDimMask');

  let lastPouchHtml = '';
  let lastRightHtml = '';
  let lastFeverHtml = '';
  let lastShopStoneHtml = '';
  let prevPhase = null;
  let prevHighFever = false;
  let currentSpeedMult = 1;

  phaseEl?.addEventListener('animationend', () => {
    phaseEl.classList.remove('phase-flip');
  });

  function setSpeedMult(mult = 1) {
    currentSpeedMult = mult;
    phaseEl?.getAnimations?.().forEach((a) => { a.playbackRate = mult; });
  }

  function triggerPhaseFlip() {
    if (!phaseEl) return;
    phaseEl.classList.remove('phase-flip');
    void phaseEl.offsetWidth;
    phaseEl.classList.add('phase-flip');
    setSpeedMult(currentSpeedMult);
  }

  function ensureGoldPips(req) {
    if (Number(goldEl.dataset.req) === req) return;
    goldEl.dataset.req = String(req);
    goldEl.innerHTML = '';
    for (let i = 0; i < req; i++) {
      const pip = document.createElement('span');
      pip.className = 'gold-pip';
      goldEl.appendChild(pip);
    }
  }

  function updateGoldPips(req, lit) {
    ensureGoldPips(req);
    const kids = goldEl.children;
    for (let i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('on', i < lit);
    }
  }

  function renderStonePouch(stageState, isCatalystRelease, forbiddenCount = 0) {
    // FB-053: Forbidden stone purple-red mode (no '禁' text, no hollow dots)
    if (forbiddenCount > 0) {
      pouchEl.classList.remove('at-cap');
      pouchEl.classList.add('is-forbidden');
      const count = isCatalystRelease
        ? Math.max(0, stageState?.forbiddenRemaining ?? forbiddenCount)
        : forbiddenCount;
      let html;
      if (count <= 3) {
        const shown = Math.max(0, count);
        html = Array.from({ length: shown }, () => `<span class="ruby-pip forbidden"></span>`).join('');
      } else {
        html = `<span class="ruby-pip forbidden"></span><span>${count}</span>`;
      }
      if (html !== lastPouchHtml) {
        lastPouchHtml = html;
        pouchEl.innerHTML = html;
      }
      return;
    }

    pouchEl.classList.remove('is-forbidden');
    const econ = stageState.economy;
    const cap = econ.stageRedStoneCap;
    const isUnlimited = cap === null || (isCatalystRelease && stageState.catalystDisplayUnlimited);
    const isFull = !isUnlimited && !isCatalystRelease && econ.stageRedStone >= cap;

    pouchEl.classList.toggle('at-cap', isFull);

    let html = '';
    if (isUnlimited) {
      const val = isCatalystRelease ? stageState.catalystRemaining : econ.stageRedStone;
      html = `<span class="ruby-pip filled"></span><span>${val}</span>`;
    } else if (cap === 3) {
      const lit = isCatalystRelease ? stageState.catalystRemaining : econ.stageRedStone;
      html = [0, 1, 2].map((i) => `<span class="ruby-pip${i < lit ? ' filled' : ''}"></span>`).join('');
    } else {
      const cur = isCatalystRelease ? stageState.catalystRemaining : econ.stageRedStone;
      const denom = isCatalystRelease ? stageState.catalystTotal : cap;
      html = `<span class="ruby-pip filled"></span><span>${cur}<span class="bsb-dim">/${denom}</span></span>`;
    }

    if (html !== lastPouchHtml) {
      lastPouchHtml = html;
      pouchEl.innerHTML = html;
    }
  }

  function triggerBossExtraFlash(amount) {
    if (!extraFlashEl || !amount || amount <= 0) return;
    extraFlashEl.textContent = `+${amount} 額外投入`;
    extraFlashEl.classList.remove('play');
    void extraFlashEl.offsetWidth;
    extraFlashEl.classList.add('play');
  }

  function renderShopStones(stageState, forbiddenCount = 0) {
    let html;
    if (forbiddenCount > 0) {
      shopStonesEl.classList.add('is-forbidden');
      if (forbiddenCount <= 3) {
        const dots = Array.from({ length: forbiddenCount }, () => `<span class="shop-stone-dot forbidden"></span>`).join('');
        html = `<div class="shop-stone-dots">${dots}</div>`;
      } else {
        html = `<div class="shop-stone-inf is-forbidden"><span class="shop-stone-dot forbidden"></span><span>${forbiddenCount}</span></div>`;
      }
      if (html !== lastShopStoneHtml) {
        lastShopStoneHtml = html;
        shopStonesEl.innerHTML = html;
      }
      return 62;
    }
    shopStonesEl.classList.remove('is-forbidden');
    const cap = stageState?.economy?.stageRedStoneCap;
    if (cap === null) {
      html = `<div class="shop-stone-inf"><span class="shop-stone-dot lit"></span><span>∞</span></div>`;
    } else {
      const total = cap || 3;
      if (total <= 3) {
        let dots = '';
        for (let i = 0; i < total; i++) {
          dots += `<span class="shop-stone-dot${i === 0 ? ' lit' : ''}"></span>`;
        }
        html = `<div class="shop-stone-dots">${dots}</div>`;
      } else {
        html = `<div class="shop-stone-inf"><span class="shop-stone-dot lit"></span><span>1<span class="bsb-dim">/${total}</span></span></div>`;
      }
    }
    if (html !== lastShopStoneHtml) {
      lastShopStoneHtml = html;
      shopStonesEl.innerHTML = html;
    }
    // Fixed 62px slot matching #bsbStonePouch so gold pip bar has ZERO horizontal jump (FB-019)
    return 62;
  }

  function update({ stageState, drawerOpen, activeBallsCount, forbiddenCountOverride = null }) {
    const p = stageState?.phase ?? 'ready';
    const forbiddenCount = forbiddenCountOverride !== null
      ? forbiddenCountOverride
      : (stageState?.forbiddenStoneCount ?? 0);
    const isHigh = Boolean(stageState?.highFever && p === 'fever');
    const basePhase = p === 'fever' ? 'p3' : p === 'catalyst' ? 'p2' : p === 'ready' ? 'p0' : 'p1';
    bar.className = `board-status-bar phase-${basePhase}${isHigh && !drawerOpen ? ' high-fever' : ''}`;

    // FB-043: Flip-text + border flash on phase transitions (exclude return to P0 & P3 wave increments)
    if (prevPhase !== null && !drawerOpen) {
      const phaseChanged = p !== prevPhase && p !== 'ready';
      const highFeverAwakened = p === 'fever' && isHigh && !prevHighFever;
      if (phaseChanged || highFeverAwakened) {
        triggerPhaseFlip();
      }
    }
    prevPhase = p;
    prevHighFever = isHigh;

    const barW = getPhoneDims().w;
    const req = stageState?.economy?.goldPerRedStone ?? 10;
    const groupGap = 9;
    const pouchW = 62;
    const centerX = (barW - pouchW) / 2;
    const leftSafePlay = 90;
    const rightSafePlay = 72;

    // Shared horizontal layout math keeps #bsbGoldBar locked horizontally during drawer transitions (FB-019)
    const availMid = Math.max(120, barW - leftSafePlay - rightSafePlay - groupGap - pouchW);
    let pipW = 6;
    let pipGap = 2.5;
    if (req * pipW + (req - 1) * pipGap > availMid) {
      pipGap = 1.6;
      pipW = Math.max(3.6, (availMid - (req - 1) * pipGap) / req);
    }
    goldEl.style.setProperty('--gold-pip-w', `${pipW.toFixed(2)}px`);
    goldEl.style.gap = `${pipGap}px`;
    const goldW = req * pipW + Math.max(0, req - 1) * pipGap;
    const totalW = goldW + groupGap + pouchW;
    const startX = Math.max(leftSafePlay, (barW - totalW) / 2);

    if (drawerOpen) {
      renderShopStones(stageState, forbiddenCount);
      pouchEl.classList.add('hidden');
      shopStonesEl.classList.remove('hidden');
      feverEl.classList.add('hidden');
      if (lastRightHtml !== '') { lastRightHtml = ''; rightEl.innerHTML = ''; }

      if (forbiddenCount > 0) {
        // FB-053: Hide gold pip bar completely & center purple-red stone dots
        goldEl.classList.add('hidden');
        shopStonesEl.style.transform = `translate3d(${centerX.toFixed(1)}px, -50%, 0)`;
      } else {
        updateGoldPips(req, req);
        goldEl.classList.remove('hidden');
        goldEl.style.transform = `translate3d(${startX.toFixed(1)}px, -50%, 0)`;
        shopStonesEl.style.transform = `translate3d(${(startX + goldW + groupGap).toFixed(1)}px, -50%, 0)`;
      }
      return;
    }

    shopStonesEl.classList.add('hidden');

    if (p === 'ready' || p === 'launch' || p === 'settle') {
      phaseEl.textContent = p === 'settle' ? '結算' : p === 'ready' ? '待機' : '投料';
      const econ = stageState?.economy;
      if (stageState) renderStonePouch(stageState, false, forbiddenCount);

      if (forbiddenCount > 0) {
        // FB-053: Hide gold pip bar & center purple-red stone pouch
        goldEl.classList.add('hidden');
        pouchEl.classList.remove('hidden');
        pouchEl.style.transform = `translate3d(${centerX.toFixed(1)}px, -50%, 0)`;
      } else {
        const isAtCap = econ && econ.stageRedStoneCap !== null && econ.stageRedStone >= econ.stageRedStoneCap;
        const lit = isAtCap ? req : (econ?.goldForStone ?? 0);
        updateGoldPips(req, lit);
        goldEl.classList.remove('hidden');
        goldEl.style.transform = `translate3d(${startX.toFixed(1)}px, -50%, 0)`;
        pouchEl.classList.remove('hidden');
        pouchEl.style.transform = `translate3d(${(startX + goldW + groupGap).toFixed(1)}px, -50%, 0)`;
      }

      feverEl.classList.add('hidden');

      const rem = stageState?.leadsRemaining ?? 20;
      const tot = stageState?.leadsTotal ?? 20;
      const bulletIcoMap = {
        gold: 'ico-gold sm',
        heavy_lead: 'ico-heavy-lead',
        flame_bullet: 'ico-flame',
        ice_bullet: 'ico-ice',
        flint_bullet: 'ico-flint',
        steam_bullet: 'ico-steam',
        forged_bullet: 'ico-forged'
      };
      const bulletIcoCls = bulletIcoMap[stageState?.activeBulletKind] || 'ico-lead';
      const rightHtml = rem > 0
        ? `<div class="bsb-right-pill"><span class="${bulletIcoCls}"></span><span>${rem}</span><span class="bsb-dim">/${tot}</span></div>`
        : `<div class="bsb-right-pill is-gold" title="已產出金彈數"><span class="ico-gold sm"></span><span>${econ?.furnaceSpawns ?? 0}</span></div>`;
      if (rightHtml !== lastRightHtml) {
        lastRightHtml = rightHtml;
        rightEl.innerHTML = rightHtml;
      }
    } else if (p === 'catalyst') {
      phaseEl.textContent = '催化';
      renderStonePouch(stageState, true, forbiddenCount);

      goldEl.classList.add('hidden');
      pouchEl.classList.remove('hidden');
      pouchEl.style.transform = `translate3d(${centerX.toFixed(1)}px, -50%, 0)`;

      feverEl.classList.add('hidden');
      rightEl.innerHTML = '';
    } else if (p === 'fever') {
      phaseEl.textContent = `狂熱 W${stageState.wave}`;
      goldEl.classList.add('hidden');
      pouchEl.classList.add('hidden');

      const unlaunched = stageState.waveBallsRemaining;
      const pocketed = stageState.waveBallsPocketed;
      const inflight = Math.max(0, Math.min(activeBallsCount, stageState.waveBallsTotal - unlaunched - pocketed));
      let lights = '';
      for (let i = 0; i < unlaunched; i++) lights += `<span class="fever-light st-unlaunched"></span>`;
      for (let i = 0; i < inflight; i++) lights += `<span class="fever-light st-inflight"></span>`;
      for (let i = 0; i < pocketed; i++) lights += `<span class="fever-light st-pocketed"></span>`;
      const feverHtml = `<div class="fever-lights-row">${lights}</div>`;
      if (feverHtml !== lastFeverHtml) {
        lastFeverHtml = feverHtml;
        feverEl.innerHTML = feverHtml;
      }
      feverEl.classList.remove('hidden');
      if (lastRightHtml !== '') { lastRightHtml = ''; rightEl.innerHTML = ''; }
    }
  }

  function applyDragVisual(p, boardBarH = 24, peekH = 18, dimBoard = false) {
    const clamped = Math.max(0, Math.min(1, p));
    const fadeOp = String(Math.max(0, 1 - clamped * 2.2));
    bar.classList.add('is-dragging');
    bar.style.height = `${(boardBarH - clamped * (boardBarH - peekH)).toFixed(1)}px`;
    phaseEl.style.opacity = fadeOp;
    rightEl.style.opacity = fadeOp;
    if (menuBtnEl) {
      menuBtnEl.style.transition = 'none';
      menuBtnEl.style.opacity = fadeOp;
      menuBtnEl.style.transform = `translateY(${(-clamped * 12).toFixed(1)}px) scale(${(1 - clamped * 0.28).toFixed(3)})`;
    }
    if (iconStripEl) {
      iconStripEl.style.transition = 'none';
      iconStripEl.style.opacity = fadeOp;
    }
    if (dimMaskEl && dimBoard) {
      dimMaskEl.style.transition = 'none';
      dimMaskEl.style.opacity = clamped > 0.08 ? String(Math.min(1, (clamped - 0.08) / 0.35)) : '0';
    }
    const pipH = 17 - clamped * 10;
    bar.querySelectorAll('.gold-pip').forEach((pip) => {
      pip.style.height = `${pipH.toFixed(1)}px`;
    });
  }

  function clearDragVisual() {
    bar.classList.remove('is-dragging');
    bar.style.height = '';
    phaseEl.style.opacity = '';
    rightEl.style.opacity = '';
    if (menuBtnEl) {
      menuBtnEl.style.transition = '';
      menuBtnEl.style.opacity = '';
      menuBtnEl.style.transform = '';
    }
    if (iconStripEl) {
      iconStripEl.style.transition = '';
      iconStripEl.style.opacity = '';
    }
    if (dimMaskEl) {
      dimMaskEl.style.transition = '';
      dimMaskEl.style.opacity = '';
    }
    bar.querySelectorAll('.gold-pip').forEach((pip) => {
      pip.style.height = '';
    });
  }

  function pulseStonePouch() {
    if (!pouchEl) return;
    pouchEl.classList.remove('wallet-pop');
    void pouchEl.offsetWidth;
    pouchEl.classList.add('wallet-pop');
  }

  return {
    update,
    setSpeedMult,
    triggerBossExtraFlash,
    pulseStonePouch,
    applyDragVisual,
    clearDragVisual
  };
}
