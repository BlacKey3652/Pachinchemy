# Pachinchemy 架構設計（v0.3）

依據：[core_rules.md](../core_rules.md)（規格 v15）、[ui_layout.md](ui_layout.md)（介面佈局 v1.4）、[motion_and_feedback.md](motion_and_feedback.md)（動態演出與回饋 v1.0）加上 [reference/](../reference/README.md)（原站「黑洞沼澤 RUSH」的完整原始碼）。
定位：`reference/` 只讀，用來看架構和機制的做法。新專案在 `src/` 重寫。

---

## 1. 從 reference 學到的架構

原站有 5 個層次，彼此沒有互相依賴，這點要保留：

```
RushRules      純函式規則（種子 → 波次表、賠率）      無 DOM、無時間
MarblePhysics  固定步長模擬（World.update → events[]） 無 DOM、可重播
Phase machine  setPhase / openWave / advanceOne        把事件翻成遊戲流程
Painters       ArcadePaint / FestivalArt / HUD         只讀狀態，不改狀態
Audio / Net    WebAudio、錢包、大廳                    可整個拔掉（我們已經證明）
```

值得直接沿用的做法：
- **事件輸出而非回呼**：`world.update(dt)` 回傳 `events[]`（`launch / hit / hole / score / valveOpen…`）。規則層、動畫層、音效層都只讀事件。這就是 core_rules §7 的事件鉤子。
- **資料驅動的盤面**：`board = {pins, pads, rails, reservoir, furnace, slots, valves}` 是純資料。
- **固定步長 1/240 秒** 加 accumulator，換裝置也一致。
- **相撲小門機制**：撞開 2.75 秒、第二顆從暗道進洞才算。這就是新版的**蒸氣閥門**。
- **貯珠槽三出口**：進洞一顆吐 3 顆，這就是新版的**轉化熔爐**。
- 上位 RUSH 的 10 格盤面（`upper` 模式）：新版**《分流鍊成陣》**卡牌可直接用。

必須改的地方（reference 的限制）：

| reference 的做法 | 對新設計的問題 | 新做法 |
|---|---|---|
| 網格索引在模組載入時一次建好（`cells`） | 釘子可於商店轉化為元素釘並升級（維持固定半徑與反彈係數，但不同機台佈局或卡牌仍可能動態增減盤面物件） | 盤面變動後呼叫 `board.rebuildIndex()`，或只重建受影響的格子 |
| 全域單例 `const board`、`rails` | 每個機台塗裝（`cabinet_type`）要不同佈局 | `createBoard(config)` 回傳實例，`World` 持有 |
| 球只分普通、金（`isBonus`）、紅（`isFinal`） | 要有投料彈（預設鉛彈）、金彈、賢者原石、禁忌賢者石、爐心彈五大類 | `ball.kind` 欄位，各自的行為寫在 `ballKinds`／計分表（`forbidden_stone` 採正數基礎分＋獨立 `score_sign = -1`） |
| 捕捉半徑用 `portalScale` 的固定幾個值；進洞永遠有效 | 元素共鳴要連續縮放；熔爐要能關閉（標準機台 Phase 3） | `world.furnace.scale` 與 `world.furnace.isOpen` 隨時可改；`isOpen=false` 時 `furnaceEntry` 直接回傳 null，球當一般物體處理 |
| 規則和演出混在 `arcade.js` 一個 600KB 檔案 | 難以維護 | 分成 ES module，見下 |
| 結果由伺服器種子決定 | 新遊戲是離線肉鴿，且須防止中離重刷結果 | 保留決定性種子，並建立**發射後結果鎖定原則**（`P0→P1` 放手即寫入獨立 `P1` 開頭鎖定快照供中離回歸重播，與 `逆時發條` 分離；未來僅「真實搖台」預留為手動例外；開發若發現任何不可控或意外重抽缺口須即時提出） |

---

## 2. 資料夾結構

