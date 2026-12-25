# Pachinchemy — 待修改回饋與排程追蹤

本文件與 [CHANGELOG.md](../CHANGELOG.md) 一對一版本對應，用於記錄每一波實機試玩回饋、擬定**預計修改方向**，經人工確認後才一併實作並發佈新版本。

## 狀態定義
- **`[待確認]`**：已收錄回饋與預計修改方向，待使用者確認或調整。
- **`[已排定]`**：修改方向已定案並排入本波次實作清單。
- **`[已實裝 vX.Y.Z]`**：已完成修改、通過測試並同步記錄於 `CHANGELOG.md`。
- **`[暫緩]`** / **`[不調整]`**：暫不納入本版或維持現狀。

---

## 待處理波次（目標版本：`v0.1.5`｜待確認／排定清單）

| 編號 | 類別 | 回饋現象／需求 | 預計修改方向 | 預計影響檔案 | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **FB-006** | 物理 / 干擾 | 中關干擾「閥門鏽死 (`rusty_valve`)」生效時，閥門口可能卡球／異常連彈。 | 待確認採用方向：<br>1. 移除碰撞判定但保留視覺（較不符合「阻擋」的直覺）。<br>2. 額外產生阻擋反彈力量／封口斜板滑出保護（待確定）。<br>定案後補上鏽死閥門百球無卡死回歸測試。 | `src/engine/world.js`<br>`src/cabinets/classic.js`<br>`tests/sim.test.html` | `[待確認]` |
| **FB-008** | 除錯 / 測試 | 新增投料彈／起始球種測試功能。 | 於 `☰` 除錯選單加入投料彈與測試球種切換（如鉛彈／金彈／賢者原石／爐心彈與未來投料彈替換卡），方便測試各類球體物理、質量與計分管線。 | `src/ui/overlays.js`<br>`src/rules/stage.js`<br>`src/main.js` | `[待確認]` |
| **FB-009** | UI / 檯面美術 | 頂部投放槽視覺修改（目前實際產生金彈位置與上方三孔槽造型不貼合）。 | 重新調整頂部儲槽外觀、位置與實際吐球座標 `reservoir.outlets`，使其與檯面頂拱及出球動畫完全吻合。 | `src/render/board-painter.js`<br>`src/cabinets/classic.js` | `[待確認]` |
| **FB-012** | 規則 / 物理 / 平衡 | 元素共鳴的熔爐範圍加成（現行 `RESONANCE_FURNACE_SCALE = 1.45`）太大；須防止熔爐放大時穿過周圍既有實牆。 | 待討論調降共鳴放大倍率，並設定熔爐放大總倍率上限（clamp），避免多重放大疊加後穿透弧形導引／承托隔板。 | `src/rules/tuning.js`<br>`src/rules/stage.js`<br>`src/engine/world.js`<br>`core_rules.md` | `[待確認]` |
| **FB-018** | UI / 手感 / 震動 | **搖台回饋對齊（觸覺／視覺／物理強度）**（由原 `FB-013` 拆出）。 | 待 **`FB-037`** 力度測試定案並實機試玩後，細調對齊手機震動（觸覺）、鏡頭／機台位移幅度（視覺）與剛體傳遞速度（物理強度）三者之回饋曲線與手感一致性。 | `src/render/effects.js`<br>`src/ui/haptics.js`<br>`src/engine/world.js` | `[待確認]` |
| **FB-035** | UI / 圖示 | 底部五行化合槽全面改為 Inline SVG 並微調 `逆時發條` 齒輪 Icon（SVG 造型細節待動工前確認）。 | 1. **底部五行化合槽全面改為 Inline SVG**：取代現行系統 Emoji（`⛰ 🔩 💧 🍃 🔥`），於 `src/ui/icons.js` 補齊 `土 / 金 / 水 / 木 / 火` 專屬向量圖示（剪影須與盤面四元素三角形燈、圓形金幣、齒輪逆時發條明確區隔），並同步補入 `docs/ui_layout.md` §2.2。<br>2. **微調 `逆時發條` (`rewind_spring`) Icon**：於現有銀色 8 齒小齒輪中央，**增加長短針鏤空造型**以強化時間回溯識別，同步更新 `src/ui/icons.js` 與 `docs/ui_layout.md` §2.2。 | `src/ui/icons.js`<br>`src/rules/tuning.js`<br>`src/ui/dock.js`<br>`src/ui/overlays.js`<br>`tools/layout-sandbox.html`<br>`docs/ui_layout.md` | `[待確認]` |
| **FB-050** | 工具 / 卡牌共編 | 卡片共編器定案狀態新增唯讀 `[已實裝]` 與自動標記 `[已實裝 (經修改)]`；卡片 ID 統一由 Agent 設計管理（`tbd`／重複 ID 自動補齊修正）。 | 1. `tools/card-editor.html` 定案狀態（`status`）擴充 `implemented`（**已實裝**，編輯器不可由使用者手動設定，僅由 Agent 實裝完成後標註）與 `implemented_modified`（**已實裝 (經修改)**）：當使用者在共編器修改原屬「已實裝」的卡牌欄位並儲存時，自動將狀態標記為「已實裝 (經修改)」，供後續 Agent 檢查是否須同步更新實裝程式。<br>2. 卡片 ID 改由 Agent 統一命名與防重複管理；使用者於共編器暫填 `tbd` 時由 Agent 補上正式英文 ID（如首張《金彈》補為 `gold_bullet`）。 | `tools/card-editor.html`<br>`data/cards.json`<br>`README.md` | `[已排定]` |

