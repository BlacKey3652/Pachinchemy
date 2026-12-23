# Changelog

本專案的版本變更紀錄採語意化版本（Semantic Versioning）維護。

---

## [v0.1.1] — 2026-12-23

### 介面與實機手感調校（對應 `docs/feedback.md` `FB-001` ～ `FB-005`）
- **iOS PWA 滿版與動態島背景延伸（`FB-001`）**：
  - 新增 `manifest.json`（`display: "standalone"`）、蒸氣龐克煉金圖示 `icon.svg`，以及 `index.html` iOS PWA `black-translucent` meta 設定。
  - 將 `env(safe-area-inset-top)` 併入 `.top-hud` 自身，讓一般關卡頂部底色漸層與尾關 Boss Phase 3 全幅橫幅無縫延伸至動態島區域，所有 HUD 資訊固定於 `.hud-inner` 原位不動。
- **徹底消除 iOS PWA 底部黑邊空隙與拉桿裁切（`FB-002`）**：
  - 修復 iOS PWA `black-translucent` 下 `100dvh` 少算 `59px` 動態島高度導致底部斷層的問題：Standalone 模式改採 `100vh / 100lvh`（搭配 `html.is-standalone` 偵測）吃滿整個物理螢幕，底部僅留緊湊 `~13px` 小白條緩衝；同步修正 `launch-control.js` 最大拉桿行程避免 `T1` 觸底被裁切，並校正商店抽屜高度確保按鈕零重疊。
- **大盤面優先與頂部儲槽完整呈現（`FB-003`）**：
  - 物理座標維持 `400 × 560` 不變，新增 `BOARD_VIEW`（`x: 10..388`, `y: 12..550`）視窗投影並取消狀態條與盤面重疊（儲槽完整露出），在釋放完整 `874px` 高度後優先最大化機台盤面並與底部五行化合槽、右側拉桿像素級對齊；同步更新 `docs/ui_layout.md`。
- **預覽盤面提示條避讓（`FB-004`）**：將 `.target-banner` 上移至 `bottom: 78px`，不再遮擋底部化合槽槽分。
- **音效音量提升與跨平台震動修正（`FB-005`）**：
  - `src/audio/synth.js` 加入動態壓縮器（`DynamicsCompressorNode`）與 `3.5×` 主增益放大器，讓手機喇叭音效清脆響亮不破音；新增頂部吐珠（`spawn`）、分層進爐升調（`furnaceEnter`）、節流金屬釘撞擊（`pinHit`）、強力互撞（`ballHit`）與元素共鳴（`resonance`）音效。
  - 新增 `src/ui/haptics.js`（Android 支援拉桿超載 3 段強度／頻率脈衝震動；iOS 17.4+ 採視窗內非零透明度 `<input type="checkbox" switch>`），並於右上 `☰` 選單加入震動開關與原生 `⚡ 測試震動` 按鈕。
- **HUD、演出、比例統一與規則追加調整（波次 1 追加）**：
  - **進關與桌面比例**：新增 `.wallet-pinned` 無縫交棒避免進關貨幣槽跳動；桌面與手機統一對齊 `402×815` 比例，桌面瀏覽器自動盡量放大填滿視窗。
  - **HUD 重構**：圓弧地圖改 `50%` 置中並加大左邊距；`☰` 選單鍵移至機台右上角拱門空白處並與左側階段徽章水平對齊（商店動作列同步加入 `☰` 按鈕，不再擠壓目標分數）。
  - **拉桿與盤面細節**：上修拉桿 `100%` 位置、微降起始彈珠並讓撞針對齊左側分數框線（`y = 503`）；大幅變細轉化熔爐外圈邊界線（`1.1px`）。
  - **演出與狀態提示**：新增佇列式階段／事件小橫幅過場（催化／狂熱／高級狂熱／元素共鳴）；結算頁面加入淡入淡出轉場；Boss 傷害光束延遲 `0.24s` 發射；長按預覽大卡提至最高層級（`z-index: 95`）；投料完畢右側改顯示已產金彈數（`furnaceSpawns`）；修復尾關額外投入提示重複閃爍問題。
  - **規則與除錯**：一般機台蒸氣閥門僅於投料階段啟用（黑化機台額外於催化啟用）；Phase 3 預設每波不重置 Combo（`RESET_COMBO_EACH_WAVE = false`）；原質機台固定配置 4 元素釘各 1 顆供測試（附發光環）；Debug 選單新增「↻ 重試本關」、獨立五行化合槽 `+1`、各珠基礎分 `+1` 與機台倍率 `+0.1`。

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