```
Pachinchemy/
  core_rules.md           規格（v15）
  data/cards.json         全品類卡牌／消耗品／定價／配方／標籤池單一資料源（Schema v3）
  docs/                   設計文件（ui_layout.md v1.4、motion_and_feedback.md v1.0、assets_spec.md v1.0、architecture.md v0.3、feedback.md）
  assets/                 Runtime 遊戲壓縮成品素材（cards / vfx / board / ui / audio；隨 GitHub Pages 發布）
  art_source/             本地原始工程檔與測試稿（.blend / .psd / .aep / patterns_test；不上傳 GitHub Pages）
  reference/              原站，唯讀
  src/
    engine/               純模擬，不碰 DOM
      world.js              World：球、碰撞、事件輸出（未來預留剛體接觸搖台速度向量與 P1 鎖定快照）
      board.js              createBoard(config)、rebuildIndex()
      collide.js            球對線段、圓、球
      rng.js                種子亂數
      events.js             事件型別常數
    cabinets/             機台塗裝（資料）
      classic.js            預設原質盤面：釘子、pads、閥門、槽位座標
    rules/                遊戲規則，不碰 DOM
      stage.js              單關狀態機：ready(P0) → launch(P1) → catalyst(P2) → fever(P3) → settle（含全階段無頭 Skip）
      fever.js              fever_ruleset：standard、furnace_pool
      economy.js            金幣（gold）、賢者原石／賢者之石（stage_red_stone / red_stone_currency）、逆時發條（rewind_spring）、刷新花費 cost(n)
      modifiers.js          中關干擾（原型實裝 8/9，暫略 forbidden_sage）與 Boss 干擾（7/7）
      scoring.js            scoreBall() 逐顆即時計分（含 score_sign）與 applyBossDamage() 對稱裝甲減傷（§6.2、§8）
      combo.js              各槽 combo（全階段預設不倒數、預留 combo_timeout 介面；P3 預設每波重置，§8.4）
      elements.js           四元素激活計時（隨等級延長，模擬時間倒數、跨階段保留；指示燈分段亮度）、共鳴；熔爐關閉時觸發 onResonanceTrigger 後立即重置
      element_interactions.js  元素與球種狀態微互動查表預留介面（目前僅空接口，實作前須人工確認）
      tuning.js             集中平衡常數單一來源
    run/                  一次 run 的狀態
      run.js                Ante 1–5（小小中×4 + 小小尾，共 15 關）、三貨幣（gold / red_stone_currency / rewind_spring）、中關／Boss 干擾
      shop.js               [規劃中] 每關開始前商店：單卡、卡包、盤面改造零件、無上限背包（backpack）、抽卡權重公式
      alchemy.js            [規劃中] 卡牌鍊成（指定配方、同卡精煉、非配方關聯抽取）
      pressure.js           [規劃中] 壓力等級 1–6 的詞綴
      meta.js               [規劃中] 局外永久進度：圖鑑與配方書、機台解鎖、壓力深度解鎖
    cards/                煉金卡（卡槽煉金卡、煉金零件、煉金藥水；單一資料源為 data/cards.json）
      hooks.js              18 個事件鉤子匯流排與滾動紀錄
      registry.js           卡牌註冊與卡槽工廠（後續接載 data/cards.json 與效果模組）
    ui/                   DOM
      hud.js  status-bar.js  dock.js  launch-control.js  shop-view.js  overlays.js  haptics.js  icons.js  number-roller.js
    render/               Canvas 繪製，只讀狀態
      board-painter.js  effects.js
    audio/
      synth.js              WebAudio 合成（先不用音檔）
    main.js
  tests/
    sim.test.html         瀏覽器內執行的決定性測試
```

技術選擇：**原生 ES modules、不用打包工具、不用框架**。
理由：沒有 Node 環境；reference 也是原生 JS；手機網頁載入快；之後要打包再加 Vite 也不遲。

---

## 3. 核心資料流

