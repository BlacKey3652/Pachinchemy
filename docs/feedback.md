# Pachinchemy — 待修改回饋與排程追蹤

本文件與 [CHANGELOG.md](../CHANGELOG.md) 一對一版本對應，用於記錄每一波實機試玩回饋、擬定**預計修改方向**，經人工確認後才一併實作並發佈新版本。

## 狀態定義
- **`[待確認]`**：已收錄回饋與預計修改方向，待使用者確認或調整。
- **`[已確認]`**：修改方向已定案，準備一併實作。
- **`[已實裝 vX.Y.Z]`**：已完成修改、通過測試並同步記錄於 `CHANGELOG.md`。
- **`[暫緩]`** / **`[不調整]`**：暫不納入本版或維持現狀。

---

## 待處理波次（目標版本：`v0.1.2`｜排定修改清單）

| 編號 | 類別 | 回饋現象／需求 | 預計修改方向 | 預計影響檔案 | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **FB-006** | 物理 / 干擾 | 中關干擾「閥門鏽死 (`rusty_valve`)」生效時，閥門口可能卡球／異常連彈。 | 待確認採用方向：<br>1. 移除碰撞判定但保留視覺（較不符合「阻擋」的直覺）。<br>2. 額外產生阻擋反彈力量／封口斜板滑出保護（待確定）。<br>定案後補上鏽死閥門百球無卡死回歸測試。 | `src/engine/world.js`<br>`src/cabinets/classic.js`<br>`tests/sim.test.html` | `[待確認]` |
| **FB-007** | 操作 / 手感 | 擬增加按住檯面範圍 `3×` 倍速模擬功能。 | 評估取代現行 `2×` 或設為切換段位（如長按 `2×`、再點／選單切 `3×`），並確認 `3×` 固定步長推演效能與音效節流穩定度。 | `src/main.js`<br>`src/styles.css` | `[待確認]` |
| **FB-008** | 除錯 / 測試 | 新增起始珠子種類測試功能。 | 於 `☰` 除錯選單加入起始球種切換（如鉛彈／金彈／賢者之石／爐心彈與未來替換彈），方便測試各類球體物理、質量與計分管線。 | `src/ui/overlays.js`<br>`src/rules/stage.js`<br>`src/main.js` | `[待確認]` |
| **FB-009** | UI / 盤面美術 | 頂部投放槽視覺修改（目前實際產生金珠位置與上方三孔槽造型不貼合）。 | 重新調整頂部儲槽外觀、位置與實際吐球座標 `reservoir.outlets`，使其與盤面頂拱及出球動畫完全吻合。 | `src/render/board-painter.js`<br>`src/cabinets/classic.js` | `[待確認]` |
| **FB-010** | UI / 盤面美術 | 土元素釘（`earth`）顏色與一般銅釘過於相近，難以一眼辨識。 | 預計調整土元素釘之主色相／對比度、外環顏色或附加元素幾何符號，使其與普通銅釘有明確區隔。 | `src/render/board-painter.js` | `[待確認]` |
| **FB-011** | 除錯 / 測試 | 測試用跳階段按鈕中，「重試本關」與「P0 投料」功能重複。 | 預計將「重試」改為回到**商店頁面（關卡開始前狀態）**，並將「P0 投料」按鈕文字改為「**P0 待機**」。 | `src/ui/overlays.js`<br>`src/main.js` | `[待確認]` |
| **FB-012** | UI / 操作 | 倍速提示介面（`#speedBadge`）被右上角無框 `☰` 選單鈕蓋住；規劃與達標提早結算功能整合。 | 重新定位並整合 `#speedBadge` 與 `#btnSkip`（註：目前 Phase 3 已實裝達標 `⏩ Skip` 無頭快進，P1／P2 尚未實裝提早結算），確保不與 `☰` 選單重疊。 | `index.html`<br>`src/styles.css`<br>`src/main.js`<br>`src/rules/stage.js` | `[待確認]` |
| **FB-013** | 規則 / 物理 / 平衡 | 元素共鳴的熔爐範圍加成（現行 `1.2×`）太大；須防止熔爐放大時穿過周圍既有實牆。 | 待討論調降共鳴放大倍率，並設定熔爐放大總倍率上限（clamp），避免多重放大疊加後穿透弧形導引／承托隔板。 | `src/rules/tuning.js`<br>`src/rules/stage.js`<br>`src/engine/world.js`<br>`core_rules.md` | `[待確認]` |

---

## 已歸檔波次（對應 CHANGELOG.md）

