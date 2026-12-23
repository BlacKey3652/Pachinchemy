# Changelog

本專案的版本變更紀錄採語意化版本（Semantic Versioning）維護。

---

## [v0.1.1] — 2026-12-23

### 介面與實機手感調校（對應 `docs/feedback.md` `FB-001` ～ `FB-005`）
- **iOS PWA 滿版與動態島背景延伸（`FB-001`）**：
  - 新增 `manifest.json`（`display: "standalone"`）、蒸氣龐克煉金圖示 `icon.svg`，以及 `index.html` iOS PWA `black-translucent` meta 設定。
  - 將 `env(safe-area-inset-top)` 併入 `.top-hud` 自身，讓一般關卡頂部底色漸層與尾關 Boss Phase 3 全幅橫幅無縫延伸至動態島區域，所有 HUD 資訊固定於 `.hud-inner` 原位不動。
- **消除底部黑邊空隙（`FB-002`）**：
  - 移除外框 `padding-bottom`，由底部整合區與購買階段固定貨幣條直接延伸貼齊螢幕底緣（內側僅留薄緩衝避開小白條），並修正商店抽屜高度計算，確保「預覽盤面 ↔ 返回商店」按鈕與底部貨幣條零重疊。
- **盤面左右貼滿＋修長卡槽比例（`FB-003`）**：
  - 物理座標維持 `400 × 560` 不變，新增 `BOARD_VIEW`（`x: 8..390`, `y: 12..552`）視窗投影並同步對齊底部五行化合槽與右側拉桿，實機在 iPhone 17（`402×874`）達到左右 100% 貼滿。
  - 底部卡槽高度調整為修長比例（約 `75 × 104～109 px`，比例 `1 : 1.39～1.46`），改善先前偏短胖的視覺比例；同步更新 `docs/ui_layout.md`。
- **預覽盤面提示條避讓（`FB-004`）**：將 `.target-banner` 上移至 `bottom: 78px`，不再遮擋底部化合槽槽分。
- **跨平台震動回饋模組（`FB-005`）**：新增 `src/ui/haptics.js`，Android 採用 `navigator.vibrate()`，iOS 17.4+ 導入隱藏原生 `<input type="checkbox" switch>` 觸發 Taptic Engine 系統輕震，並於右上 `☰` 選單加入震動開關。

---

## [v0.1.0] — 2026-12-23

### 新增（單局 15 關可玩原型）
- **純模擬物理引擎 (`src/engine/`)**：
  - 獨立重寫固定步長 `1/240s` 物理引擎（`world.js`、`board.js`、`collide.js`、`rng.js`、`events.js`），不依賴 `rules/` 與 DOM。
  - 支援決定性種子亂數、可重建空間網格（`rebuildIndex()`）、彈珠質量權重（`[0.25, 3.0]`）、撞擊力度回報（`impact` / `impulse`）、蒸氣閥門暗道、滑回補射佇列，以及預留釘子齒輪／分裂／噴射介面。
  - 原質機台設定（`src/cabinets/classic.js`）：`400 × 560` 邏輯座標、上方盤面結構下移 `+8` 單位、中段原大型彈跳墊改為普通銅釘、底部統一 5 大槽 × 2 半槽化合槽模型。
- **核心規則、15 關流程與卡牌鉤子骨架 (`src/rules/`, `src/run/`, `src/cards/`)**：
  - 15 關排程（`Ante 1～4` 小・小・中 ＋ `Ante 5` 小・小・尾關 Boss `黃銅鍋爐偶`），原型階段未達標仍強制放行通關並於結算清楚標示。
  - 完整實作 8 項中關干擾（暫跳過 `forbidden_sage` 禁忌賢者）與全部 7 項 Boss 干擾，單局開局預抽並於商店／圓弧地圖預告（暫不實作刷新鈕）。
  - 尾關 Boss 雙軌裝甲減傷（`0.5× / 0.8× / 1.0×`）與獨立 `1 HP` 鎖血機制；催化階段自動全數投入機台外賢者之石（遇 `sage_gaze` 例外）；Phase 3 達標支援無頭高速模擬 **Skip**。
  - 完整建立全部 18 個事件鉤子（`src/cards/hooks.js`）與 5 格預留空卡槽（本版不實裝任何卡片）；`src/rules/element_interactions.js` 依規範維持空接口。
- **直式 9:16 介面、繪製與合成音效 (`index.html`, `src/styles.css`, `src/ui/`, `src/render/`, `src/audio/`)**：
  - 對齊 `docs/ui_layout.md`（v1.1）與 `tools/layout-sandbox.html`：頂部 HUD 戰況 ↔ 無連線圓弧地圖（含長按干擾大卡）、Boss 裝甲血條與 Phase 3 全幅橫幅、機台狀態條 ↔ `18px` 極細條、統一懸浮實體拉桿（P0 下拉蓄力過載震動 ＋ 非 P0 鎖定為 1:1 垂直抽屜滑動、遊戲中上滑自動暫停）、長按盤面 `2×` 加速、極簡商店與空背包。
  - 右上 `☰` 選單內附原型測試除錯列（跳關、跳階段、切換高級鍊成狂熱、資源調整、指定干擾、指定種子重開、即時事件鉤子 Log 與靜音開關）。
  - WebAudio 程式合成基礎回饋音效（無外部音檔）。
- **測試與本機啟動工具**：
  - 新增瀏覽器自動化決定性測試頁 `tests/sim.test.html`（6 項核心測試全數通過）。
  - 新增 `tools/serve-game.ps1` 與 `啟動遊戲.bat`（本機 `http://localhost:8766/`）。

---

## [v0.0.1] — 2026-12-22 ～ 2026-12-23（企劃規格與工具定案）
- 定案核心規則規格書 `core_rules.md`（v13，統一「煉金／鍊成」與「化合槽／五行化合槽／槽分」用語）。
- 定案手機直式介面規範 `docs/ui_layout.md`（v1.1）與互動佈局沙盒 `tools/layout-sandbox.html`。
- 建立程式架構草案 `docs/architecture.md`（v0.1）與專案導覽 `README.md`。
- 建立卡牌資料單一資料源 `data/cards.json`（Schema v3）與本機視覺化共編工具 `tools/card-editor.html`、`tools/serve-editor.ps1`、`tools/啟動卡牌編輯器.bat`。