```
 玩家輸入 ─▶ launch(power)
                │
        ┌───────▼────────┐
        │  engine/World  │  update(dt) → events[]
        └───────┬────────┘
                │ events
        ┌───────▼────────┐        ┌──────────────┐
        │  rules/stage   │◀──────▶│ cards (hooks)│  onStageStart, onLaunch, onPinHit, onSlotScore…
        │  phase machine │        └──────────────┘
        └───────┬────────┘
                │ state + scoring queue
      ┌─────────┼──────────┐
      ▼         ▼          ▼
    ui/hud   render/     audio/
```

規則：
1. `engine` 不 import `rules`。
2. `rules` 可讀 `engine` 的事件，不能直接改球的位置，只能呼叫 `world.launchLead()`、`world.setFurnace()` 這類公開方法。
3. `render`、`ui`、`audio` 只讀，不改狀態。
4. 卡牌效果只能透過鉤子拿到 `ctx`（唯讀快照加受限的動作 API），不能直接碰 `world`。

### 事件鉤子（完整 18 個，對應 core_rules §7.1）

| 鉤子 | 由哪個事件產生 |
|---|---|
| `onStageStart` | 進入關卡內 Phase 0 待機瞬間（同步觸發《鍊成封印》等開關干擾） |
| `onLaunch` | `launch`（`P0 → P1` 放手發射，同步寫入 `P1` 開頭鎖定快照） |
| `onPinHit` / `onPadHit` | `hit`（`kind = pin / pad`，含 `impact`、`impulse`，釘子另帶 `isElementActive`） |
| `onElementActivate` / `onElementExpire` / `onResonanceTrigger` | `rules/elements` 偵測到元素釘擊中點亮／刷新（含 `isNew`）、計時歸零、四元素同時點亮（含 `furnaceOpen`） |
| `onFurnaceEnter` | `hole` |
| `onValveOpen` / `onValvePass` | `valveOpen`（含 `impact`、`impulse`） / `hole` 且 `viaValve = true` |
| `onBallSplit` | `split`（母球分裂為兩子球，`(ball_base_raw + ball_flight_add)/2`、`mass/2`，附極短互碰免疫） |
| `onSlotScore` | `score`（對應 10 半槽索引 `0..9` 與所屬大槽） |
| `onBurstHit` | `score` 落入 `burst_slot`（即時觸發保險絲損耗）；終局機台（`scrap_slot`）改於波次結算且下波可用球數歸 `0` 時觸發 |
| `onCatalystEnd` | `rules/stage` 於催化階段落定時發出 |
| `onWaveStart` / `onWaveEnd` | `rules/fever` 發出，含 10 半槽落珠數 `counts[10]` |
| `onBossBreak` | Boss 鎖血解除（Phase 2 破甲歸 `0` 或進入 Phase 3） |
| `onStageClear` | 本關進入結算並完成判定時發出 |

### 計分管線（對應 core_rules §6.2 & §8，嚴格先加後乘・逐顆即時結算）

沒有「整關結束才算 Base × Mult」這一步。每顆球落袋（`score` 事件）當下就算一次，輸出三波拆解供 [motion_and_feedback.md](motion_and_feedback.md) §3 演出：