---

## 已歸檔波次（對應 CHANGELOG.md）

### 波次 4：實裝於 [`v0.1.4`](../CHANGELOG.md#v014--2026-12-25)（2026-12-25｜動態回饋強化、底條發亮、進階段等待、長按修復與大動態時序對齊）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-036** | UI / 狀態提示 | 速度指示（`3x`）位置下修；`3x` 與 `⏭`（Skip）同時出現時交替顯示不額外佔位。 | 整體下修 `#stageIconStrip` 至 `top: 78px` 並改採單一重疊槽位；`3x` 與 `⏭` 同顯時以 `3x` 脈衝節奏（`0.65s`、總週期 `1.3s`）交錯顯示，常駐保留 `#btnSkip` 點擊熱區。 | `[已實裝 v0.1.4]` |
| **FB-037** | 物理 / 除錯 | 原型測試新增拍打力度調整（以現行 `2` 倍為新 `1x` 基準，提供 `1x～5x`）。 | `world.triggerNudge()` 雙層基礎推力加倍作為新 `1x` 基準（視覺晃動維持固定）；`☰` 除錯選單新增 `1x～5x` 力度倍率切換鈕。更新 Test 9。 | `[已實裝 v0.1.4]` |
| **FB-038** | UI / 演出 | 落槽跳分之 Combo 括號 `(N)` 僅於 Wave 1 顯示。 | `effects.js` `formatScoreText()` 改為僅在 `step.wave === 1` 且 `combo >= 2` 時附加 `(N)`，進入 Wave 2／3 後隱藏括號。 | `[已實裝 v0.1.4]` |
| **FB-039** | UI / 動態回饋 | 五行化合槽移除外框縮放改底條發亮；第 2 排三種投料彈依階段加上同規格底條與參與發亮。 | 移除五行槽 `.dock-pop` 外框縮放改採 `.bar-flash` 底條發亮（內文如常）；第 2 排左三格新增 `2px` 階段底條（`P0`/商店全隱藏、`P1/P2/P3` 各自顯示，對應球有效落槽即亮、金彈瞬閃金光 `.bar-flash-gold`，機台倍率格維持原樣）。 | `[已實裝 v0.1.4]` |
| **FB-040** | 演出 / 音效 | 落槽三波跳乘動畫拉長並補上跳乘音效。 | 拉長跳乘單跳至 `P1: 0.26s`、`P2/P3: 0.36s`（Wave 3 `0.40s`，吃 `3×` 加速）；`synth.js` 新增節流升階輕脆跳乘音 `cascadeHop()` 並於 Wave 2／3 跳變疊加播放。 | `[已實裝 v0.1.4]` |
| **FB-041** | 流程 / 演出 | 進入下一階段演出、波次或結算前，等待落槽跳乘演出跳完。 | `effects.js` 新增 `hasPendingScoreSettlement()` 搭配 `stage.js` `canAdvancePhase` 閘門：在不破純模擬決定性下，等待最後一跳定格與 Boss 光束命中後才推進（不等淡出尾段與白條收縮；Skip 仍直接略過）。 | `[已實裝 v0.1.4]` |
| **FB-042** | UI / 演出 | 第三層級演出文字（`.toast`）下移至略高於化合槽隔板處。 | `.toast` 由 `top: 84px` 統一移至依 `BOARD_VIEW` 對齊邏輯 `y = 434` 上方之單一位置；`#bsbExtraFlash` 維持原位。 | `[已實裝 v0.1.4]` |
| **FB-043** | UI / 動態回饋 | 左上階段徽章（`#bsbPhase`）轉換時加入翻牌換字＋框體閃光（回 `P0` 與波次遞增除外；吃 `3×` 加速）。 | `status-bar.js` 與 `styles.css` 於 `P0→P1`、`P1→P2`、`P2→P3`、`P3→高級狂熱`、`→結算` 觸發 3D 翻牌＋色框閃光動畫，並透過 WAAPI `playbackRate` 同步 `3×` 加速。 | `[已實裝 v0.1.4]` |
| **FB-044** | UI / 手勢修復 | 修復 `P1` 發射後狀態條與底部整合區長按說明卡被抽屜拖曳 capture 取消的 Bug。 | 移除 `icons.js` `bindLongPress()` 誤觸之 `pointerleave` 監聽並鎖定 `activePointerId`；`dock.js` `cancelActiveDrag()` 補 `releasePointerCapture()`；可拖曳區長按門檻統一調整為 `500ms`。 | `[已實裝 v0.1.4]` |
| **FB-045** | 演出 / 時序修復 | 徹底消除大動態演出消失後之殘留暫停頓點。 | 將 `--banner-ms` 同步掛載至外層 `.stage-banner-wrap` 讓背板與橫幅 100% 同頻；改為 `linear`＋逐段關鍵影格曲線對齊 `84%` 解暫停；將 `P2`/`P3` 首球冷卻壓縮至 `0.08s`。補 Test 17。 | `[已實裝 v0.1.4]` |
| **FB-046** | UI / 動畫修復 | 進關時底部貨幣符號誤重播跳動。 | `dock.js` 為 `.wallet-item`、`.el-inner`、`.gauge-inner`、`.bar-flash` 補上 `animationend` 清理並於階段切換時清除 `.wallet-pop`；`main.js` 改以 `cabinetSlider` `transitionend` 交棒並重算 `--toast-bottom`；`styles.css` 補齊 `.fixed-buy-wallet` `1px` 高度對齊。 | `[已實裝 v0.1.4]` |
| **FB-047** | 經濟 / 演出 | 結算過關金幣獎勵延至點擊「前往下一關商店」時才入帳並跳動。 | 自 `stage.js` `enterSettle()` 移出 `run.gold += clearGold`（亦避免敗北消耗逆時發條時誤發），改於 `main.js` `onProceedNextShop` 切入商店後再入帳並觸發底部 `#fixedWalletGoldItem` 跳動與 `+N` 氣泡。 | `[已實裝 v0.1.4]` |
| **FB-048** | UI / HUD 修復 | 分數／Boss 血量正向增加時不要露出白血尾影。 | `hud.js`／`styles.css` 僅於實際扣減期間顯示 `#hpDrainTrail`，正向增加或收斂完成時即時隱藏（`opacity: 0; width: 0%`），杜絕白條搶先露於 `#hpFill` 前端。 | `[已實裝 v0.1.4]` |
| **FB-049** | 演出 / 音效 / 震動 | `P2`/`P3` 大獎槽落珠加入額外震動與音效回饋。 | `stage.js` 補傳 `isJackpot` 與 `baseSlotValue`；`P2`/`P3` 非歸零大獎槽落珠觸發 `effects.addJackpotEffect()` 畫面震動與金光波紋、`synth.jackpotHit()` 慶祝音效與 `haptics` 觸覺震動（高額獎 `50/100` 強度再升一階）。補 Test 18。 | `[已實裝 v0.1.4]` |

