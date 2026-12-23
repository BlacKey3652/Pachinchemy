/**
 * Minimal prototype shop view: shows upcoming stage info & random modifier preview,
 * a preview-board button, and the primary "進入下一關" button.
 */
export function createShopView({ onEnterStage, onPreviewBoard, onInspectStage, onOpenMenu }) {
  const shopView = document.getElementById('shopView');
  const btnCancelTarget = document.getElementById('btnCancelTarget');
  const btnCloseBackpack = document.getElementById('btnCloseBackpack');

  let closeBackpackCb = null;
  let returnShopCb = null;

  btnCancelTarget.addEventListener('click', () => returnShopCb?.());
  btnCloseBackpack.addEventListener('click', () => closeBackpackCb?.());

  function render(stageDef) {
    const typeLabel = stageDef.type === 'boss'
      ? '最終尾關 Boss'
      : stageDef.type === 'mid'
        ? '中關'
        : '一般小關';

    const title = stageDef.type === 'boss'
      ? stageDef.bossName || '黃銅鍋爐偶'
      : `${stageDef.code} 關`;

    const targetLabel = stageDef.type === 'boss'
      ? `Boss 血量 ${stageDef.target.toLocaleString()} HP`
      : `目標分數 ${stageDef.target.toLocaleString()}`;

    const modHtml = stageDef.modifier
      ? `
        <div class="shop-mod-box" id="shopModBox" title="點擊查看完整干擾說明">
          <span class="shop-mod-ico">${stageDef.modifier.icon}</span>
          <div>
            <div class="shop-mod-name">${stageDef.modifier.name}</div>
            <div class="shop-mod-desc">${stageDef.modifier.desc}</div>
          </div>
        </div>
      `
      : '';

    shopView.innerHTML = `
      <div class="shop-stage-card ${stageDef.type === 'boss' ? 'is-boss' : stageDef.type === 'mid' ? 'is-mid' : ''}">
        <span class="shop-stage-badge">即將進入・${stageDef.code} ${typeLabel}</span>
        <div class="shop-stage-title">${title}</div>
        <div class="shop-stage-target">🎯 ${targetLabel}</div>
        ${modHtml}
      </div>

      <div class="shop-placeholder-note">
        <div style="font-size:20px;opacity:0.6;">⚒️</div>
        <div style="color:#d4a454;font-weight:800;">商店功能佔位（原型階段）</div>
        <div>目前不載入任何煉金卡與干擾刷新。<br/>可直接預覽盤面或進入下一關測試物理與計分。</div>
      </div>

      <div class="shop-actions">
        <button class="shop-act-btn" id="btnShopMenu" type="button" title="選單與測試除錯">☰</button>
        <button class="shop-act-btn" id="btnPreviewBoard" type="button">👁 盤面</button>
        <button class="shop-act-btn primary" id="btnNextStage" type="button">▶ 進入下一關</button>
      </div>
    `;

    shopView.querySelector('#btnShopMenu')?.addEventListener('click', () => onOpenMenu?.());
    shopView.querySelector('#btnPreviewBoard')?.addEventListener('click', () => onPreviewBoard?.());
    shopView.querySelector('#btnNextStage')?.addEventListener('click', () => onEnterStage?.());
    shopView.querySelector('#shopModBox')?.addEventListener('click', () => onInspectStage?.(stageDef));
  }

  return {
    render,
    bindCallbacks({ onReturnShop, onCloseBackpack }) {
      returnShopCb = onReturnShop;
      closeBackpackCb = onCloseBackpack;
    }
  };
}