```js
// rules/scoring.js — 純函式（嚴格先加後乘）
function scoreBall(ball, slot, ctx) {
  if (slot.isNullAlchemy) return 0; // 歸零槽優先於一切保底與裝甲減傷
  const p = ctx.params;             // 卡牌可改寫的參數表（含 slotAdd/slotMult/ballAdd/ballMult/machineMult）
  // 區塊 A（Wave 1）：槽分先加後乘 × combo × wave
  const slotAdd = (ctx.slotPotionBonus[slot.group] || 0) + (p.slotAdd?.[slot.group] || 0);
  const slotMult = p.slotMult?.[slot.group] ?? 1.0;
  const highFever = ctx.phase === 'fever' ? ctx.highFeverSlotMult : 1.0;
  const effSlot = (slot.value + slotAdd) * slotMult * highFever;
  const comboMult = Math.pow(p.comboBase, ctx.slotCombo[slot.comboKey] - 1);
  const waveMult = ctx.phase === 'fever' ? Math.pow(p.waveBase, ctx.wave - 1) : 1.0;
  const wave1Val = effSlot * comboMult * waveMult;

  // 區塊 B（Wave 2）：單球嚴格先加後乘（靜態加值＋飛行中加分，先加再乘 ballMult 與 ball.tempMult）
  const ballMult = p.ballMult?.[ball.kind] ?? 1.0;
  const rawBase = ball.kind === 'core'
    ? (p.base.core + (p.ballAdd?.core || 0) + (ball.flightAdd || 0))
    : ((ball.baseRaw ?? ball.base) + (ball.flightAdd || 0));
  const effBall = (rawBase * ballMult) * (ball.tempMult ?? 1.0);
  const wave2Val = wave1Val * effBall;

  // 區塊 C（Wave 3）：終端全局乘區 × 獨立 score_sign
  const finalCardMult = ctx.finalCardMult ?? 1.0;
  const sign = ball.kind === 'forbidden_stone' ? -1 : 1; // 獨立 score_sign，不借用 ball_temp_mult
  const mag = wave2Val * p.machineMult * finalCardMult;
  return sign * Math.max(1, Math.round(mag));            // 正分保底 +1、禁忌石保底 -1
}

// 區塊 D：Boss 裝甲對稱減傷（於光束命中血條時結算；同樣作用於禁忌賢者石回血；null_alchemy 已先回傳 0）
function mitigateBossDelta(delta, armorMult) {
  if (delta === 0) return 0;
  return Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) * armorMult));
}
```

資料位置：
- `ball.baseRaw` / `ball.flightAdd`：**發射時**複製乘算前原始基值（`init_base + ball_add`；`forbidden_stone` 存正數 `5`），飛行途中碰撞／齒輪加分累計於 `ball.flightAdd`，落袋時統一與 `ballMult` 執行**嚴格先加後乘**（分裂時直接切半 `baseRaw + flightAdd`）。
- 底部第 2 排顯示值：`shown_ball_base(k) = (init_base(k) + ball_add(k)) * ball_mult(k)`；金彈動態鎖定為 `(shown_lead_base * 2 + ball_add.gold) * ball_mult.gold`。
- `score_sign`：獨立正負號欄位（預設 `1`，`forbidden_stone` 固定 `-1`），於結算最末端乘入，**不使用 `ball_temp_mult`** 承載負號。
- `params.machineMult` 與 `finalCardMult`：落袋當下即時讀取，支援局內動態加減與條件卡槽觸發。
- `ball.tempMult`：只掛在該顆球上，球消失即丟棄。
- `slotCombo[i] = { combo, timer }`：放在 `rules/combo.js`，每槽一份（全階段預設不倒數；仍保留 `combo_timeout` 選用介面並採模擬時間 `world.time` 確保暫停、快轉、重播一致）。
  - Phase 1：預設不限時（`combo_timeout = null`），整個投料階段內持續累加。
  - 進入 Phase 2 與進入 Phase 3 時所有槽歸零。
  - Phase 2：不倒數，允許整個階段累加（賢者原石有數量上限，天然限制長度）。
  - Phase 3：不倒數；`reset_combo_each_wave` **預設為 `true`**（每波於開波清零，聚焦單波同槽集中爆發；卡牌覆寫為 `false` 時才跨波保留）。

`onSlotScore` 事件的 payload 帶完整三波拆解 `{ ball, slot, slotAdd, slotMult, effSlot, combo, comboMult, waveMult, wave1Val, effBall, wave2Val, machineMult, finalCardMult, tempMult, scoreSign, highFever, score }`，浮字三波演出與卡牌都只讀它。