### 波次 3：實裝於 [`v0.1.3`](../CHANGELOG.md#v013--2026-12-24)（2026-12-24｜跨平台 SVG 圖示與爆爐口重構、全介面長按大卡、發射條避讓與熔爐／元素釘特效）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-022** | UI / 圖示 | 統一跨平台 Icon（三貨幣方案 A SVG、HUD 目標／結算 SVG、爆爐口向量重構、五行圖示調整）。 | 新增 `src/ui/icons.js`（金幣煉金印記圓幣、賢者之石精切六角菱晶、逆時發條小齒輪、準星標靶、血滴、回中／返回、結算狀態 SVG）；五行槽更新為 `⛰ 🔩 💧 🍃 🔥`（含 `tuning.js`、`overlays.js`、`layout-sandbox.html`）；`board-painter.js` 爆爐口改為槽口照常顯分＋紅底延伸至分隔等高＋正中向量三角形挖空 `!` 警告符號。 | `[已實裝 v0.1.3]` |
| **FB-023** | UI / 互動 | 底部整合區與機台狀態條各元素長按大說明卡（嚴格 `[投料彈]`／`[貨幣]` 標籤）。 | `icons.js` 實作防拖曳 `bindLongPress()`，`overlays.js` 新增 `openInfoInspect()`；完整綁定五行槽、基礎投料彈（共用＋本關投料彈總數）、右側射完切換 `金彈 [投料彈]`（動態 `基礎×2`）、賢者原石（含金彈需求／容量）、爐心彈、機台倍率、三貨幣列（固定／跟隨共用）、階段徽章與非發射態拉桿（`680ms` 長按顯示疊加壓力等級效果）。 | `[已實裝 v0.1.3]` |
| **FB-024** | UI / 檯面互動 | 檯面熔爐口與元素釘長按／點擊查看說明。 | `main.js` 以 `BOARD_VIEW` 反算座標：熔爐口全階段開放固定半徑（`32`）長按檢視即時開關與捕獲倍率（優先於 `3×` 加速）；改造過的元素釘（未來含齒輪）於預覽檯面／`P0` 待機開放檢視。 | `[已實裝 v0.1.3]` |
| **FB-025** | UI / 檯面互動 | 發射能量條起／終點調整（避開右上 `☰` 選單）。 | `board-painter.js` 將能量條起點改為動態對齊撞針／待發射投料彈位置（`503 + svgDrop`），並將 `100%` 上限下修至 `y = 128` 徹底避開 `☰` 選單熱區。 | `[已實裝 v0.1.3]` |
| **FB-026** | UI / 視覺 / 音效 | 進熔爐回饋強化（外→內吸收動態＋音效）。 | `effects.js` 將 `addFurnaceRipple()` 升級為雙層向心收縮吸環＋8 條向心光絲＋核心閃光；`synth.js` 增強 `furnaceEnter` 帶通吸入掃頻與鐘鳴存在感。 | `[已實裝 v0.1.3]` |
| **FB-027** | UI / 檯面演出 | 元素釘受擊放射型視覺回饋。 | `stage.js` 轉發釘心座標，`effects.js` 新增 `addElementPinBurst()` 於撞擊時播放對應元素色短促放射光束與核心瞬閃（無常駐外環）。 | `[已實裝 v0.1.3]` |
| **FB-028（追加修復與優化）** | UI / 視覺 / 音效 / 互動 | 狀態條賢者原石袋／金彈條長按失效；`FB-026`/`FB-027` 視覺與 5 種音效未觸發；說明卡分組滑動、機台＋壓力整合卡、元素燈條對稱美化與地圖尾關底圖過渡。 | 1. 修復 `stage.js` `emitVisual()` 展開順序（改 `{ ...payload, type }`），徹底解決 `furnaceEnter`/`pinHit`/`padHit`/`ballHit`/`ballSpawn` 被引擎 `payload.type` 覆蓋的靜默 Bug。<br>2. 修復 `.bsb-center` 子元素 `pointer-events: auto` 並改於 `window` 監聽 `bindLongPress()`；`賢者原石` 副標補動態 `需求 ${req} 金彈`。<br>3. 說明卡升級為半透明露邊、首尾不相接的 4 組橫向滑動輪播（元素釘與熔爐維持單張）。<br>4. 拉桿整合卡省略大圓圈，上半僅寫機台名稱「原質」＋規則、下半疊加壓力等級效果。<br>5. 四元素燈條改為等長 `64px` 暗金凹槽框、依各側彈簧墊上下對稱排列並對調火／土（左上土、左下水、右上風、右下火）。<br>6. 圓弧地圖聚焦尾關 `5-3` 時平滑浮現半透明 Boss 橫幅（`0.45`）與暗紅邊框。補 Test 14。 | `[已實裝 v0.1.3]` |
| **FB-029（追加打磨）** | 視覺 / 音效 / 卡片 | 發射 `100%` 頂部再上移；進熔爐改漩渦光束無同心圓；元素釘受擊半徑縮 1/3；補齊 7 項操作／回饋音效；全版卡統一長寬；一般小關取消全版說明卡。 | 1. `board-painter.js` 拉桿 `100%` 頂部由 `minTopY: 128` 上移至 `98`。<br>2. `effects.js` 移除同心收縮環，改繪 7 條向內螺旋漩渦光束＋核心細白光絲；`addElementPinBurst()` 半徑縮小 1/3（`outerR: 16..20`、`core: 4.4`）。<br>3. `synth.js` 重塑低頻吸入 `furnaceEnter`，並新增 `goldScore(combo)`（金彈入袋兩段升階音取代入袋音）、`mapTick()`、`cardSwipe()`、`cardOpen()`、`cardClose()`、`drawerCreak()`、`plungerOverdriveTick()`。<br>4. `styles.css`／`overlays.js` 統一所有全版說明卡長寬為 `width: 92%; max-width: 354px; height: min(68vh, 520px); max-height: 84%`（輪播 `flex: 0 0 90%` 微露邊）。<br>5. `hud.js`／`overlays.js` 對 `type === 'small'` 一般小關停用全版說明卡。補 Test 15。 | `[已實裝 v0.1.3]` |
| **FB-030（追加細調）** | 演出 / 卡片 / 音效 | 大動態／小橫幅需吃按住 `3×` 加速並加長大動態時長為 `2×`；橫列大卡左右露邊被推遠；`賢者原石` 副標分隔留空過寬；金幣音頻調高；重做黃銅滑軌＋微細棘輪 `drawerCreak`；確認所有全版卡片尺寸與位置完全一致。 | 1. `overlays.js`／`main.js`／`styles.css`：過場改為幀驅動 `updateBanners(dt, mult)`＋Web Animations `playbackRate` 同步，大動態預設加長至 `2100ms`（高級狂熱 `2400ms`），兩層級皆隨按住檯面 `3×` 加速。<br>2. `styles.css`／`overlays.js`：移除 `.inspect-backdrop` 內距並以 `container-type: size` 統一單卡與輪播卡共用同一尺寸位置（`width: min(84.5cqw, 340px); height: min(68cqh, 540px)`，輪播 `flex: 0 0 85.5cqw` 穩定露出兩側邊緣）；`.inspect-sub` 改緊湊 `|`（`.sub-sep` 左右 `5px`）。<br>3. `synth.js`／`dock.js`：`goldScore` 基頻上調至 `987.77Hz`（B5→E6）；`drawerCreak` 移除低沉鋸齒波，改採黃銅滑軌高 Q 摩擦雜訊＋清脆微細棘輪齒聲（節流 `52ms`、拖曳門檻 `0.045`）。 | `[已實裝 v0.1.3]` |
| **FB-031** | UI / 演出 / 計分 | 嚴格先加後乘公式重構、落槽三波乘區跳動演出（對數字級曲線＋`<1` 收縮、`0` 不跳乘、`×1` 無變化不閃、去 `+` 號）與底部儀表統一彈跳（金彈亮第 1 格金光；第 2 排對齊貨幣內文發亮放大＋加值上浮 `+N`）。 | `scoring.js`／`stage.js`／`board-painter.js` 實作嚴格先加後乘（`slot_add`/`slot_mult`/`ball_add`/`ball_mult`/`final_card_mult` 與金彈連鎖倍率）；`effects.js` 實作 `computeScoreFontPx()` 與 `addSlotScoreCascade()` 三波跳乘（`P1` 與 `<1.5` 合併）；`dock.js` 保留第 1 排五行槽 `.dock-pop`，第 2 排改採 `.gauge-inner` 比照貨幣 `.wallet-pop`／`.gauge-pop-gold` 僅發亮放大圖示＋文字，有加值時同步浮出合併式 `+N`／`+0.1` 氣泡。補 Test 16。 | `[已實裝 v0.1.3]` |
| **FB-032** | UI / 動畫 / 效能 | 低耗通用數值滾動核心（非 Boss 關頂部計分、地圖滑動目標分、Boss 關切圖剩餘血量由 `~35%` 往上跳滾、落槽跳乘）。 | 新增 `src/ui/number-roller.js`（集中主 `rAF`、零額外計時器、相同字串跳過 DOM 寫入、吃 `3×` 加速），全面接入 `hud.js`（`#scoreNow`、`#scoreTarget`、`#bossHpRem`）與 `effects.js`。 | `[已實裝 v0.1.3]` |
| **FB-033** | UI / HUD / 演出 | 扣血／扣分延遲白條動態＋Boss 精準打擊時序（光束瞄準預計切出白條區間中點→命中套用裝甲減傷打出白條→合併延遲縮短）。 | `index.html`／`styles.css` 新增 `#hpDrainTrail` 低彩度暖白尾影層；`hud.js` 實作 `reserveBossBeamTarget()` 預留扣除段中點、`0.32s` 連擊合併停頓與 `~0.36s` 平滑收縮，並相容普通關禁忌賢者石扣分；正分與回血維持線性增量。 | `[已實裝 v0.1.3]` |
| **FB-034** | 物理 / 手感 | 搖台力度加強、冷卻減半（`0.32s`）並疊加輕量方向性全局慣性脈衝。 | `world.js` `triggerNudge()` 將冷卻由 `0.65s` 減半至 `0.32s`、強化接觸表面速度（`ampX=260`/`ampY=-185`），並對所有 `field` 彈珠施加 `1/sqrt(mass)` 縮放之方向性全局慣性脈衝；更新 Test 9 驗證雙層手感。 | `[已實裝 v0.1.3]` |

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
