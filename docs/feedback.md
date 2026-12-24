# Pachinchemy — 待修改回饋與排程追蹤

本文件與 [CHANGELOG.md](../CHANGELOG.md) 一對一版本對應，用於記錄每一波實機試玩回饋、擬定**預計修改方向**，經人工確認後才一併實作並發佈新版本。

## 狀態定義
- **`[待確認]`**：已收錄回饋與預計修改方向，待使用者確認或調整。
- **`[已排定]`**：修改方向已定案並排入本波次實作清單。
- **`[已實裝 vX.Y.Z]`**：已完成修改、通過測試並同步記錄於 `CHANGELOG.md`。
- **`[暫緩]`** / **`[不調整]`**：暫不納入本版或維持現狀。

---

## 待處理波次（目標版本：`v0.1.3`｜排定修改清單）

| 編號 | 類別 | 回饋現象／需求 | 預計修改方向 | 預計影響檔案 | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **FB-006** | 物理 / 干擾 | 中關干擾「閥門鏽死 (`rusty_valve`)」生效時，閥門口可能卡球／異常連彈。 | 待確認採用方向：<br>1. 移除碰撞判定但保留視覺（較不符合「阻擋」的直覺）。<br>2. 額外產生阻擋反彈力量／封口斜板滑出保護（待確定）。<br>定案後補上鏽死閥門百球無卡死回歸測試。 | `src/engine/world.js`<br>`src/cabinets/classic.js`<br>`tests/sim.test.html` | `[待確認]` |
| **FB-008** | 除錯 / 測試 | 新增投料彈／起始球種測試功能。 | 於 `☰` 除錯選單加入投料彈與測試球種切換（如鉛彈／金彈／賢者之石／爐心彈與未來投料彈替換卡），方便測試各類球體物理、質量與計分管線。 | `src/ui/overlays.js`<br>`src/rules/stage.js`<br>`src/main.js` | `[待確認]` |
| **FB-009** | UI / 檯面美術 | 頂部投放槽視覺修改（目前實際產生金彈位置與上方三孔槽造型不貼合）。 | 重新調整頂部儲槽外觀、位置與實際吐球座標 `reservoir.outlets`，使其與檯面頂拱及出球動畫完全吻合。 | `src/render/board-painter.js`<br>`src/cabinets/classic.js` | `[待確認]` |
| **FB-012** | 規則 / 物理 / 平衡 | 元素共鳴的熔爐範圍加成（現行 `RESONANCE_FURNACE_SCALE = 1.45`）太大；須防止熔爐放大時穿過周圍既有實牆。 | 待討論調降共鳴放大倍率，並設定熔爐放大總倍率上限（clamp），避免多重放大疊加後穿透弧形導引／承托隔板。 | `src/rules/tuning.js`<br>`src/rules/stage.js`<br>`src/engine/world.js`<br>`core_rules.md` | `[待確認]` |
| **FB-018** | UI / 手感 / 震動 | **搖台回饋對齊（觸覺／視覺／物理強度）**（由原 `FB-013` 拆出）。 | 待 `FB-013` 搖台物理實裝並實機試玩後，細調對齊手機震動（觸覺）、鏡頭／機台位移幅度（視覺）與剛體傳遞速度（物理強度）三者之回饋曲線與手感一致性。 | `src/render/effects.js`<br>`src/ui/haptics.js`<br>`src/engine/world.js` | `[待確認]` |

---

## 已歸檔波次（對應 CHANGELOG.md）