### 決定性鎖定、中離回歸與全階段 Skip 架構
- **獨立 `P1` 開頭鎖定快照**：`P0 → P1` 放手發射時序列化鎖定起始狀態（卡序、發射力道、亂數種子，以及尾關 `P2` 額外投入之庫存賢者之石數），供中離回歸還原凍結態（拉桿預拉鎖定＋共用機台變暗遮罩＋純圖示 `⏸`）並點擊續播（排除右上 `☰` 熱區），與 `逆時發條`（退回 `P0` 頭新開商店、保留資源與損毀、重置當關分數／Boss 血量與裝甲、推進新種子 `stage-${idx}-retry-${n}` 並重抽封印）嚴格解耦。
- **全階段 Skip（`P1～P3`）**：滿足本關全部過關條件即可觸發（禁忌賢者石生效時僅限 `P3`）。按下後立即鎖閉底層觸控（`pointer-events: none`），複製一份當下狀態於記憶體中無頭跑完至最終結算（含保險絲損毀註記），背景同步以純球體 `8×`（暫定）模擬動畫播放至結算視窗淡入完成（排除會觸發暫停之演出過場，關閉音效／震動／浮字，並設單幀 `dt`／substeps 上限保護）。
- **真實搖台預留**：未來唯一允許手動突破決定性限制的特殊例外，於 `engine/world.js` 與 `collide.js` 採雙層物理傳遞（剛體接觸表面強推力＋輕量方向性全局慣性脈衝，不破壞未搖台場次之決定性）。

UI 與動態回饋（佈局規範見 [ui_layout.md](ui_layout.md) v1.4；動態、字級與音效／震動規範見 [motion_and_feedback.md](motion_and_feedback.md) v1.0；即時更新鐵則見 [.agents/rules/live-ui-sync.md](../.agents/rules/live-ui-sync.md)）：
- `ui/hud.js`、`ui/status-bar.js`、`ui/dock.js`、`ui/launch-control.js`、`ui/shop-view.js`、`ui/overlays.js`、`ui/haptics.js`、`ui/icons.js`、`ui/number-roller.js`：實作頂欄雙態（戰況 ↔ 圓弧地圖）、低耗數值滾動與扣血／扣分延遲白條、機台狀態／極細條與下方純圖示提示區（`3x`/`⏸`/`⏭`）、統一懸浮拉桿鈕、底部四排整合區與觸發彈跳、共用機台變暗遮罩與垂直一體抽屜。只讀 `params` 與狀態快照，不直接改寫規則；任何改變卡槽、基礎分（含 `forbidden_stone` 鏡像）、倍率、五行槽或干擾的操作，須於當下同步刷新 `stage.params`/`stage.state`、`#boardStatusBar`、`#rowElements`、`#rowGauge`、`#rowCards` 與開啟中之大說明卡（購買階段不套用未進關之 `sealed_slot` 屏蔽）。
- `render/effects.js`：負責落槽三波乘區跳分浮字（對數字級曲線）、Boss 定格數字發射 3 級弧線光束（瞄準預計白條中點）與盤面特效（漩渦光束吸入、元素釘放射）。

---

## 4. 單關狀態機（對應 core_rules §4）

```mermaid
stateDiagram-v2
    [*] --> shop: 新局開局（金幣 20 + 賢者之石 1 + 逆時發條 1）
    shop --> standby: 按進關進入 P0 待機（觸發 onStageStart 與開關干擾，鎖定商店與背包）
    standby --> launch: 拉桿放手進入 P1 投料（無過場；鎖定發射起始狀態與 P1 快照）
    launch --> catalyst: 投料彈全部落定
    launch --> settle: 滿足過關條件且點 ⏭ Skip（非禁忌石）
    catalyst --> settle: catalyst_furnace_hits == 0 或滿足過關條件點 ⏭ Skip（非禁忌石）
    catalyst --> fever: catalyst_furnace_hits >= 1
    fever --> fever: 下一波（依 fever_ruleset）
    fever --> settle: 爆爐口無復活 / furnace_pool 球數歸 0 無復活 / 達標點 ⏭ Skip
    settle --> shop: 達標（下一關前商店）或敗北自動消耗逆時發條（退回 P0 頭、不回溯狀態）
    settle --> [*]: 未達標且無逆時發條（run 結束）
```