### 波次 1（含追加調整）：實裝於 [`v0.1.1`](../CHANGELOG.md#v011--2026-12-23)（2026-12-23｜iPhone 17 PWA 滿版、音效震動、HUD 與規則微調）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-001 ～ FB-005** | UI / PWA / 手感 | iPhone 17 動態島延伸、消除底部黑邊、拉桿防裁切、大盤面左右貼滿、預覽提示條避讓、音量加大與 iOS 震動測試鈕。 | 新增 `manifest.json`、`icon.svg`、`black-translucent`、Standalone `100lvh`、`BOARD_VIEW`、`DynamicsCompressor` `3.5×` 主增益、iOS `switch` 震動測試鈕。 | `[已實裝 v0.1.1]` |
| **追加 A（進關動畫與版面）** | UI / HUD | 進關時貨幣槽會從上往下滑；桌面瀏覽器畫面太小且與手機比例不一致；地圖未置中、左側邊距太小；選單鍵擠壓目標分數；左上階段徽章與右上選單未對齊；預覽大卡需置頂；結算頁需淡入淡出。 | 新增 `.wallet-pinned` 無縫交棒防跳動；桌面／手機統一 `402×815` 比例並放開桌面自動放大上限；地圖改 `w * 0.5` 置中並加大左邊距；`☰` 移至機台右上角（商店亦附 `☰`）且與 `投料` 徽章同高垂直置中；`.inspect-backdrop` 拉升至 `z-index: 95`；結算彈窗改透明度／縮放平滑淡入淡出。 | `[已實裝 v0.1.1]` |
| **追加 B（手感、音效、演出）** | 音效 / 震動 / 演出 | 頂部吐珠／進爐／強碰撞音效；Android 超載分階震動；拉桿上修 `100%` 且撞針齊平槽框；爐心邊界變細；切換階段橫幅過場；傷害光束延遲；右側顯示已產金彈；修復尾關額外投入提示重複閃爍。 | `synth.js` 補齊 `spawn`／分層 `furnaceEnter`／節流 `pinHit`／`ballHit`／`resonance`；Android 超載 3 段頻率脈衝震動；拉桿 `100%` 上修且撞針齊平 `y=503`；爐心改 `1.1px` 細線；新增佇列式 `#stageBannerLayer`；Boss 光束延遲 `0.24s`；右側改顯 `furnaceSpawns`；`#bsbExtraFlash` 獨立節點只播一次。 | `[已實裝 v0.1.1]` |
| **追加 C（規則與除錯）** | 規則 / 除錯 | 蒸氣閥門僅投料啟用（黑化含催化）；Phase 3 每波不重置 Combo；固定 4 顆元素釘測試；Debug 補重試本關、獨立五行+1、各珠基礎分+1、機台倍率+0.1。 | 同步更新 `core_rules.md`、`world.js`、`stage.js`、`tuning.js`、`classic.js`（4 元素釘各 1 顆＋發光環）、`run.js`（常駐測試加值）與 `overlays.js`。 | `[已實裝 v0.1.1]` |
| **追加 D（演出、選單、預覽區）** | UI / 演出 / 手感 | Boss 傷害動畫改由跳出數字發射並依傷害／血量比例分級；移除商店內 `☰` 並改為無外框粗體三橫槓；階段徽章恢復壓邊；演出動態分大動態（暫停模擬）／小橫幅（不暫停）；拉桿 `100%` 上修但實體鈕仍可拉到底；預覽盤面返回區擴大至整個底部五個五行化合槽（視覺框略內縮）；取消目標分數切換地圖時的兩段動態。 | 合併 `addBossDamageSequence` 3 級光束／震動／音效；`overlays.js` 實作 `tier: 'major' | 'small'` 雙層級佇列過場並連動 `pausedByCutIn`；移除 `#btnShopMenu` 並將 `#btnHudMenu` 改為無框粗體 SVG；`.bsb-phase` 恢復 `top: 10px` 壓邊；`.hud-right-col` 固定垂直置中；`launch-control.js` 拆分 `powerMaxPull` 與 `visualMaxPull`；`dock.js` 以 `BOARD_VIEW` 精準定位 `#previewReturnZone`（標註未來盤面修改模式會隱藏此區）。 | `[已實裝 v0.1.1]` |
| **追加 E（檯面、血滴動態、Phase 0、熔爐半徑、元素音效）** | UI / 規則 / 音效 | 商店預覽改稱「檯面」並換圖示、返回區拉高至分隔高度；目標圖示與數字整組縮放且 `5-3` 用 `🩸` 並展開 `剩餘/上限` 動態；階段狀態欄再微降壓邊一半；新增 Phase 0「待機」（`P0→P1` 不演動態）；熔爐圈圈對齊實際捕獲半徑；四元素燈條亮起加獨立音效。 | `shop-view.js` / `index.html` 換裝機台拱門 SVG 與「檯面」用語；`dock.js` 返回區擴大至 `y=455..548`；`hud.js` + `styles.css` 改 `transform: scale()` 整組縮放與 `.boss-hp-rem-wrap` 展開動畫；`.bsb-phase` 調為 `top: 17px`；`status-bar.js`（補齊 `ready -> 待機`）+ `index.html` 初始態 + `core_rules.md` 新增 Phase 0「待機」；`board-painter.js` 爐心圈精準繪於 `captureR * scale`；`elements.js` / `stage.js` / `synth.js` 加入四元素獨立點亮音效；同步 `docs/ui_layout.md` 至 v1.2 並新增 iOS PWA 重加提醒規範。 | `[已實裝 v0.1.1]` |