### 波次 2：實裝於 [`v0.1.2`](../CHANGELOG.md#v012--2026-12-24)（2026-12-24｜純圖示提示區、全階段 Skip、逆時發條、中離鎖定、真實搖台、沙盒釘子定案與視覺回饋）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-007** | UI / 操作 / 流程 | 整併 `3×` 倍速、避免被右上 `☰` 蓋住並擴展全階段 Skip。 | 移除舊 `#speedBadge`/`#pauseBadge`，於左側階段徽章下方新增無中文純圖示提示區 `#stageIconStrip`（`3x` 脈衝／`⏸`／`⏭`）；`stage.js` 實作 `canSkipStage()`／`fastForwardStage()`（`P1～P3`、禁忌石限 `P3`），點擊鎖閉底層觸控並以 `world.cloneForVisualPlayback()` 播放 `8×` 純球體背景動畫，結算頁支援「保險絲已燒毀」標記。 | `[已實裝 v0.1.2]` |
| **FB-010** | UI / 檯面美術 | 土元素釘與銅釘過於相近。 | 依沙盒定案更新 `board-painter.js`：普通銅釘移色 `H=34°`、去外框、加固定偽隨機單線一字螺口；元素釘放大為 `5.5`（土 `6.0`）配 `0.75` 細框、土元素改 `#dfbd5b` 深暗緣漸層；移除 `drawActiveElementPinGlow` 激活外環。 | `[已實裝 v0.1.2]` |
| **FB-011** | 除錯 / 測試 | 跳階段按鈕重試與 P0 重複。 | 選單「重試本關」改為「↻ 重試（回商店）」呼叫 `retryStageToShop()`；「P0 投料」改名為「P0 待機」。 | `[已實裝 v0.1.2]` |
| **FB-013** | 規則 / 物理 / 手感 | 實裝真實接觸傳遞搖台模擬與測試開關。 | `collide.js` 碰撞納入 `boardVx/boardVy` 相對速度（半空球完全不受影響、防穿牆）；`world.js` 新增 `triggerNudge(hitXNorm)`（左右方向偏移＋`0.65s` 模擬時間冷卻）；`☰` 選單新增「允許拍打」開關，開啟時自動停用長按 `3×` 加速。 | `[已實裝 v0.1.2]` |
| **FB-014** | 經濟 / UI / 流程 | 新增第三種貨幣 **`逆時發條`**。 | `tuning.js` / `run.js` 新增開局 `1` 個銀色小齒輪 `rewindSpring`；底部與商店貨幣列改為三欄並列；支援 `☰` 主動消耗與結算敗北自動消耗（含齒輪倒轉過場動畫），統一退回 `P0` 頭且不回溯狀態（保留資源／強化／損毀、重置當關分數與 Boss 血量／裝甲、新開商店、推進重試種子 `stage-${idx}-retry-${n}` 並重抽封印）。 | `[已實裝 v0.1.2]` |
| **FB-015** | 物理 / UI / 系統 | 中離／回歸決定性鎖定與介面。 | `P0 → P1` 放手寫入獨立 `localStorage` 快照（`pachinchemy_p1_lock_v1`）；重整重開自動還原至凍結態（`launchControl.setFrozenPower()` 預拉鎖定＋共用變暗遮罩＋`⏸`），點擊任意處（排除右上 `☰`）播放 `~0.4s` 微震釋放動畫＋發射音效後重播相同結果。 | `[已實裝 v0.1.2]` |
| **FB-016** | UI / 轉場 | 唯讀背包暫停遮罩與過渡動畫統一。 | 新增 `#boardDimMask` 共用機台變暗遮罩取代舊暫停文字；`☰` 選單鈕、`#stageIconStrip` 與遮罩全面同步 `.board-status-bar` `0.34s` 轉場節奏並隨抽屜拖曳即時連動。 | `[已實裝 v0.1.2]` |
| **FB-017** | 規則 / 計分 | `forbidden_stone` 負分公式重構與 Boss 裝甲對稱減傷。 | 僅重構公式結構（未實裝禁忌賢者石卡片／干擾）：`BASE_SCORES.forbidden_stone` 改存正數 `5`，`scoreBall()` 末端乘獨立 `scoreSign = -1`；`applyBossDamage()` 採 `Math.sign(score) * Math.max(1, Math.round(Math.abs(score) * mult))`（`null_alchemy` 歸零優先）。 | `[已實裝 v0.1.2]` |
| **FB-019** | UI / 動畫 | 金彈需求燈條取消兩階段橫移。 | `status-bar.js` 與 `styles.css` 統一商店 `#bsbShopStones`（固定 `62px`）與遊玩紅石袋水平佈局計算，使 `#bsbGoldBar` 在抽屜開合間零水平位移、僅沿垂直中心純上下拉伸。 | `[已實裝 v0.1.2]` |
| **FB-020** | UI / 演出 | Boss 傷害光束瞄準血量線前沿＋隨機弧度。 | `hud.js` 新增 `getBossVisualHpRatio()`；`effects.js` 將光束終點映射至血條當前前沿座標，並以二次貝茲曲線繪製帶隨機側向偏移之弧線光束。 | `[已實裝 v0.1.2]` |
| **FB-021** | UI / 回饋 | 底部三貨幣列增加動畫回饋。 | `dock.js` 新增 `syncWallet(animate)` 偵測正向增量，觸發對應項目 `.wallet-pop` 彈跳發光動畫與合併式上浮 `+N` 氣泡提示。 | `[已實裝 v0.1.2]` |
| **追加排查修正** | 規則 / 決定性 / 音效 | 排查回報：P2→P3 未重置 Combo、Skip 沒跳結算且化合槽分隔消失、中離回歸結果不一致、熔爐吸收與碰撞音效過弱。 | `enterFever()` 補 `combo.resetAll()`；`fastForwardStage()` 結束補派發 `stageSettle` 並修正 `skipBgWorld` 傳 `null` 渲染崩潰與 `cloneForVisualPlayback()` 消耗 RNG 問題；`stage.tick()` 全面改採 `1/240s` 固定步長累加器；重塑 `furnaceEnter`（帶通吸入掃頻＋鐘鳴）並強化 `pinHit`/`ballHit`、修正發射重播與壓縮器搶壓；補 Tests 11–12。 | `[已實裝 v0.1.2]` |

