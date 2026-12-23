# Pachinchemy 架構設計（草案 v0.1）

依據：[core_rules.md](../core_rules.md)（規格 v13）、[ui_layout.md](ui_layout.md)（介面佈局 v1.0）加上 [reference/](../reference/README.md)（原站「黑洞沼澤 RUSH」的完整原始碼）。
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
- **事件輸出而非回呼**：`world.update(dt)` 回傳 `events[]`（`launch / hit / hole / score / sumoOpen…`）。規則層、動畫層、音效層都只讀事件。這就是 core_rules §7 的事件鉤子。
- **資料驅動的盤面**：`board = {pins, bumpers, pads, rails, reservoir, portal, pockets, sumo}` 是純資料。
- **固定步長 1/240 秒** 加 accumulator，換裝置也一致。
- **相撲小門機制**：撞開 2.75 秒、第二顆從暗道進洞才算。這就是新版的**蒸氣閥門**。
- **貯珠槽三出口**：進洞一顆吐 3 顆，這就是新版的**轉化熔爐**。
- 上位 RUSH 的 10 格盤面（`upper` 模式）：新版「高壓分流」卡牌可直接用。

必須改的地方（reference 的限制）：

| reference 的做法 | 對新設計的問題 | 新做法 |
|---|---|---|
| 網格索引在模組載入時一次建好（`cells`） | 釘子可於商店轉化為元素釘並升級（維持固定半徑與反彈係數，但不同機台佈局或卡牌仍可能動態增減盤面物件） | 盤面變動後呼叫 `board.rebuildIndex()`，或只重建受影響的格子 |
| 全域單例 `const board`、`rails` | 每個機台塗裝（`cabinet_type`）要不同佈局 | `createBoard(config)` 回傳實例，`World` 持有 |
| 球只分普通、金（`isBonus`）、紅（`isFinal`） | 要有鉛彈、金彈、賢者之石、爐心彈四種 | `ball.kind` 欄位，各自的行為寫在 `ballKinds` 表 |
| 捕捉半徑用 `portalScale` 的固定幾個值；進洞永遠有效 | 元素共鳴要連續縮放；熔爐要能關閉（標準機台 Phase 3） | `world.furnace.scale` 與 `world.furnace.isOpen` 隨時可改；`isOpen=false` 時 `portalEntry` 直接回傳 null，球當一般物體處理 |
| 規則和演出混在 `arcade.js` 一個 600KB 檔案 | 難以維護 | 分成 ES module，見下 |
| 結果由伺服器種子決定 | 新遊戲是離線肉鴿 | 保留種子，但用途改成「可重現的一次 run」和每日挑戰 |

---

## 2. 資料夾結構

```
Pachinchemy/
  core_rules.md           規格（你維護）
  docs/                   設計文件
  reference/              原站，唯讀
  src/
    engine/               純模擬，不碰 DOM
      world.js              World：球、碰撞、事件輸出
      board.js              createBoard(config)、rebuildIndex()
      collide.js            球對線段、圓、球
      rng.js                種子亂數
      events.js             事件型別常數
    cabinets/             機台塗裝（資料）
      classic.js            預設盤面：釘子、pads、閥門、槽位座標
    rules/                遊戲規則，不碰 DOM
      stage.js              單關狀態機：launch → catalyst → fever → settle
      fever.js              fever_ruleset：standard、furnace_pool
      economy.js            金彈、機台內外賢者之石（stage_red_stone / red_stone_currency）、刷新花費 cost(n)
      scoring.js            scoreBall() 逐顆即時計分（§8）
      combo.js              各槽 combo 與 timer（§8.4）
      elements.js           四元素激活計時（隨等級延長，模擬時間倒數、跨階段保留；指示燈分段亮度）、共鳴；熔爐關閉時觸發 onResonanceTrigger 後立即重置
      element_interactions.js  元素與球種狀態微互動查表預留介面（目前僅空接口，實作前須人工確認）
    run/                  一次 run 的狀態
      run.js                Ante 1–5（小小中×4 + 小小尾，共 15 關）、中關干擾、Boss 干擾
      shop.js               每關開始前商店：單卡、卡包、盤面改造零件、無上限背包（backpack）、抽卡權重公式
      alchemy.js            卡牌鍊成（指定配方、同卡精煉、非配方關聯抽取）
      pressure.js           壓力等級 1–6 的詞綴
      meta.js               局外永久進度：圖鑑與配方書、機台解鎖、壓力深度解鎖
    cards/                煉金卡（卡槽煉金卡、煉金零件、煉金藥水）
      registry.js           卡牌定義與鉤子註冊
      defs/*.js             每張卡一個檔案
    ui/                   DOM
      hud.js  gauge.js  card-slots.js  shop-view.js  launch-control.js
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
        │  rules/stage   │◀──────▶│ cards (hooks)│  onLaunch, onPinHit, onSlotScore…
        │  phase machine │        └──────────────┘
        └───────┬────────┘
                │ state + scoring queue
      ┌─────────┼──────────┐
      ▼         ▼          ▼
    ui/hud   render/     audio/
```

規則：
1. `engine` 不 import `rules`。
2. `rules` 可讀 `engine` 的事件，不能直接改球的位置，只能呼叫 `world.addBall()`、`world.setFurnaceScale()` 這類公開方法。
3. `render`、`ui`、`audio` 只讀，不改狀態。
4. 卡牌效果只能透過鉤子拿到 `ctx`（唯讀快照加受限的動作 API），不能直接碰 `world`。

### 事件鉤子（對應 core_rules §7）