- `shop`＋`standby` 合稱 **Phase 0（待機）**：商店整備期與按進關後待發射期。
- `launch` 對應原站的第一關（20 顆鋼珠加大獎洞）。
- `catalyst` 對應原站的紅珠世界（一次丟入賢者原石，看進洞次數）。
- `fever` 對應原站 RUSH 波次；`fever_ruleset` 是可替換介面：`nextWaveBalls(state)`、`onSlot(state, slot)`、`isOver(state)`。

---

## 5. 盤面設定格式

```js
export default {
  id: 'classic',
  size: { w: 400, h: 560 },
  ballRadius: 5.7,
  rails: [ /* 同 reference 的 rail(...) */ ],
  pins:  [{ id, x, y, r, bounce, element: null, level: 0, gear: null }],
  pads:  [{ id, x, y, r, facing }],
  furnace: { x, y, r, captureR, outlets: [...], releaseY, isOpen: true },   // isOpen 由階段與機台規則切換
  valves:  [{ side: 'right', mouth, entryX, innerX, openSeconds: 2.75, shelf: [...], figure: [...] }], // 陣列支援 0 個（白化）、1 個（原質）、2 個（黑化左右獨立）
  slots:   { groups: 5, halfCount: 10, edges: [...], isSplit: [false,false,false,false,false], baseValues: [1,2,5,2,1] },
  feverRuleset: 'standard',
};
```
reference 的 `MarblePhysics.board` 已經長這樣，只是寫死在模組裡。第一步就是把它抽成可傳入的設定。

---

## 6. 里程碑

| 階段 | 目標 | 驗收 |
|---|---|---|
| M0 | 專案骨架、`engine` 跑得起來、`cabinets/classic` 盤面 | 測試頁：發射 100 顆球，同種子結果相同 |
| M1 | 單關 `launch → settle`：投料彈（預設鉛彈）、熔爐吐金彈、化合槽計分、賢者原石產出 | 能玩完一關，HUD 顯示目標分數 |
| M2 | `catalyst + fever(standard)`：賢者原石、爐心彈、爆爐口、高級狂熱機率 | 能打一場狂熱，結果與規格公式一致 |
| M3 | 卡牌系統：鉤子、計分管線、底部 5 個卡槽、前 5 張卡 | 卡牌效果會在卡槽跳字 |
| M4 | 元素釘與共鳴、商店零件 | 四元素全亮時熔爐半徑變大 |
| M5 | run 結構：15 關、中關限制、Boss 干擾、商店刷新花費 | 能從 Ante 1 打到 Ante 5 |
| M6 | 壓力等級、`furnace_pool` 機台、手機直式 UI、音效 | 手機上能完整玩一輪 |

---

## 7. 風險與待決定

1. **原站的程式碼和美術不能直接用在新遊戲上。** 如果新遊戲要公開或販售，建議只參考架構和機制，物理引擎自己重寫（約 600 行）。美術與音效另做，主題本來就是蒸氣龐克，風格也不同。
2. **沒有 Node，測試只能在瀏覽器跑**，所以放 `tests/sim.test.html`。
3. **手機效能**：原站每幀重繪整個 canvas，並預先把靜態層畫到離屏 canvas。新專案同樣要做，盤面靜態層快取，只畫球和特效。
4. **平衡數值**全部放在 `src/rules/tuning.js` 一個檔案，方便調整。
5. **決定性缺口防範**：凡影響亂數步數、碰撞順序或狀態序列化的新功能，須同步檢核是否會在中離回歸或無頭 Skip 時產生偏差。