### 波次 1（含追加調整）：實裝於 [`v0.1.1`](../CHANGELOG.md#v011--2026-12-23)（2026-12-23｜iPhone 17 PWA 滿版、音效震動、HUD 與規則微調）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-001 ～ FB-005** | UI / PWA / 手感 | iPhone 17 動態島延伸、消除底部黑邊、拉桿防裁切、大盤面左右貼滿、預覽提示條避讓、音量加大與 iOS 震動測試鈕。 | 新增 `manifest.json`、`icon.svg`、`black-translucent`、Standalone `100lvh`、`BOARD_VIEW`、`DynamicsCompressor` `3.5×` 主增益、iOS `switch` 震動測試鈕。 | `[已實裝 v0.1.1]` |
| **追加 A（進關動畫與版面）** | UI / HUD | 進關時貨幣槽會從上往下滑；桌面瀏覽器畫面太小且與手機比例不一致；地圖未置中、左側邊距太小；選單鍵擠壓目標分數；左上階段徽章與右上選單未對齊；預覽大卡需置頂；結算頁需淡入淡出。 | 新增 `.wallet-pinned` 無縫交棒防跳動；桌面／手機統一 `402×815` 比例並放開桌面自動放大上限；地圖改 `w * 0.5` 置中並加大左邊距；`☰` 移至機台右上角（商店亦附 `☰`）且與 `投料` 徽章同高垂直置中；`.inspect-backdrop` 拉升至 `z-index: 95`；結算彈窗改透明度／縮放平滑淡入淡出。 | `[已實裝 v0.1.1]` |
| **追加 B（手感、音效、演出）** | 音效 / 震動 / 演出 | 頂部吐珠／進爐／強碰撞音效；Android 超載分階震動；拉桿上修 `100%` 且撞針齊平槽框；爐心邊界變細；切換階段橫幅過場；傷害光束延遲；右側顯示已產金彈；修復尾關額外投入提示重複閃爍。 | `synth.js` 補齊 `spawn`／分層 `furnaceEnter`／節流 `pinHit`／`ballHit`／`resonance`；Android 超載 3 段頻率脈衝震動；拉桿 `100%` 上修且撞針齊平 `y=503`；爐心改 `1.1px` 細線；新增佇列式 `#stageBannerLayer`；Boss 光束延遲 `0.24s`；右側改顯 `furnaceSpawns`；`#bsbExtraFlash` 獨立節點只播一次。 | `[已實裝 v0.1.1]` |
| **追加 C（規則與除錯）** | 規則 / 除錯 | 蒸氣閥門僅投料啟用（黑化含催化）；Phase 3 每波不重置 Combo；固定 4 顆元素釘測試；Debug 補重試本關、獨立五行+1、各珠基礎分+1、機台倍率+0.1。 | 同步更新 `core_rules.md`、`world.js`、`stage.js`、`tuning.js`、`classic.js`（4 元素釘各 1 顆＋發光環）、`run.js`（常駐測試加值）與 `overlays.js`。 | `[已實裝 v0.1.1]` |
| **追加 D（演出、選單、預覽區）** | UI / 演出 / 手感 | Boss 傷害動畫改由跳出數字發射並依傷害／血量比例分級；移除商店內 `☰` 並改為無外框粗體三橫槓；階段徽章恢復壓邊；演出動態分大動態（暫停模擬）／小橫幅（不暫停）；拉桿 `100%` 上修但實體鈕仍可拉到底；預覽盤面返回區擴大至整個底部五個五行化合槽（視覺框略內縮）；取消目標分數切換地圖時的兩段動態。 | 合併 `addBossDamageSequence` 3 級光束／震動／音效；`overlays.js` 實作 `tier: 'major' | 'small'` 雙層級佇列過場並連動 `pausedByCutIn`；移除 `#btnShopMenu` 並將 `#btnHudMenu` 改為無框粗體 SVG；`.bsb-phase` 恢復 `top: 10px` 壓邊；`.hud-right-col` 固定垂直置中；`launch-control.js` 拆分 `powerMaxPull` 與 `visualMaxPull`；`dock.js` 以 `BOARD_VIEW` 精準定位 `#previewReturnZone`（標註未來盤面修改模式會隱藏此區）。 | `[已實裝 v0.1.1]` |
| **追加 E（檯面、血滴動態、Phase 0、熔爐半徑、元素音效）** | UI / 規則 / 音效 | 商店預覽改稱「檯面」並換圖示、返回區拉高至分隔高度；目標圖示與數字整組縮放且 `5-3` 用 `🩸` 並展開 `剩餘/上限` 動態；階段狀態欄再微降壓邊一半；新增 Phase 0「待機」（`P0→P1` 不演動態）；熔爐圈圈對齊實際捕獲半徑；四元素燈條亮起加獨立音效。 | `shop-view.js` / `index.html` 換裝機台拱門 SVG 與「檯面」用語；`dock.js` 返回區擴大至 `y=455..548`；`hud.js` + `styles.css` 改 `transform: scale()` 整組縮放與 `.boss-hp-rem-wrap` 展開動畫；`.bsb-phase` 調為 `top: 17px`；`status-bar.js`（補齊 `ready -> 待機`）+ `index.html` 初始態 + `core_rules.md` 新增 Phase 0「待機」；`board-painter.js` 爐心圈精準繪於 `captureR * scale`；`elements.js` / `stage.js` / `synth.js` 加入四元素獨立點亮音效；同步 `docs/ui_layout.md` 至 v1.2 並新增 iOS PWA 重加提醒規範。 | `[已實裝 v0.1.1]` |