| 鉤子 | 由哪個事件產生 |
|---|---|
| `onLaunch` | `launch` |
| `onPinHit` / `onPadHit` | `hit`（`kind = pin / pad`，含 `impact`、`impulse`，釘子另帶 `isElementActive`） |
| `onElementActivate` / `onElementExpire` / `onResonanceTrigger` | `rules/elements` 偵測到元素釘擊中點亮／刷新、計時歸零、四元素同時點亮 |
| `onFurnaceEnter` | `hole` |
| `onValveOpen` / `onValvePass` | `sumoOpen`（含 `impact`、`impulse`） / `hole` 且 `sumo = true` |
| `onBallSplit` | `split`（母球分裂為兩子球，`ball_base/2`、`mass/2`，附極短互碰免疫） |
| `onSlotScore` | `score`（對應 10 半槽索引 `0..9` 與所屬大槽） |
| `onBurstHit` | `score` 落入 `burst_slot`（即時觸發保險絲損耗） |
| `onWaveStart` / `onWaveEnd` | `rules/fever` 發出，含 10 半槽落珠數 `counts[10]` |
| `onCatalystEnd` | `rules/stage` 發出 |

### 計分管線（對應 core_rules §8，逐顆即時結算）

沒有「整關結束才算 Base × Mult」這一步。每顆球落袋（`score` 事件）當下就算一次：

```js
// rules/scoring.js — 純函式
function scoreBall(ball, slot, ctx) {
  const p = ctx.params;                       // 卡牌可改寫的參數表
  const combo = Math.pow(p.comboBase, ctx.slotCombo[slot.comboKey] - 1);
  const slotPotion = ctx.slotPotionBonus[slot.group] || 0;
  const effSlot = (slot.value + slotPotion) * (ctx.phase === 'fever' ? ctx.highFeverSlotMult : 1);
  let s = (ball.kind === 'core' ? p.base.core : ball.base)
        * effSlot * combo * p.machineMult * ball.tempMult;
  if (ctx.phase === 'fever')  // Phase 3 場上只有爐心彈
    s *= Math.pow(p.waveBase, ctx.wave - 1);
  return Math.max(1, Math.round(s));          // 最低 1 分（歸零槽與禁忌賢者石例外）
}
```

資料位置：
- `ball.base`：**發射時**從 `params.base[kind]` 複製，飛行中可被碰撞或卡牌改寫（`onPinHit` 等鉤子可 `ball.base += …`）。
- `params.base.gold` 不單獨存，讀取時算 `params.base.lead * 2`（「動態鎖定」）。
- `params.machineMult`：落袋當下才讀，所以卡牌中途加減立刻生效。
- `ball.tempMult`：只掛在該顆球上，球消失即丟棄。
- `slotCombo[i] = { combo, timer }`：放在 `rules/combo.js`，每槽一份。
  - Phase 1：用**模擬時間**（`world.time`）判斷逾時 `combo_timeout = 1.0`，不用 `setTimeout`，這樣暫停、快轉、重播都一致。
  - 進入 Phase 2 時所有槽歸零。
  - Phase 2：不倒數，允許整個階段累加（賢者之石有數量上限，天然限制長度）。
  - Phase 3：不倒數；`reset_combo_each_wave` 為 `true` 時在 `onWaveStart` 清零。

`onSlotScore` 事件的 payload 帶完整拆解 `{ ball, slot, combo, comboMult, waveMult, machineMult, tempMult, highFever, score }`，浮字與卡牌都只讀它。

UI（詳細佈局、比例、轉場與防呆規範見 [ui_layout.md](ui_layout.md)）：
- `ui/gauge.js`、`ui/card-slots.js`、`ui/hud.js`、`ui/launch-control.js`、`ui/shop-view.js`：依 [ui_layout.md](ui_layout.md) 實作頂欄雙態（戰況 ↔ 圓弧地圖）、機台狀態／極細條、統一懸浮拉桿鈕、底部四排整合區（雙貨幣購買固定／遊戲跟隨）與垂直一體抽屜。只讀 `params` 與狀態快照，不直接改寫規則。
- `render/effects.js`：負責落槽跳分浮字、Boss 向上飛射傷害動畫與盤面特效。
---

## 4. 單關狀態機（對應 core_rules §4）

```mermaid
stateDiagram-v2
    [*] --> shop: 新局開局（開局金彈 + 1 機台外賢者石）
    shop --> launch: 進關（機台內裝填保底 1 賢者石）
    launch --> catalyst: 鉛彈全部落定
    catalyst --> settle: catalyst_furnace_hits == 0
    catalyst --> fever: catalyst_furnace_hits >= 1
    fever --> fever: 下一波（依 fever_ruleset）
    fever --> settle: 爆爐口且無復活（達標／擊破後可點 Skip 高速模擬跑完剩餘波次）
    settle --> shop: 達標（下一關前商店）
    settle --> [*]: 未達標（run 結束）
```

- `launch` 對應原站的第一關（20 顆鋼珠加大獎洞）。
- `catalyst` 對應原站的紅珠世界（一次丟入賢者之石，看進洞次數）。
- `fever` 對應原站 RUSH 波次；`fever_ruleset` 是可替換介面：`nextWaveBalls(state)`、`onSlot(state, slot)`、`isOver(state)`。

---

## 5. 盤面設定格式

```js
export default {
  id: 'classic',
  size: { w: 400, h: 560 },
  ballRadius: 5.7,
  rails: [ /* 同 reference 的 rail(...) */ ],
  pins:  [{ id, x, y, r, bounce, element: null, level: 0 }],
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
| M1 | 單關 `launch → settle`：鉛彈、熔爐吐金彈、化合槽計分、賢者之石產出 | 能玩完一關，HUD 顯示目標分數 |
| M2 | `catalyst + fever(standard)`：賢者之石、爐心彈、爆爐口、高級狂熱機率 | 能打一場狂熱，結果與規格公式一致 |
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
