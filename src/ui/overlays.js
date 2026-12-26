/**
 * Modals & overlays:
 * 1. Unified near-fullscreen large inspection card (long-press stage orb / modifier)
 * 2. Stage settlement modal (shows actual pass/fail + prototype forced clear)
 * 3. 15-stage run summary modal
 * 4. Top-right ☰ menu with mute toggle + prototype Debug Panel & rolling hook log
 */
import { BOSS_HAZARDS, MID_MODIFIERS } from '../rules/modifiers.js';
import { TUNING } from '../rules/tuning.js';
import { getCardDynamicStat } from '../cards/catalog.js';
import { HAPTIC_SWITCH_ID } from './haptics.js';
import { SVG_TARGET, SVG_BLOOD_DROP, SVG_CHECK_OK, SVG_WARN_TRI, SVG_FUSE_FLAME, SVG_TROPHY, WUXING_SVGS, bindLongPress, renderCardArtHtml } from './icons.js';

export function createOverlays({
  run,
  synth,
  haptics,
  hookBus,
  onProceedNextShop,
  onRestartRun,
  onCutInPauseChange,
  debugActions
}) {
  const inspectBackdrop = document.getElementById('inspectBackdrop');
  const inspectViewport = document.getElementById('inspectViewport');
  const inspectTrack = document.getElementById('inspectTrack');

  const settleModal = document.getElementById('settleModal');
  const settleCard = document.getElementById('settleCard');
  const summaryModal = document.getElementById('summaryModal');
  const summaryCard = document.getElementById('summaryCard');
  const menuModal = document.getElementById('menuModal');
  const menuCard = document.getElementById('menuCard');
  const confirmModal = document.getElementById('confirmModal');
  const confirmCard = document.getElementById('confirmCard');
  const btnHudMenu = document.getElementById('btnHudMenu');
  const stageBannerLayer = document.getElementById('stageBannerLayer');
  const rewindOverlay = document.getElementById('rewindOverlay');
  const rewindTextEl = document.getElementById('rewindText');

  // Three-tier presentation system (major / small banners queued & frame-driven for 3x speedup)
  const bannerQueue = [];
  let bannerPlaying = false;
  let bannerActiveWrap = null;
  let bannerTotalMs = 0;
  let bannerRemainingMs = 0;
  let bannerIsMajor = false;
  let bannerCutInReleased = false;
  let bannerSpeedMult = 1;

  function syncBannerRate(mult) {
    if (!bannerActiveWrap) return;
    bannerActiveWrap.getAnimations?.().forEach((a) => { a.playbackRate = mult; });
    const inner = bannerActiveWrap.querySelector('.stage-banner');
    inner?.getAnimations?.().forEach((a) => { a.playbackRate = mult; });
  }

  function clearBanners() {
    bannerQueue.length = 0;
    bannerPlaying = false;
    bannerActiveWrap = null;
    bannerTotalMs = 0;
    bannerRemainingMs = 0;
    bannerIsMajor = false;
    bannerCutInReleased = false;
    if (stageBannerLayer) stageBannerLayer.innerHTML = '';
    onCutInPauseChange?.(false);
  }

  function playNextBanner() {
    if (bannerPlaying || !bannerQueue.length || !stageBannerLayer) return;
    bannerPlaying = true;
    const item = bannerQueue.shift();
    const tier = item.tier === 'major' ? 'major' : 'small';
    const isMajor = tier === 'major';
    const ms = item.durationMs ?? (isMajor ? 2200 : 1200);

    bannerIsMajor = isMajor;
    bannerCutInReleased = !isMajor;
    onCutInPauseChange?.(isMajor);

    const wrap = document.createElement('div');
    wrap.className = `stage-banner-wrap is-${tier}`;
    wrap.style.setProperty('--banner-ms', `${ms}ms`);
    wrap.innerHTML = `
      <div class="stage-banner tier-${tier} theme-${item.theme || 'default'}" style="--banner-ms: ${ms}ms;">
        <div class="stage-banner-title">${item.title}</div>
        ${item.subtitle ? `<div class="stage-banner-sub">${item.subtitle}</div>` : ''}
      </div>
    `;
    stageBannerLayer.innerHTML = '';
    stageBannerLayer.appendChild(wrap);
    bannerActiveWrap = wrap;
    bannerTotalMs = ms;
    bannerRemainingMs = ms;
    syncBannerRate(bannerSpeedMult);
  }

  function updateBanners(dtSec, speedMult = 1) {
    bannerSpeedMult = speedMult;
    if (!bannerPlaying || !bannerActiveWrap) return;
    syncBannerRate(speedMult);

    // Stay tightly locked to the real CSS animation clock so frame hiccups never leave a dead pause gap
    const inner = bannerActiveWrap.querySelector('.stage-banner');
    const anim = inner?.getAnimations?.()[0] || bannerActiveWrap.getAnimations?.()[0];
    if (anim && typeof anim.currentTime === 'number' && Number.isFinite(anim.currentTime)) {
      bannerRemainingMs = Math.max(0, bannerTotalMs - anim.currentTime);
    } else {
      bannerRemainingMs -= dtSec * 1000 * speedMult;
    }

    // Release cut-in physics pause smoothly right as the exit fade begins (84%) -> zero perceptible stall!
    if (bannerIsMajor && !bannerCutInReleased && bannerRemainingMs <= bannerTotalMs * 0.16 && bannerQueue.length === 0) {
      bannerCutInReleased = true;
      onCutInPauseChange?.(false);
    }

    if (bannerRemainingMs <= 0) {
      const finished = bannerActiveWrap;
      bannerActiveWrap = null;
      bannerRemainingMs = 0;
      bannerTotalMs = 0;
      if (stageBannerLayer && stageBannerLayer.contains(finished)) finished.remove();
      bannerPlaying = false;
      if (bannerQueue.length > 0) {
        playNextBanner();
      } else {
        bannerIsMajor = false;
        bannerCutInReleased = true;
        onCutInPauseChange?.(false);
      }
    }
  }

  function enqueueBanner({ title, subtitle = '', theme = 'default', tier = 'small', durationMs }) {
    bannerQueue.push({ title, subtitle, theme, tier, durationMs });
    playNextBanner();
  }

  // Peek-edge non-looping horizontal swipe carousel state
  let cSlides = [];
  let cIndex = 0;
  let cDragActive = false;
  let cStartX = 0;
  let cDragDx = 0;
  let cMoved = false;
  let cStartT = 0;
  let cLastX = 0;
  let cLastT = 0;
  let cVelX = 0;

  function applyCarouselTransform(dragPx = 0, dragging = false) {
    if (!inspectTrack) return;
    const isCarousel = cSlides.length > 1;
    inspectTrack.classList.toggle('is-dragging', dragging);
    if (!isCarousel) {
      inspectTrack.style.transform = `translate3d(${dragPx.toFixed(1)}px, 0, 0)`;
    } else {
      inspectTrack.style.transform = `translate3d(calc(7.25cqw - ${cIndex * 85.5}cqw + ${dragPx.toFixed(1)}px), 0, 0)`;
    }
    inspectTrack.querySelectorAll('.inspect-slide').forEach((el, idx) => {
      el.classList.toggle('is-active', idx === cIndex);
    });
  }

  function closeInspect() {
    const wasOpen = inspectBackdrop.classList.contains('show');
    inspectBackdrop.classList.remove('show');
    cDragActive = false;
    cMoved = false;
    if (wasOpen) synth?.cardClose?.();
  }

  function bindCarouselGestures() {
    if (!inspectViewport || !inspectTrack) return;

    inspectViewport.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      cDragActive = true;
      cMoved = false;
      cStartX = cLastX = e.clientX;
      cStartT = cLastT = performance.now();
      cDragDx = 0;
      cVelX = 0;
    });

    window.addEventListener('pointermove', (e) => {
      if (!cDragActive) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finishCarouselDrag(e);
        return;
      }
      const dx = e.clientX - cStartX;
      if (Math.abs(dx) > 6) cMoved = true;
      if (!cMoved || cSlides.length <= 1) return;

      const now = performance.now();
      const dt = Math.max(1, now - cLastT);
      cVelX = (e.clientX - cLastX) / dt;
      cLastX = e.clientX;
      cLastT = now;

      // Rubber-band damping past first or last slide (non-looping)
      let visualDx = dx;
      if ((cIndex === 0 && dx > 0) || (cIndex === cSlides.length - 1 && dx < 0)) {
        visualDx = dx * 0.22;
      }
      cDragDx = visualDx;
      applyCarouselTransform(visualDx, true);
    });

    const finishCarouselDrag = () => {
      if (!cDragActive) return;
      const wasMoved = cMoved;
      const dx = cDragDx;
      const vel = cVelX;
      cDragActive = false;
      if (wasMoved && cSlides.length > 1) {
        const prevIdx = cIndex;
        const vpW = inspectViewport.clientWidth || 380;
        const threshold = vpW * 0.2;
        if ((dx < -threshold || vel < -0.35) && cIndex < cSlides.length - 1) cIndex += 1;
        else if ((dx > threshold || vel > 0.35) && cIndex > 0) cIndex -= 1;
        if (cIndex !== prevIdx) synth?.cardSwipe?.();
      }
      cDragDx = 0;
      applyCarouselTransform(0, false);
    };

    window.addEventListener('pointerup', finishCarouselDrag);
    window.addEventListener('pointercancel', finishCarouselDrag);

    inspectBackdrop.addEventListener('click', (e) => {
      if (cMoved) {
        cMoved = false;
        return;
      }
      const slideEl = e.target.closest('.inspect-slide');
      if (slideEl && cSlides.length > 1) {
        const idx = Number(slideEl.dataset.idx);
        if (idx !== cIndex && idx >= 0 && idx < cSlides.length) {
          cIndex = idx;
          synth?.cardSwipe?.();
          applyCarouselTransform(0, false);
          return;
        }
      }
      closeInspect();
    });
  }

  bindCarouselGestures();

  menuModal.addEventListener('click', (e) => {
    if (e.target === menuModal) closeMenu();
  });
  btnHudMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    openMenu();
  });

  function formatInspectSubHtml(sub) {
    return sub
      ? String(sub).replace(/\s*[｜|]\s*/g, '<span class="sub-sep">|</span>')
      : '';
  }

  function renderSlideHtml(s, idx) {
    const theme = s.theme || 'info';
    const artBlock = s.hideArt ? '' : `<div class="inspect-art">${s.artHtml ?? ''}</div>`;
    const bodyBlock = s.bodyHtml
      ? s.bodyHtml
      : `<div class="inspect-desc">${s.desc || ''}</div>`;
    const subHtml = formatInspectSubHtml(s.sub);
    const actionsHtml = s.actions?.length
      ? `<div class="inspect-actions">${s.actions.map((a, i) => `<button type="button" class="inspect-act-btn ${a.cls || ''}" data-act-idx="${i}" ${a.disabled ? 'disabled' : ''}>${a.label}</button>`).join('')}</div>`
      : '';
    return `
      <div class="inspect-slide" data-idx="${idx}">
        <div class="inspect-card type-${theme}${s.hideArt ? ' no-art' : ''}">
          <span class="inspect-badge">${s.badge || ''}</span>
          ${artBlock}
          <div class="inspect-title">${s.title || ''}</div>
          ${subHtml ? `<div class="inspect-sub">${subHtml}</div>` : ''}
          ${bodyBlock}
          ${actionsHtml}
        </div>
      </div>
    `;
  }

  function refreshLiveInspect() {
    if (!inspectBackdrop.classList.contains('show') || !cSlides.length || !inspectTrack) return;
    cSlides.forEach((s, idx) => {
      if (typeof s.liveSubBuilder !== 'function' && typeof s.liveArtBuilder !== 'function') return;
      const slideEl = inspectTrack.querySelector(`.inspect-slide[data-idx="${idx}"]`);
      if (!slideEl) return;
      if (typeof s.liveSubBuilder === 'function') {
        const nextSub = s.liveSubBuilder();
        if (nextSub !== s.sub) {
          s.sub = nextSub;
          const subEl = slideEl.querySelector('.inspect-sub');
          if (subEl) {
            subEl.innerHTML = formatInspectSubHtml(nextSub);
            subEl.classList.remove('live-pop');
            void subEl.offsetWidth;
            subEl.classList.add('live-pop');
          }
        }
      }
      if (typeof s.liveArtBuilder === 'function') {
        const nextArt = s.liveArtBuilder();
        if (nextArt !== s.artHtml) {
          s.artHtml = nextArt;
          const artEl = slideEl.querySelector('.inspect-art');
          if (artEl) artEl.innerHTML = nextArt;
        }
      }
    });
  }

  function openInspectCarousel(slides, initialIndex = 0) {
    if (!slides || !slides.length || !inspectTrack) return;
    const wasClosed = !inspectBackdrop.classList.contains('show');
    cSlides = slides;
    cIndex = Math.max(0, Math.min(slides.length - 1, initialIndex | 0));
    const isCarousel = slides.length > 1;
    inspectBackdrop.classList.toggle('is-carousel', isCarousel);
    inspectBackdrop.classList.toggle('is-single', !isCarousel);
    inspectTrack.innerHTML = slides.map((s, i) => renderSlideHtml(s, i, isCarousel)).join('');
    inspectTrack.querySelectorAll('.inspect-act-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const slideEl = btn.closest('.inspect-slide');
        const sIdx = Number(slideEl?.dataset.idx ?? 0);
        const aIdx = Number(btn.dataset.actIdx ?? 0);
        const action = cSlides[sIdx]?.actions?.[aIdx];
        if (!action || btn.disabled) return;
        closeInspect();
        action.onClick?.();
      });
    });
    applyCarouselTransform(0, false);
    inspectBackdrop.classList.add('show');
    if (wasClosed) synth?.cardOpen?.();
  }

  function openConfirmModal({ title = '確認操作', desc = '', confirmLabel = '確認', cancelLabel = '取消', onConfirm }) {
    if (!confirmModal || !confirmCard) {
      onConfirm?.();
      return;
    }
    confirmCard.innerHTML = `
      <div class="modal-hdr">
        <div class="modal-title">${title}</div>
      </div>
      <div class="inspect-desc" style="margin:6px 0 8px;">${desc}</div>
      <div class="dbg-row" style="justify-content:flex-end;">
        <button class="dbg-btn" id="btnConfirmCancel" type="button">${cancelLabel}</button>
        <button class="dbg-btn warn" id="btnConfirmOk" type="button">${confirmLabel}</button>
      </div>
    `;
    confirmCard.querySelector('#btnConfirmCancel')?.addEventListener('click', () => {
      confirmModal.classList.remove('show');
    });
    confirmCard.querySelector('#btnConfirmOk')?.addEventListener('click', () => {
      confirmModal.classList.remove('show');
      onConfirm?.();
    });
    confirmModal.classList.add('show');
  }

  function openInfoInspect(card) {
    openInspectCarousel([card], 0);
  }

  function openStageInspect(stageDef) {
    if (!stageDef || stageDef.type === 'small') return;
    const isHazard = stageDef.type === 'mid' || stageDef.type === 'boss';
    const kindLbl = stageDef.type === 'boss' ? 'Boss 干擾' : '中關干擾';
    openInspectCarousel([{
      badge: `${stageDef.code}・${kindLbl}`,
      title: stageDef.modifier?.name || (stageDef.type === 'boss' ? stageDef.bossName : `${stageDef.code} 中關`),
      sub: stageDef.type === 'boss'
        ? `Boss 血量 ${stageDef.target.toLocaleString()}`
        : `目標 ${stageDef.target.toLocaleString()}`,
      desc: stageDef.modifier?.desc || '無額外干擾規則，以分數達標為主。',
      artHtml: stageDef.modifier?.icon || (stageDef.type === 'boss' ? '👑' : '⚪'),
      theme: isHazard ? 'hazard' : 'info'
    }], 0);
  }

  function showSettlement(settlement, isFinalStage, rewardChoices = []) {
    const statusCls = settlement.actualCleared ? 'ok' : 'forced';
    const statusTxt = settlement.actualCleared
      ? `${SVG_CHECK_OK} ${settlement.stageCode} 達標通關！`
      : `${SVG_WARN_TRI} ${settlement.stageCode} 未達標（原型強制通關）`;

    const reasonsHtml = settlement.failReasons.length
      ? `<div class="settle-reasons">${settlement.failReasons.map((r) => `• ${r}`).join('<br/>')}</div>`
      : '';

    const mainMetric = settlement.stageType === 'boss'
      ? `<div class="settle-stat"><span class="lbl">Boss 剩餘血量</span><span class="val">${settlement.bossRemaining.toLocaleString()}</span></div>`
      : `<div class="settle-stat"><span class="lbl">本關得分 / 目標</span><span class="val">${settlement.score.toLocaleString()} / ${settlement.target.toLocaleString()}</span></div>`;

    let selectedRewardIdx = -1;
    const showRewards = !isFinalStage && Array.isArray(rewardChoices) && rewardChoices.length > 0;
    const rewardHtml = showRewards
      ? `
        <div class="settle-reward-box">
          <div class="settle-reward-hdr">免費煉金卡三選一（長按看說明・未選視同跳過）</div>
          <div class="settle-reward-row" id="settleRewardRow"></div>
        </div>
      `
      : '';

    settleCard.innerHTML = `
      <div class="modal-hdr">
        <div class="modal-title">${settlement.stageCode} 結算</div>
      </div>
      <div class="settle-status ${statusCls}">${statusTxt}</div>
      ${reasonsHtml}
      <div class="settle-grid">
        ${mainMetric}
        <div class="settle-stat"><span class="lbl">狂熱波次</span><span class="val">${settlement.feverWaves > 0 ? `W${settlement.feverWaves}${settlement.highFever ? '（高級）' : ''}` : '未進入'}${settlement.fuseBurned ? `<span class="settle-fuse-burned">${SVG_FUSE_FLAME} 保險絲已燒毀</span>` : ''}</span></div>
        <div class="settle-stat"><span class="lbl">拾取金幣 / 過關獎勵</span><span class="val">+${settlement.goldEarned} / +${settlement.clearGold}</span></div>
        <div class="settle-stat"><span class="lbl">轉化賢者之石</span><span class="val">+${settlement.currencyStonesGained}</span></div>
      </div>
      ${rewardHtml}
      <button class="shop-act-btn primary" id="btnSettleNext" type="button" style="width:100%;">
        ${isFinalStage ? `${SVG_TROPHY} 查看整局總結` : '▶ 前往下一關商店'}
      </button>
    `;

    if (showRewards) {
      const rowEl = settleCard.querySelector('#settleRewardRow');
      rewardChoices.forEach((c, idx) => {
        const stat = getCardDynamicStat(c);
        const badgeHtml = stat
          ? `<span class="sc-scale-badge"><span class="sc-scale-val">${stat.badgeText}</span></span>`
          : '';
        const el = document.createElement('div');
        el.className = `shop-card r-${c.rarity} settle-reward-card`;
        el.innerHTML = `
          <span class="sc-cat-dot ${c.catGroup === 'array' ? 'array' : ''}"></span>
          ${badgeHtml}
          <span class="shop-ico">${renderCardArtHtml(c, 'card')}</span>
          <span class="shop-name">${c.name}</span>
        `;
        el.addEventListener('click', () => {
          selectedRewardIdx = selectedRewardIdx === idx ? -1 : idx;
          rowEl.querySelectorAll('.settle-reward-card').forEach((n, i) => {
            n.classList.toggle('is-selected', i === selectedRewardIdx);
          });
        });
        bindLongPress(el, {
          delayMs: 500,
          onTrigger: () => {
            const curStat = getCardDynamicStat(c);
            const fallbackSub = c.isBullet ? '投料彈替換卡' : c.isFuse ? '防爆保險絲' : '卡槽煉金卡';
            openInfoInspect({
              badge: `${c.rarity}・${c.catLabel || '煉金卡'}`,
              title: c.name,
              sub: curStat ? curStat.subText : fallbackSub,
              desc: c.description,
              artHtml: renderCardArtHtml(c, 'large'),
              theme: 'info'
            });
          }
        });
        rowEl.appendChild(el);
      });
    }

    settleCard.querySelector('#btnSettleNext')?.addEventListener('click', () => {
      const picked = selectedRewardIdx >= 0 ? rewardChoices[selectedRewardIdx] : null;
      settleModal.classList.remove('show');
      onProceedNextShop?.(picked);
    });
    settleModal.classList.add('show');
  }

  function showRunSummary(summary) {
    const rowsHtml = summary.history.map((h) => `
      <div class="summary-row">
        <strong>${h.stageCode}</strong>
        <span>${h.score.toLocaleString()} / ${h.target.toLocaleString()}</span>
        <span>${h.feverWaves ? `W${h.feverWaves}` : '—'}</span>
        <span class="${h.actualCleared ? 'tag-ok' : 'tag-pass'}">${h.actualCleared ? '達標' : '放行'}</span>
      </div>
    `).join('');

    summaryCard.innerHTML = `
      <div class="modal-hdr">
        <div class="modal-title">${SVG_TROPHY} 15 關整局總結</div>
      </div>
      <div class="settle-grid">
        <div class="settle-stat"><span class="lbl">總累積得分</span><span class="val">${summary.totalScore.toLocaleString()}</span></div>
        <div class="settle-stat"><span class="lbl">實際達標關數</span><span class="val">${summary.actualClearedCount} / ${summary.totalStages}</span></div>
        <div class="settle-stat" style="grid-column:span 2;"><span class="lbl">隨機種子 (Seed)</span><span class="val" style="font-size:12px;">${summary.seed}</span></div>
      </div>
      <div class="summary-list">${rowsHtml}</div>
      <button class="shop-act-btn primary" id="btnRestartRun" type="button" style="width:100%;">↻ 再來一局</button>
    `;
    summaryCard.querySelector('#btnRestartRun')?.addEventListener('click', () => {
      summaryModal.classList.remove('show');
      onRestartRun?.();
    });
    summaryModal.classList.add('show');
  }

  function renderHookLogText() {
    const log = hookBus.getLog().slice(-30).reverse();
    if (!log.length) return '尚無鉤子事件紀錄';
    return log.map((e) => `#${e.seq} [${e.phase}] ${e.hook} ${e.summary}`).join('\n');
  }

  function openMenu() {
    const currStage = run.getCurrentStage();
    const stageOptions = run.stages.map((s) =>
      `<option value="${s.index}" ${s.index === run.currentStageIndex ? 'selected' : ''}>${s.code} (${s.type === 'boss' ? 'Boss' : s.type === 'mid' ? '中關' : '小關'}${s.modifier ? `・${s.modifier.name}` : ''})</option>`
    ).join('');

    const modPool = currStage.type === 'boss' ? BOSS_HAZARDS : currStage.type === 'mid' ? MID_MODIFIERS : [];
    const modOptions = modPool.map((m) =>
      `<option value="${m.key}" ${currStage.modifier?.key === m.key ? 'selected' : ''}>${m.icon} ${m.name}</option>`
    ).join('');

    const catalogCards = debugActions.getCatalogCards?.() ?? [];
    const buildOptGroup = (kind, label) => {
      const list = catalogCards.filter((c) => c.kind === kind);
      if (!list.length) return '';
      return `<optgroup label="${label}">${list.map((c) => `<option value="${c.id}">[${c.rarity}] ${c.name}</option>`).join('')}</optgroup>`;
    };
    const cardCheatOptions =
      buildOptGroup('card', '卡槽煉金卡（9）') +
      buildOptGroup('part', '煉金零件（6）') +
      buildOptGroup('potion', '煉金藥水（5）');

    menuCard.innerHTML = `
      <div class="modal-hdr">
        <div class="modal-title">☰ 選單 / 原型除錯 <span class="app-ver-tag">${TUNING.APP_VERSION}</span></div>
        <button class="modal-close" id="btnMenuClose" type="button">關閉</button>
      </div>

      <div class="menu-body">
        <div class="dbg-row">
          <button class="dbg-btn ${!synth.isMuted() ? 'active' : ''}" id="btnMuteToggle" type="button">
            ${synth.isMuted() ? '🔇 音效：關' : '🔊 音效：開'}
          </button>
          <button class="dbg-btn ${haptics?.isEnabled() ? 'active' : ''}" id="btnHapticToggle" type="button">
            ${haptics?.isEnabled() ? '📳 震動：開' : '📴 震動：關'}
          </button>
          <label class="dbg-btn" for="${HAPTIC_SWITCH_ID}" id="btnHapticTest">⚡ 測試震動</label>
          <button class="dbg-btn" id="btnSeedCopy" type="button">Seed: ${run.seed}</button>
        </div>

        ${run.macroMode === 'play' ? `
        <div class="dbg-section">
          <div class="dbg-lbl">逆時發條重試（退回商店・不回溯狀態）</div>
          <div class="dbg-row">
            <button class="dbg-btn ${run.rewindSpring > 0 ? 'warn' : ''}" id="btnUseRewind" type="button" ${run.rewindSpring > 0 ? '' : 'disabled'}>
              ⚙️ 消耗逆時發條重試（剩 ${run.rewindSpring ?? 0}）
            </button>
          </div>
        </div>` : ''}

        <div class="dbg-section">
          <div class="dbg-lbl">作弊加卡（直接加入背包）</div>
          <div class="dbg-row">
            <select class="dbg-select" id="dbgCardSelect">${cardCheatOptions}</select>
            <button class="dbg-btn active" id="btnDbgAddCard" type="button">＋ 加入背包</button>
          </div>
          <div class="dbg-row">
            <button class="dbg-btn" id="btnDbgAddAllCards" type="button">＋ 全實裝卡各 1 張（${catalogCards.length} 張）</button>
          </div>
        </div>

        <div class="dbg-section">
          <div class="dbg-lbl">跳轉關卡（立即進入 P0 待機）</div>
          <div class="dbg-row">
            <select class="dbg-select" id="dbgStageSelect">${stageOptions}</select>
            <button class="dbg-btn active" id="btnJumpStage" type="button">跳關</button>
          </div>
        </div>

        <div class="dbg-section">
          <div class="dbg-lbl">當前關卡階段 / 狂熱 / 測試搖台</div>
          <div class="dbg-row">
            <button class="dbg-btn active" id="btnRetryStage" type="button">↻ 重試（回商店）</button>
            <button class="dbg-btn" data-phase="ready" type="button">P0 待機</button>
            <button class="dbg-btn" data-phase="catalyst" type="button">P2 催化</button>
            <button class="dbg-btn" data-phase="fever" type="button">P3 狂熱</button>
            <button class="dbg-btn" data-phase="settle" type="button">結算</button>
            <button class="dbg-btn" id="btnToggleHighFever" type="button">切換高級狂熱</button>
            <button class="dbg-btn ${debugActions.isNudgeEnabled?.() ? 'active' : ''}" id="btnToggleNudge" type="button">
              ${debugActions.isNudgeEnabled?.() ? '👋 允許拍打：開（停用加速）' : '👋 允許拍打：關'}
            </button>
          </div>
          <div class="dbg-row" style="align-items:center;">
            <span class="dbg-lbl" style="margin-right:2px;">拍打力度：</span>
            ${[1, 2, 3, 4, 5].map((m) => `<button class="dbg-btn ${(debugActions.getNudgePowerMult?.() ?? 3) === m ? 'active' : ''}" data-nudge-mult="${m}" type="button">${m}x</button>`).join('')}
          </div>
        </div>

        <div class="dbg-section">
          <div class="dbg-lbl">資源與基礎數值調整</div>
          <div class="dbg-row">
            <button class="dbg-btn" id="btnAddGold" type="button">金幣 +20</button>
            <button class="dbg-btn" id="btnAddStageStone" type="button">賢者原石 +1</button>
            <button class="dbg-btn" id="btnAddCurrStone" type="button">賢者之石 +2</button>
            <button class="dbg-btn" id="btnAddRewind" type="button">發條 +1</button>
            <button class="dbg-btn" id="btnAddScore" type="button">分數 +500</button>
          </div>
          <div class="dbg-row">
            ${TUNING.WUXING_SLOTS.map((m, g) => `<button class="dbg-btn" data-wuxing="${g}" type="button"><span class="el-ico" style="color:${m.color};" aria-hidden="true">${WUXING_SVGS[g]}</span>${m.name}+1</button>`).join('')}
          </div>
          <div class="dbg-row">
            <button class="dbg-btn" data-base="lead" type="button">投料彈分+1</button>
            <button class="dbg-btn" data-base="red_stone" type="button">賢者原石分+1</button>
            <button class="dbg-btn" data-base="core" type="button">爐心彈分+1</button>
            <button class="dbg-btn" id="btnAddMult" type="button">機台倍率+0.1</button>
          </div>
        </div>

        ${modPool.length ? `
        <div class="dbg-section">
          <div class="dbg-lbl">指定本關干擾（立即重設 P0）</div>
          <div class="dbg-row">
            <select class="dbg-select" id="dbgModSelect">${modOptions}</select>
            <button class="dbg-btn" id="btnApplyMod" type="button">套用</button>
          </div>
        </div>` : ''}

        <div class="dbg-section">
          <div class="dbg-lbl">指定種子重開</div>
          <div class="dbg-row">
            <input class="dbg-input" id="dbgSeedInput" type="text" placeholder="輸入數字或文字種子" value="${run.seed}" />
            <button class="dbg-btn warn" id="btnRestartSeed" type="button">重開</button>
          </div>
        </div>

        <div class="dbg-section">
          <div class="dbg-lbl">事件鉤子 Log（最新 30 筆）</div>
          <div class="dbg-log" id="dbgHookLog">${renderHookLogText()}</div>
        </div>
      </div>
    `;

    menuCard.querySelector('#btnMenuClose')?.addEventListener('click', closeMenu);
    menuCard.querySelector('#btnMuteToggle')?.addEventListener('click', () => {
      synth.setMuted(!synth.isMuted());
      haptics?.tap();
      openMenu();
    });
    menuCard.querySelector('#btnHapticToggle')?.addEventListener('click', () => {
      if (!haptics) return;
      haptics.setEnabled(!haptics.isEnabled());
      if (haptics.isEnabled()) haptics.tap();
      openMenu();
    });
    menuCard.querySelector('#btnHapticTest')?.addEventListener('click', () => {
      if (!haptics?.isIOS) haptics?.launch();
    });
    menuCard.querySelector('#btnSeedCopy')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(String(run.seed)).catch(() => {});
    });
    menuCard.querySelector('#btnUseRewind')?.addEventListener('click', () => {
      closeMenu();
      debugActions.useRewindSpring();
    });
    menuCard.querySelector('#btnDbgAddCard')?.addEventListener('click', () => {
      const sel = menuCard.querySelector('#dbgCardSelect');
      if (sel?.value) debugActions.addCardToBackpackCheat?.(sel.value);
    });
    menuCard.querySelector('#btnDbgAddAllCards')?.addEventListener('click', () => {
      debugActions.addAllCatalogCardsToBackpackCheat?.();
    });
    menuCard.querySelector('#btnRetryStage')?.addEventListener('click', () => {
      closeMenu();
      debugActions.retryStageToShop();
    });
    menuCard.querySelector('#btnToggleNudge')?.addEventListener('click', () => {
      debugActions.toggleNudgeMode();
      openMenu();
    });
    menuCard.querySelectorAll('[data-nudge-mult]').forEach((btn) => {
      btn.addEventListener('click', () => {
        debugActions.setNudgePowerMult?.(Number(btn.dataset.nudgeMult));
        openMenu();
      });
    });
    menuCard.querySelector('#btnAddRewind')?.addEventListener('click', () => {
      debugActions.addRewindSpring(1);
      openMenu();
    });
    menuCard.querySelectorAll('[data-wuxing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        debugActions.addWuxingBonus(Number(btn.dataset.wuxing), 1);
        openMenu();
      });
    });
    menuCard.querySelectorAll('[data-base]').forEach((btn) => {
      btn.addEventListener('click', () => {
        debugActions.addBaseScore(btn.dataset.base, 1);
        openMenu();
      });
    });
    menuCard.querySelector('#btnAddMult')?.addEventListener('click', () => {
      debugActions.addMachineMult(0.1);
      openMenu();
    });
    menuCard.querySelector('#btnJumpStage')?.addEventListener('click', () => {
      const idx = Number(menuCard.querySelector('#dbgStageSelect').value);
      closeMenu();
      debugActions.jumpToStage(idx);
    });
    menuCard.querySelectorAll('[data-phase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.phase;
        closeMenu();
        debugActions.jumpToPhase(p);
      });
    });
    menuCard.querySelector('#btnToggleHighFever')?.addEventListener('click', () => {
      debugActions.toggleHighFever();
      closeMenu();
    });
    menuCard.querySelector('#btnAddGold')?.addEventListener('click', () => {
      debugActions.addGold(20);
      openMenu();
    });
    menuCard.querySelector('#btnAddStageStone')?.addEventListener('click', () => {
      debugActions.addStageStone(1);
      openMenu();
    });
    menuCard.querySelector('#btnAddCurrStone')?.addEventListener('click', () => {
      debugActions.addCurrStone(2);
      openMenu();
    });
    menuCard.querySelector('#btnAddScore')?.addEventListener('click', () => {
      debugActions.addScore(500);
      openMenu();
    });
    menuCard.querySelector('#btnApplyMod')?.addEventListener('click', () => {
      const key = menuCard.querySelector('#dbgModSelect').value;
      closeMenu();
      debugActions.applyModifier(key);
    });
    menuCard.querySelector('#btnRestartSeed')?.addEventListener('click', () => {
      const val = menuCard.querySelector('#dbgSeedInput').value.trim();
      closeMenu();
      onRestartRun?.(val || undefined);
    });

    menuModal.classList.add('show');
  }

  function closeMenu() {
    menuModal.classList.remove('show');
  }

  function playRewindAnim(reasonText, onDone) {
    if (!rewindOverlay) { onDone?.(); return; }
    if (rewindTextEl) rewindTextEl.textContent = reasonText || '逆時發條回溯中…';
    rewindOverlay.classList.add('show');
    setTimeout(() => {
      rewindOverlay.classList.remove('show');
      onDone?.();
    }, 850);
  }

  function hideAll() {
    inspectBackdrop.classList.remove('show');
    settleModal.classList.remove('show');
    summaryModal.classList.remove('show');
    menuModal.classList.remove('show');
    rewindOverlay?.classList.remove('show');
  }

  return {
    openInspectCarousel,
    openInfoInspect,
    refreshLiveInspect,
    openConfirmModal,
    openStageInspect,
    showSettlement,
    showRunSummary,
    enqueueBanner,
    updateBanners,
    clearBanners,
    playRewindAnim,
    openMenu,
    closeMenu,
    hideAll,
    isMenuOpen: () => menuModal.classList.contains('show')
  };
}
