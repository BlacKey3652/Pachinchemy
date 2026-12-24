/**
 * Minimal prototype shop view: shows upcoming stage info & random modifier preview,
 * a preview-board button, and the primary "進入下一關" button.
 */
import { SVG_TARGET, SVG_BLOOD_DROP } from './icons.js';

export function createShopView({ onEnterStage, onPreviewBoard, onInspectStage }) {
  const shopView = document.getElementById('shopView');
  const previewReturnZone = document.getElementById('previewReturnZone');
  const btnCloseBackpack = document.getElementById('btnCloseBackpack');

  let closeBackpackCb = null;
  let returnShopCb = null;

  previewReturnZone?.addEventListener('click', () => returnShopCb?.());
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
        <div class="shop-stage-target">${stageDef.type === 'boss' ? SVG_BLOOD_DROP : SVG_TARGET} ${targetLabel}</div>
        ${modHtml}
      </div>

      <div class="shop-placeholder-note">
        <div style="font-size:20px;opacity:0.6;">⚒️</div>
        <div style="color:#d4a454;font-weight:800;">商店功能佔位（原型階段）</div>
        <div>目前不載入任何煉金卡與干擾刷新。<br/>可直接預覽檯面或進入下一關測試物理與計分。</div>
      </div>

      <div class="shop-actions">
        <button class="shop-act-btn" id="btnPreviewBoard" type="button">
          <svg class="ico-cabinet-arch" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 18V9.5a7 7 0 0 1 14 0V18H3Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
            <circle cx="10" cy="10.5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <line x1="6.5" y1="18" x2="6.5" y2="15" stroke="currentColor" stroke-width="1.4"/>
            <line x1="10" y1="18" x2="10" y2="15" stroke="currentColor" stroke-width="1.4"/>
            <line x1="13.5" y1="18" x2="13.5" y2="15" stroke="currentColor" stroke-width="1.4"/>
          </svg>
          <span>檯面</span>
        </button>
        <button class="shop-act-btn primary" id="btnNextStage" type="button">▶ 進入下一關</button>
      </div>
    `;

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
