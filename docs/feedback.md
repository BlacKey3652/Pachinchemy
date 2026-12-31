# Pachinchemy — 待修改回饋與排程追蹤

本文件與 [CHANGELOG.md](../CHANGELOG.md) 版本對應，用於記錄每一波實機試玩回饋、擬定**預計修改方向**，經人工確認後才一併實作並發佈新版本。

## 版本號規則（四碼 `vX.Y.Z.N`）
- 前三碼 `vX.Y.Z` 對應功能里程碑版本（`CHANGELOG.md` 與 GitHub Tag）。
- 第四碼 `.N` 代表 **GitHub 上傳序號**：該版首次發布為 **`.0`**，後續每次追加修正／微調推送至 GitHub `main` 時依序遞增 **`.1`、`.2`、…**。
- 自 **`v0.1.5`** 起，`☰ 選單 / 原型除錯` 標題後方會直接顯示當前版本號（見 **`FB-051`**）。

## 狀態定義
- **`[待確認]`**：已收錄回饋與預計修改方向，待使用者確認或調整。
- **`[已排定]`**：修改方向已定案並排入本波次實作清單。
- **`[待推送]`**：本機已完成檔案整理或修改，待下一版推送至 GitHub 一併同步。
- **`[已實裝 vX.Y.Z.N]`**：已完成修改、推送至對應 GitHub 版本並同步記錄於 `CHANGELOG.md`。
- **`[暫緩]`** / **`[不調整]`**：暫不納入本版或維持現狀。

---

## 待處理波次（目標版本：`v0.1.6` 續推 `v0.1.6.4`｜待確認／排定清單）

> **目前線上已發布版本**：`v0.1.6.3`（`v0.1.6` 續推，`tests/sim.test.html` `48 / 48 PASS`）。

| 編號 | 類別 | 回饋現象／需求 | 預計修改方向 | 預計影響檔案 | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **FB-008** | 除錯 / 測試 | 新增投料彈／起始球種測試功能。 | 已有 `☰` 除錯選單「指定卡片加入背包」作弊功能（`FB-055`），可直接測試所有投料彈替換卡，取消此項。 | — | `[不調整]` |
| **FB-009** | UI / 檯面美術 | 頂部投放槽視覺修改（目前實際產生金彈位置與上方三孔槽造型不貼合）。 | 重新調整頂部儲槽外觀、位置與實際吐球座標 `reservoir.outlets`，使其與檯面頂拱及出球動畫完全吻合。 | `src/render/board-painter.js`<br>`src/cabinets/classic.js` | `[待確認]` |
| **FB-012** | 規則 / 物理 / 平衡 | 元素共鳴的熔爐範圍加成（現行 `RESONANCE_FURNACE_SCALE = 1.45`）太大；須防止熔爐放大時穿過周圍既有實牆。 | 待討論調降共鳴放大倍率，並設定熔爐放大總倍率上限（clamp），避免多重放大疊加後穿透弧形導引／承托隔板。 | `src/rules/tuning.js`<br>`src/rules/stage.js`<br>`src/engine/world.js`<br>`core_rules.md` | `[待確認]` |
| **FB-018** | UI / 手感 / 震動 | **搖台回饋對齊（觸覺／視覺／物理強度）**（由原 `FB-013` 拆出）。 | 待 **`FB-037`** 力度測試定案並實機試玩後，細調對齊手機震動（觸覺）、鏡頭／機台位移幅度（視覺）與剛體傳遞速度（物理強度）三者之回饋曲線與手感一致性。 | `src/render/effects.js`<br>`src/ui/haptics.js`<br>`src/engine/world.js` | `[待確認]` |

---

## 已歸檔波次（對應 CHANGELOG.md 與 GitHub 上傳序號 `vX.Y.Z.N`）

### 波次 6：實裝於 [`v0.1.6`](../CHANGELOG.md#v016--2026-12-30)（`v0.1.6.0`｜卡牌庫擴充至 40 張、鍊成台三模式、復活表現分級、種子重開修復與資產雙根目錄）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-110** | UI / 背包系統 | 背包依「品類」排序改為 4 大品類（`機台改造 → 鍊成陣 → 煉金零件 → 煉金藥水`）。 | `run.js` `sortBackpackCards()` 改依 `catGroup` 4 分類排序並同步次要排序鍵；更新 Test 27。 | `[已實裝 v0.1.6.0]` |
| **FB-111** | 資產 / 發布 | 美術與演出動畫素材雙根目錄（`assets/` vs `art_source/`）規範與線上瘦身。 | 同步 `docs/assets_spec.md`、`assets/`、`.gitignore`、`docs/architecture.md` 與 `tools/publish-github.ps1`（排除 `art_source/` 並自動移除遠端舊版 24 MB 測試圖檔）。 | `[已實裝 v0.1.6.0]` |
| **FB-112** | 系統 / UI / 卡牌鍊成 | 卡牌鍊成雙素材嚴格同階精煉（`1+1→2`、`2+2→3`；`1+2` 與滿階自由鍊成）與產出格三類預覽。 | `run.js` 新增 `evaluateAlchemyPreview()` 與三模式 `confirmAlchemy()`（精煉／配方／自由鍊成，排除 `tierWeightMult=0`）；產出格加入金／藍／紫三色發光預覽標籤。補 Test 36。 | `[已實裝 v0.1.6.0]` |
| **FB-113** | 系統 / 卡牌 | 紅石口袋拆為三階（`5 / 10 / 無上限`）、多階精煉自動讀取、`tierWeightMult` 出沒倍率與優先顯示 `cardText`。 | `run.js`/`stage.js` 取已裝備紅石口袋最高上限；`catalog.js` 自動建立 `refinementMap` 並優先讀 `cardText`；`shop.js` 套用 `tierWeightMult` 過濾與乘算。補 Tests 35～37。 | `[已實裝 v0.1.6.0]` |
| **FB-114** | 系統 / UI / 演出 | 《死亡鍊成》動態數值＋復活判定順序與表現分級重構（Model A）。 | 中波保險絲／高級保險絲吸收改發 `fuseDamaged` toast 與卡槽更新；波末統一發 1 次 `waveRevived` `major` 大動態；非保險絲波尾由左至右掃描各張《死亡鍊成》獨立 `savedRevives`（過關歸零、`>0` 才顯徽章）；高級保險絲顯示動態損壞率。補 Test 39。 | `[已實裝 v0.1.6.0]` |
| **FB-115** | 系統 / 經濟 / 商店 | 商店改由 `data/cards.json` 單一資料源讀取卡包定價、`Tier 1～5` 權重與單品混抽權重。 | `catalog.js` 匯出 `meta`；`shop.js` 優先讀取 `catalog.meta`（`tuning.js` 保留 fallback）。補 Test 35。 | `[已實裝 v0.1.6.0]` |
| **FB-116** | 除錯 / RNG 修復 | 選單「指定種子重開」無法套用指定數字種子。 | `rng.js` `normalizeSeed()` 直轉純非負整數字串；`overlays.js` 拆分為「套用種子重開」與「隨機新局」兩鈕。補 Test 35。 | `[已實裝 v0.1.6.0]` |
| **FB-117** | UI / 手勢 / 大卡 | 大說明卡全面套用 6 組左右輪播，並統一「摸卡面傾斜、卡外左右滑」，位置微上移。 | `main.js`／`overlays.js` 實作卡槽、商店單品、卡包、背包、鍊成台素材與 5 個關卡限制輪播（跳過空槽／售罄）；所有大卡統一摸卡面 3D 傾斜、卡外左右滑、點暗色背板關閉；`.inspect-slide` 加 `padding-bottom: 44px`。 | `[已實裝 v0.1.6.1]` |
| **FB-118** | UI / 動態回饋 | 《幸運之石》開局發動未跳動。 | `stage.js` 記錄 `luckyStoneSlotIndex`，`main.js` 延至進關抽屜滑開後（`320ms`）播卡槽彈跳、原石袋跳動與提示。補 Test 41。 | `[已實裝 v0.1.6.1]` |
| **FB-119** | 演出 / 流程 / 規則 | 復活演出優先級不足導致下一波偷跑；《死亡鍊成》`+復活` 改大動態。 | `deathAlchemyTrigger` 升 `major`；`overlays.js` `major` 搶佔 `small` 並立即鎖暫停；`stage.js` 新增 `pendingNextWave` 等 `holdFull: true` 大動態播完才換波。補 Test 41。 | `[已實裝 v0.1.6.1]` |
| **FB-120** | UI / 演出 | 大／小動態橫幅移除下方小字。 | `overlays.js`／`main.js`／`.agents/rules/presentation-tiers.md` 統一改為單行大字標題。 | `[已實裝 v0.1.6.1]` |
| **FB-121** | 演出 / 震動 | 命中高額獎格（`50/100`）增加依槽寬往上冒光柱與額外震動。 | `effects.js` 新增 `jackpotPillars[]` 與亮點粒子，`main.js` 傳入實際槽寬與 `baseSlotValue`（`100` 強於 `50` 並播雙段重震）。補 Test 42。 | `[已實裝 v0.1.6.1]` |
| **FB-122** | UI / 特效 / 音效 | 特殊彈視覺尺寸校正、方案 B 統一煙霧系統（含《蒸氣噴射》）與各彈專屬特效／音效。 | `board-painter.js` 內縮描邊對齊鉛彈體感大小並調深打火石；`effects.js` 新增複合雲團煙霧池（黑煙／冰霧／白蒸氣）與打鐵火花；`synth.js` 新增 `iceShatter()`、`steamJetWhoosh()`、`forgedClang()`。補 Test 42。 | `[已實裝 v0.1.6.1]` |
| **FB-123** | 除錯 / 流程 | 除錯選單「跳轉關卡」預設回到購買階段商店。 | `run.js` `jumpToStage()` 設 `macroMode = 'buy'` 並清臨時噴射；`main.js` 改呼叫 `enterBuyPhase()`；更新 `overlays.js` 標籤。 | `[已實裝 v0.1.6.2]` |
| **FB-124** | 演出 / 規則 | 《幸運之石》觸發提示改為小橫幅（`small`）。 | `main.js` 改以 `tier: 'small'` 橫幅演出並同步 `.agents/rules/presentation-tiers.md`。 | `[已實裝 v0.1.6.2]` |
| **FB-125** | 規則 / Bug 修復 | 3 階《紅石口袋》搭《幸運之石》鎖死上限 3。 | `economy.js` 改 `options.stageRedStoneCap === undefined` 判斷，保留 `null` 無上限。補 Test 43。 | `[已實裝 v0.1.6.2]` |
| **FB-126** | 演出 / 動態回饋 | 復活消耗負責卡跳動（含存活保險絲）與多張《死亡鍊成》合併單次大動態。 | `stage.js` 記錄 `waveFuseSlotIndices` 並合併單一 `deathAlchemyTrigger`；`main.js` 先 `syncUI()` 再執行 `dock.pulseCardSlot()`。補 Test 43。 | `[已實裝 v0.1.6.2]` |
| **FB-127** | 演出 / 音效 | 高額獎格（`50/100`）整體光效與音效再加強。 | `effects.js` 增亮白金內柱、槽口爆閃與暖金閃屏；`synth.js` `jackpotHit()` 疊加低頻重擊、銅鐘和弦與高音灑落。補 Test 44。 | `[已實裝 v0.1.6.2]` |
| **FB-128** | UI / 特效 / 物理 | 黑煙對比、打火石火花、蒸氣彈降轉速、《蒸氣噴射》底起算拉高／5 次遞增吹飛／安裝上限 6。 | `effects.js` 提亮煙緣＋火染＋`addFlintIgniteFx`；`synth.js` 新增 `flintSpark()`；`world.js` 噴射期轉速阻尼限幅 `±2.8`、5 次遞增 `[370,460,560,670,780]`；`board-painter.js` 噴柱從機台最底部拉高至 `dividerNormalTop-28`；`catalog.js`/`main.js` 限制本關最多 6 個半槽。補 Test 40/44。 | `[已實裝 v0.1.6.2]` |
| **FB-129** | 規則 / 流程 | 臨時改造類（《蒸氣噴射》）消耗逆時發條重試本關保留。 | 移除 `stage.js` `enterSettle()` 與 `run.js` `consumeRewindSpringForCurrentStage()` 清空邏輯，僅於過關／跳關／新局清除。補 Test 40。 | `[已實裝 v0.1.6.2]` |
| **FB-130** | UI / 演出 | 《大化合槽》額外分數延遲顯示、放大字體與專屬青藍色不被高級狂熱覆蓋。 | `effects.js` `addIndependentBonus()` 新增延遲佇列（`0.34s`）、字級 `21px` 與鎖色 `#5ceeff`（含 `glowColor`），`hasPendingScoreSettlement()` 納入等待。補 Test 44。 | `[已實裝 v0.1.6.2]` |
| **FB-131** | 卡牌 / 數值 / UI | 同步 `cards.json` 文案、《元素鍊成陣》`+0.02`、《大化合槽》底分 `150`、保險絲耐久度顯示，並實裝 3 張新卡（總數 `40 → 43`）＋同槽 5 珠測試鈕。 | 實裝《超導保險絲》（`+0.5`／耐久度 `100→25%`）、《高純度鍊成》（`small` 橫幅／青藍字）、《完美鍊成》（`major` 橫幅／第 5 顆合併兩段跳分），更新 `advanced_fuse` 耐久度顯示、`core_rules.md` 與 `presentation-tiers.md`，新增 `☰` 選單 `🎯 同槽 5 珠測試`。補 Test 45。 | `[已實裝 v0.1.6.2]` |
| **FB-006** | 物理 / 干擾 / UI | 修復 `rusty_valve` 卡球並重構閥門碰撞、常駐軌道、正視紅手輪 SVG 與開閥動畫。 | `classic.js`/`board.js`/`world.js` 改用關閉黃圈 `(260,359), r=12.5`、鏽死藍三角 `(249,347)→(271,368)→(248,367), r=2.5` 與平移水平入口 `mouth`；`board-painter.js` 改常駐暗銅軌道（開閥亮金流光）＋6 瓣紅手輪快轉下擺動畫／鏽死暗鐵交叉；`icons.js` 升級《閥門工匠》1～3 階 SVG。補 Test 46。 | `[已實裝 v0.1.6.3]` |
| **FB-132** | 物理 / Bug 修復 | 修復 3 階《閥門工匠》永久開啟後僅進 1 顆即鎖死。 | `world.js` `permanentOpen` 永不設/不查 `v.claimed`，保留 `!v.occupied` 單球佔用暗道限制。補 Test 46。 | `[已實裝 v0.1.6.3]` |
| **FB-133** | 物理 / 視覺 / 音效 | 強化《重鉛彈》重量感（放大尺寸、降反彈、低沉撞釘）。 | `heavy_lead` 半徑調至 `6.4`（`board.js` 空間網格 `+2px` 緩衝）、`collide.js` 新增單球 `bounceMult: 0.72`、`synth.js`/`main.js` 撞釘音高 `0.78×`、P0 待機球同步放大。補 Test 47。 | `[已實裝 v0.1.6.3]` |
| **FB-134** | 規則 / 平衡 | Combo 方案 A（P1 不限時累加、P3 每波重置 Combo）。 | `tuning.js` `COMBO_TIMEOUT: null`、`RESET_COMBO_EACH_WAVE: true`；`combo.js`/`stage.js` 支援 `null/Infinity`；對齊 `playtest-lab.html` 預設值。更新 Test 7。 | `[已實裝 v0.1.6.3]` |
| **FB-135** | 規則 / 系統 | 統一單球產金彈數與分裂先加再除二向上取整繼承。 | `world.js`/`stage.js` 初始化 `furnaceGoldBase`/`furnaceGoldAdd`（含儲槽吐金），分裂 `childBase = Math.ceil((base+add)/2)`、`childAdd = 0`，`gold_devourer` 外層強制 `0`、其餘保底 `1`；移除《冰彈》硬編 `[3,2,1]`。補 Test 48。 | `[已實裝 v0.1.6.3]` |
| **FB-136** | 規則 / 平衡 | 放寬單關轉化熔爐實體吐出金彈總量上限至 `500`。 | `tuning.js` `MAX_FURNACE_SPAWNS: 120 → 500`（維持 `MAX_ACTIVE_BALLS = 60`），同步 `economy.js` 與 `core_rules.md`。 | `[已實裝 v0.1.6.3]` |

### 波次 5：實裝於 [`v0.1.5`](../CHANGELOG.md#v015--2026-12-26)（`v0.1.5.0`｜第一波 20 張煉金卡、雙頁商店／背包、稀有度分級、禁忌賢者石環境與除錯選單強化）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要（含 Commit） | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-051** | UI / 版本追蹤 | 自 `v0.1.5` 起於 `☰` 選單標題後方加註四碼版本號（`vX.Y.Z.N`）。 | `tuning.js` 新增 `APP_VERSION: 'v0.1.5.0'`，於 `☰ 選單 / 原型除錯` 標題旁同步顯示。（`746629e5`） | `[已實裝 v0.1.5.0]` |
| **FB-052** | 系統 / 商店 / 卡牌 | 第一波 20 張單階煉金卡實裝＋`§3.7` 雙頁商店／背包抽屜架構。 | 新增 `src/cards/catalog.js` 讀取 `data/cards.json` 並標記 20 張 `implemented`（9 卡槽卡、6 永久零件、5 永久藥水）；全面實裝 `§3.7` 雙頁商店／背包、動態 `使用/賣出` 熱區、`1:1` 拖曳幽靈、大卡雙軌按鈕、不可取消選釘與 4 項 `major` 大動態觸發；補 Tests 19/22/23/24。（`746629e5`） | `[已實裝 v0.1.5.0]` |
| **FB-053** | 規則 / UI / 視覺 | 補齊 `禁忌賢者石` 實裝環境與專屬紫紅色系視覺。 | 補齊第 9 項中關干擾 `forbidden_sage`；建立統一層數 `forbiddenStoneCount` 涵蓋 `P1` 禁產石、`P2` 投放禁忌石並落槽重生直到進熔爐、Skip 限 `P3`；隱藏金彈槽、置中紫紅原石袋（移除「禁」字且極細條零空心點）、補紫紅球體繪製、第 2 排顯示 `-5/-6`、一般關保底 `0`＋震動回饋與 Boss 紫紅弧線回血光束；補 Test 21。（`746629e5`） | `[已實裝 v0.1.5.0]` |
| **FB-054** | 規則 / 經濟 / UI | 商店／獎勵稀有度分級、單品混抽與結算免費三選一。 | 新增 `src/run/shop.js` 實作 `Tier 1～5` 兩段式抽取、單品 4 格 `50/30/20` 混抽、卡包 `12/7/6`（`+0` 檔），以及結算窗內嵌免費 3 張卡槽煉金卡三選一（框選後進下一關商店收入背包，未選視同跳過）；補 Test 20。（`746629e5`） | `[已實裝 v0.1.5.0]` |
| **FB-055** | 除錯 / UI / 物理 | 測試選單頂部固定、預設拍打 `3x`、新增作弊加卡進背包。 | `☰` 選單改僅固定 `.modal-hdr`（`.menu-body` 獨立捲動）；`nudgePowerMult` 預設 `3`（保留 `1x～5x` 切換）；新增分組卡牌下拉選單與「`＋ 加入背包`」按鈕。（`746629e5`） | `[已實裝 v0.1.5.0]` |
| **FB-056** | UI / 行動版修正 | 手機版 `檯面 / 進關 / 背包` 按鈕高度矮短扁塌。 | 移除 `.shop-layer` 與 `#buyDrawerRoot` 雙重內距；為 `.buy-bottom-bar`、`grid-template-rows`、`shop-act-btn` 與 `#btnCloseBackpack` 補齊明確 `46px` 高度與 `align-items: stretch`；微調 `.buy-lower` `min-height: 98px`。（`21c65cf9`） | `[已實裝 v0.1.5.1]` |
| **FB-057** | UI / 流程修正 | `P1` 發射後抽屜應僅保留純唯讀背包介面＋底部返回檯面按鈕。 | 修正 `#buyDrawerRoot { display: flex }` ID 選擇器覆蓋 `.shop-layer.show-backpack .shop-view { display: none }` 的特異性 Bug（改 `.shop-view#buyDrawerRoot` 並補明確隱藏規則）；進入遊玩階段與回歸還原時同步呼叫 `shopView.renderGameplayBackpack()`。（`21c65cf9`） | `[已實裝 v0.1.5.1]` |
| **FB-058** | 商店 / 流程修正 | 每關結束進入下一關商店時未自動刷新貨架與重置刷新費用。 | `run.js` 新增 `shopGeneratedKey` 並於 `advanceToNextShop()`、`consumeRewindSpringForCurrentStage()`、`jumpToStage()` 清空舊 `shopOffers`／`shopPacks`／`shopGeneratedKey`；`main.js` 依鍵值自動重新生成貨架，並補齊除錯跳結算時之三選一獎勵生成。補 Test 25。（`21c65cf9`） | `[已實裝 v0.1.5.1]` |
| **FB-059** | UI / 規則修復 | 《元素鍊成陣》觸發元素共鳴時未即時更新底欄倍率與卡面徽章，且倍率大卡精度截斷至 1 位。 | `dock.js` 新增 `syncMachineMult()`／`syncCardDynamicBadge()` 於 `elementArrayBoost` 就地即時更新；`overlays.js` 新增 `refreshLiveInspect()` 即時更新開啟中之大說明卡；`main.js` 倍率大卡與底欄統一改用 `formatMachineMult()` 兩位小數格式。補 Test 26。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-060** | UI / 動態回饋 / 大卡 | 卡片觸發改為往上跳動；數值類大卡分段條置於售價前並即時更新；小卡右上徽章常駐且套用同款跳浮字。 | `styles.css` 改寫 `dockPopAnim` 為純向上彈跳 `translateY(-9px)` 並解除 `.slot-card` `overflow` 裁切；`catalog.js` 建立共用 `getCardDynamicStat()`，全場景常駐顯示右上 `.sc-scale-badge`（含 `+0.00`）並於數值變動時同步跳動浮字；大說明卡 `.inspect-sub` 一律以 `\|` 分段將即時數值置於售價前。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-061** | 除錯 / 測試 | `☰` 除錯選單新增一鍵將目前實裝所有卡片放一組入背包。 | `overlays.js` 與 `main.js` 於作弊加卡區塊新增「`＋ 全實裝卡各 1 張（20 張）`」按鈕，一鍵追加全實裝 20 張卡片實例進背包並即時重繪。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-062** | UI / 背包系統 | 背包 3 模純單鈕循環排序、浮動右下角膠囊與雙階段同步。 | `run.js` 新增 `sortBackpackCards()`、`cycleBackpackSortMode()` 與 `acquiredSeq` 追蹤（移出再移回背包刷新序號，納入快照序列化）；`index.html`／`shop-view.js`／`styles.css` 於購買與遊玩唯讀背包捲動區右下角設置共用浮動半透明單鈕（`⇅ 品類／稀有度／入手`）並留底部留白；同步更新 `docs/ui_layout.md` §3.6／§3.7，補 Test 27。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-063** | UI / 圖示對齊 | 部分卡片 Icon 對齊遊戲現行球體、五行 SVG 與齒輪視覺規格。 | `icons.js` 新增共用 `renderCardArtHtml()`（統一套用於全場景小卡與大說明卡）：`金彈／重鉛彈／禁忌賢者石／四元素石` 改採對應 CSS 球體漸層與光暈、`五張五行藥水` 改採試作藥水瓶輪廓＋內嵌純線條五行 SVG 色光、`強化齒輪` 改採 Inline SVG 8 齒輪。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-064** | UI / 商店佈局 | 移除 6 處冗餘提示文字；商店 2×4 嚴格等尺寸對齊與底部等寬貨幣條；加大 `.buy-lower` 比例。 | 移除空卡槽「空槽」、大卡 `.inspect-hint`、售罄「已售出」、`#packOpenSub`、`.bp-empty-note` 與 `#unequipHint`（改純藍虛線框）；`.pack-card`／`#btnRerollShop` 統一 `var(--card-w) × var(--card-h)`（修正直向 `flex-basis` 為 `--card-h`），全排底部 `.price-pill` 等寬 `22px` 且商店刷新賢者之石條下放水平切齊；`.buy-lower` 加高至 `calc(var(--card-h) + 84px)`（A 頁下一關區塊維持既有內容）。同步 `docs/ui_layout.md` §3.7。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-065** | 系統 / UI / 鍊成 | B 頁下半互動式「卡牌鍊成台」測試骨架（配方書 SVG＋統一尺寸三槽＋確定鍊成鈕，原型固定產出 `強化齒輪`）。 | `run.js` 新增 `alchemyInputs`／`alchemyOutput`、雙向拖拉、消耗 2 張固定產出 `reinforced_gear`、離店／進關自動退回背包並刷新 `acquiredSeq` 及快照持久化；`shop-view.js`／`index.html`／`styles.css`／`main.js` 實裝發亮燒瓶預覽、產出槽「僅取走」、純拖曳（大卡純唯讀無鍊成鈕）與配方書示意大卡。同步 `docs/ui_layout.md` §3.7，補 Test 28。（`a30ed560`） | `[已實裝 v0.1.5.2]` |
| **FB-066** | UI / 卡牌排版 | 小卡狀態下主圖 Icon 於扣除卡名後垂直置中。 | `styles.css` 為 `.shop-ico` 補上 `flex: 1; min-height: 0;` 並統一 `.slot-card` 內距為 `6px 4px 4px`。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-067** | UI / 卡牌極簡化 | 移除全場小卡左上分類點與右上效期標籤（保留數值卡 `+0.00` 徽章）。 | `shop-view.js`、`dock.js`、`overlays.js` 移除 `.sc-cat-dot` 與 `.dur-tag`（效期改僅見於大卡）；保留 `.sc-scale-badge`。補 Test 29。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-068** | 手勢 / 商店操作 | 取消短按開大卡；短按微跳、長按 `~400ms` 開大卡、雙點／點價格條快捷購買與開包三選一雙點。 | `shop-view.js`／`main.js`／`styles.css` 實作 `180ms` 微光蓄力＋`400ms` 長按開大卡、全場可拖曳卡短按 `cardNudge` 微跳動畫、商店單品／卡包雙點或單點 `.price-pill` 直購、開包三選一雙點（煉金包收錄背包／零件藥水包立即使用）。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-069** | UI / 手感 / 音效 | 修復桌面瀏覽器拖動大偏移與複製感；補磁力吸附、微傾斜、彈回與 5 態音震回饋。 | `#dragGhost` 改以實際 `offsetParent`（`#mainStage`）本地座標反算並保留原始抓取點（實測桌面 `dy = +0.011px`）、修正卡包幽靈 `1:1` 高度、原位改虛線空槽、合法槽位外擴 `10px` 磁吸回正 `0°`＋互換目標微縮變暗、自由拖動 `±5.5°` 微傾斜、無效區 `0.16s` 飛回；`synth.js`／`haptics.js` 補齊 8 種卡片／卡包音效與 `denied()` 雙震。補 Test 29。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-070** | UI / 背包排版 | 背包 4 欄靠左對齊，右側留出專屬拇指滑動捲動帶。 | `styles.css` 調整 `.bp-grid` 固定 `repeat(4, var(--card-w))` 靠左、`overflow-x: hidden`（無水平捲軸）、右側留白供手指滑捲動；同步 `docs/ui_layout.md`。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-071** | UI / 切頁動畫 | 右下角 `背包 ↔ 商店` 橫向雙區微錯拍滑移轉場。 | `shop-view.js`／`styles.css` 將上下兩對面板改採疊層與 WAAPI `0.24s` 水平滑移（下半區延遲 `35ms`），支援連按中斷銜接並附按鈕微縮回饋。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-072** | UI / 演出 / 音效 | 快捷購買／收錄拋物線飛入背包動畫，與開卡包裂包展開演出。 | `shop-view.js`／`main.js`／`styles.css` 實作 `0.34s` 拋物線飛行卡入右下 `背包 (N)` 彈跳收錄（修復原生 `DOMRect` 相容判斷），以及 `0.55s` 卡包飛中微震→依品類色光閃裂→3 卡扇形依序彈出演出。（`ebf9e271`） | `[已實裝 v0.1.5.3]` |
| **FB-073** | UI / 背包排版 | 背包回歸置中，卡片彼此間隔參考卡槽（`--card-gap`）。 | `styles.css` `.bp-grid` 改 `justify-content: center; gap: var(--card-gap, 4px); padding: 2px 2px 44px;` 並維持 `overflow-x: hidden`；同步 `docs/ui_layout.md` §3.7。（`3f9c8ae7`） | `[已實裝 v0.1.5.4]` |
| **FB-074** | 音效 / 手感 | 移除地圖滑動／切頁／開關大卡的沙沙噪音；大卡左右切改輕柔；裝上音效改自吸附音；快速上下切換抽屜改多下連發棘輪聲。 | `synth.js` 重寫 `mapTick()`／`cardOpen()`／`cardClose()` 移除 `bandpassNoise`；`cardSwipe()` 降音量改輕柔；新增無噪音 `tabSwitch(toBackpack)` 供 `switchBuyTab` 使用；`cardDrop()` 改寫為 `cardSnap()` 雙段扣合音；新增 5 拍連發 `drawerSlideBurst(dir)` 接上 `main.js` `setDrawerOpen(open, { fromDrag })` 涵蓋所有快速上下切換。更新 Test 29。（`3f9c8ae7`） | `[已實裝 v0.1.5.4]` |
| **FB-075** | UI / 商店操作 | 改回點下方價格條不能直接購買。 | `shop-view.js` 移除單品與卡包 `.price-pill` 的 `.is-clickable` 與點擊直購監聽（保留卡片雙點直購與 `#btnRerollShopCost` 賢者之石刷新點擊）；同步 `docs/ui_layout.md` §3.7。（`3f9c8ae7`） | `[已實裝 v0.1.5.4]` |
| **FB-076** | UI / 提示定位 | 抽屜開啟時金幣不足等 `.toast` 提示未水平置中。 | `styles.css` 新增 `.phone-screen.drawer-open .toast { left: 50%; }`，抽屜關閉仍維持對齊熔爐中心（`var(--toast-left)`）。（`3f9c8ae7`） | `[已實裝 v0.1.5.4]` |
| **FB-077** | UI / 圖示 | 跳過開包按鈕改用與 Skip 相同的 SVG 符號並移至右下角。 | `icons.js` 新增 `UI_SVGS.skip`；`index.html`／`shop-view.js`／`styles.css` 將 `#btnSkipPack` 改為 `.pack-skip-btn` 純 SVG 鈕置於開包覆蓋層右下角（裂包演出期間同步隱藏）。更新 Test 29 與 `docs/ui_layout.md` §3.7。（`3f9c8ae7`） | `[已實裝 v0.1.5.4]` |
| **FB-078** | UI / 商店操作 | `FB-075` 追修：商店刷新下方的賢者之石價格條也取消點擊。 | `shop-view.js` 移除 `#btnRerollShopCost` 點擊監聽與 `title`（僅保留 `#btnRerollShop` 可點）；`styles.css` 移除 `.price-pill.is-stone` 游標／hover 及棄用之 `.price-pill.is-clickable`；同步 `docs/ui_layout.md`。（`3968e823`） | `[已實裝 v0.1.5.5]` |
| **FB-079** | 音效 / 手感 | `FB-074` 追修：快速切換棘輪聲改用與手拖拉同款快速版，修復手拖拉放手重複疊播。 | `synth.js` 抽出共用 `playDrawerCreakTick()`（含黃銅滑軌摩擦＋微棘輪齒），`drawerSlideBurst()` 改 7 拍快速版；`dock.js` 凡 `moved === true` 一律傳 `{ fromDrag: true }` 杜絕疊播。更新 Test 30。（`3968e823`） | `[已實裝 v0.1.5.5]` |
| **FB-080** | UI / 圖示 | `FB-077` 追修：開包三選一右下角 Skip 按鈕去外框與底色。 | `styles.css` `.pack-skip-btn` 改透明無框純 Skip SVG（`22px`，微陰影＋按壓微縮）；同步 `docs/ui_layout.md`。（`3968e823`） | `[已實裝 v0.1.5.5]` |
| **FB-081** | UI / 圖示 | 五行藥水 SVG 簡化燒瓶圖案，移除頂部塞子。 | `icons.js` 重繪 `renderWuxingPotionSvg()` 移除頂部軟木塞 `<rect>` 與繁複波浪液面，略放大五行符號。補 Test 30。（`3968e823`） | `[已實裝 v0.1.5.5]` |
| **FB-082** | UI / 動態回饋 | 拖動五行藥水時上方對應五行計數槽底部微亮提示。 | `shop-view.js` 新增 `POTION_WUXING_GROUP` 於 `beginDrag()`/`clearDragVisuals()` 切換 `.potion-drag-hint`；`styles.css` 加入 `potionHintBreath` 柔和底部呼吸微光。（`3968e823`） | `[已實裝 v0.1.5.5]` |
| **FB-083** | 規則 / UI / 即時同步 | 禁忌賢者石裝備時分數變動未即時更新；確立狀態介面即時更新鐵則。 | `main.js` `addBaseScore` 補同步 `forbidden_stone`（`-5→-6` 與 `-1` 跳字）、`onRerollHazard` 補 `buildStageInstance()`、`buildFeedBallSlides` 統一讀 `getShownBallBase`；`stage.js` 購買階段不套用未進關之 `sealedSlotIndex` 並同步全 4 種 `params.base`；`dock.js` fallback 納入 `baseScoreBonus` 與負號浮字；`status-bar.js` `renderShopStones` `cap > 3` 顯示 `1/5`。建立 `.agents/rules/live-ui-sync.md`、同步 `docs/architecture.md`／`docs/ui_layout.md`，補 Test 30。（`3968e823`） | `[已實裝 v0.1.5.5]` |
| **FB-084** | 音效 / 手感 | 快速切換棘輪段數略少；輕拖完成切換時補足剩餘行程棘輪聲。 | `synth.js` `drawerSlideBurst()` 依剩餘行程動態決定拍數（完整快速切換縮為 5 拍同款黃銅滑軌＋微棘輪）；`dock.js`／`main.js` 於 `remaining > 0.28` 時以 `36ms` 緩衝補播剩餘段數。 | `[已實裝 v0.1.5.6]` |
| **FB-085** | UI / 檯面美術 | 元素釘升級（Lv.1～3）改採方案 C 貼釘弧形刻度環。 | `board-painter.js` 實裝 `PIN_VISUAL_SPEC`（`r = 7.2`、線寬 `1.3px`、單弧 `36°`、同半段距 `55°`），Lv.1～3 皆顯示同弧長刻弧；純元素釘發光色、疊裝齒輪轉深色鏤空刻槽（亮邊 `0.20`），移除舊小白點。 | `[已實裝 v0.1.5.6]` |
| **FB-086** | UI / 檯面美術 | 強化齒輪改採《逆時發條》同源 8 齒厚環輪廓並移除 `G2`/`G3` 文字。 | `board-painter.js` 實裝厚環齒輪（`r_root = 8.6`、齒高 `1.5`、`r_hole = 3.0`；銅釘固定銀鋼色、元素釘同步元素色），改 `computePinSignature()` 動態重繪確保 `齒輪 → 釘體 → 刻弧` Z 序；同步沙盒預設值。 | `[已實裝 v0.1.5.6]` |
| **FB-087** | UI / 商店互動 | 拖曳指引框調整為高對比 4 色語意配色。 | `styles.css` 統一為鍊成＝亮藍 `#4db8ff`、買＆用＝翠綠 `#56d882`、卡槽＝亮金 `#f5c84c`、賣出＝紅 `#ff6b7d`（卸下回背包維持暖銀虛框）。 | `[已實裝 v0.1.5.6]` |
| **FB-088** | UI / 商店佈局 | 壓縮下半欄並統一四格 `.pane-hdr` 標題橫欄。 | `index.html`／`shop-view.js`／`styles.css` 統一商店／背包／關卡資訊／卡牌鍊成 `.pane-hdr`；排序鈕移入背包標題右側；關卡資訊上欄僅留純文字；`.buy-lower` 壓縮至 `calc(var(--card-h) + 52px)`。 | `[已實裝 v0.1.5.6]` |
| **FB-089** | UI / 演出 | 加長開卡包動畫節奏並修正爆開偏移。 | `shop-view.js`／`styles.css` 改 `left/top` 定位飛中（`280ms`）→ 鎖定中央震動裂包（`360ms`＋爆閃 `420ms`）→ 3 卡扇形展開（`340ms`／張距 `90ms`）。 | `[已實裝 v0.1.5.6]` |
| **FB-090** | 手勢 / 商店操作 | 藥水／零件改上拖至上方第 3 排卡槽區使用；底欄統一全寬賣出。 | `index.html`／`shop-view.js`／`styles.css` 新增僅包覆 `#rowCards` 的翠綠 `#dockUseZone`，移除 `#dropZoneUse` 與左下拖曳熱區，底欄統一為全寬紅色 `賣出 (+N)`。 | `[已實裝 v0.1.5.6]` |
| **FB-091** | UI / 背包佈局 | 遊玩中唯讀背包補齊外框與標題列對齊商店背包。 | `index.html`／`styles.css`／`shop-view.js` 為 `#backpackView` 補上 `.play-bp-box`、`.pane-hdr`、`#playBpCount` 與 `#btnPlayBpSort`。 | `[已實裝 v0.1.5.6]` |
| **FB-092** | UI / 桌面相容 | 隱藏桌面版白色原生捲軸並恢復 4 欄背包置中。 | `styles.css` 於 `.bp-grid`、`.menu-body`、`.inspect-desc`、`.summary-list`、`.dbg-log`、`.modal-card` 隱藏原生捲軸並保留捲動功能。補 Test 31（共 **31 / 31 PASS**）。（`646ef965`） | `[已實裝 v0.1.5.6]` |
| **FB-093** | UI / 流程修復 | 修復結算進下一關出現空商店介面＋過關金幣入帳後價格條未即時刷新。 | `shop-view.js` `animatePanePair()` 於 `onfinish` 立即 `cancel()` 並新增 `clearPaneAnimations()` 清除 `fill: 'both'` 殘留；`main.js` `onProceedNextShop()` 於過關金幣入帳後補 `shopView.render()`。 | `[已實裝 v0.1.5.7]` |
| **FB-094** | UI / 手勢 | 移除大說明卡下方操作按鈕，純靠雙點與拖動操作。 | `main.js` 清空所有卡牌／卡包大卡 `actions`；`overlays.js`／`styles.css` 移除 `.inspect-actions` 區塊。 | `[已實裝 v0.1.5.7]` |
| **FB-095** | UI / 手勢 | 商店刷新與干擾刷新雙軌防誤觸確認（雙點或 `1.0s` 長按圓環讀條）。 | `shop-view.js` 新增共用 `bindRerollConfirmGesture()` 並加入 SVG 圓環讀條樣式（單點僅輕晃防誤觸，`≤ 320ms` 雙點或 `1.0s` 長按滿圈觸發）。 | `[已實裝 v0.1.5.7]` |
| **FB-098** | 效能 / 閃卡 | iPhone Safari 動態印花卡頓不順。 | 以 Metal GPU 加速之 2D `<canvas>` 取代跨 `<svg>` `<pattern>`＋`filter: invert(1)`＋`isolation/multiply`（4 張離屏高解析 Alpha-Mask 圖塊＋每張可見卡單一 `<canvas class="card-foil-canvas">`），移除 `#fb97PatDefs`，開啟大卡時暫停背景小卡，並於 `drawerOpen` 遮蔽盤面時暫停背景 `#boardCanvas` 重繪。 | `[已實裝 v0.1.5.8]` |
| **FB-099** | 除錯 / 測試 | 新增 4 品類 × 5 階共 20 張測試專用閃卡與獨立一鍵作弊鈕。 | `catalog.js` 新增 `FOIL_TEST_CARDS`（僅註冊於 `byId` 支援序列化還原，嚴格隔離於商店／卡包／獎勵／`catalog.all`）；`☰` 選單新增「`＋ 閃卡測試卡 20 張（4 品類 × 5 階）`」按鈕；拖曳測試零件／藥水至使用區安全提示不消耗。 | `[已實裝 v0.1.5.8]` |
| **FB-100** | UI / 閱讀性 | 大說明卡文字於高階閃卡紋路上增加細微黑光暈。 | `styles.css` 為 `.inspect-card` 之 `.inspect-title`、`.inspect-desc`（搭配柔和暗底徑向 scrim）、`.inspect-sub`、`.inspect-badge` 補上多層深色 `text-shadow` 光暈與半透深底。 | `[已實裝 v0.1.5.8]` |
| **FB-101** | UI / 結算演出 | 稍微加長結算演出長度與逐行間隔。 | `overlays.js` 將第 1 段得分滾動拉長至 `1.05s`、第 2～4 行與「下一步」間隔放寬為 `420 / 760 / 1100 / 1460ms`；第 2 段金幣彈出後延遲 `260ms` 再播裂包展開（張距 `115ms`）；`.settle-row` 過渡微增至 `0.30s`。 | `[已實裝 v0.1.5.8]` |
| **FB-102** | 演出 / 音效 / 震動 | 賢者原石／禁忌賢者石進爐增加檯面震動與多段落入深沉音效。 | `synth.js` 新增三段式低頻下沉 `furnaceEnterStone(isForbidden)`；`effects.js` 匯出 `triggerShake` 並為 `addFurnaceRipple(..., { heavy: true })` 加入 `11` 條漩渦光束、雙層衝擊波環與 `triggerShake(0.32, 4.6)`；`main.js` 接線 `red_stone`／`forbidden_stone` 觸發重震與專屬色光。 | `[已實裝 v0.1.5.8]` |
| **FB-103** | 音效 / 手感 | 「進關」／「前往下一關商店」補上抽屜滑軌切換音效回饋。 | `main.js` 於 `onEnterStage` 播 `synth.drawerSlideBurst(-1)`、於 `onProceedNextShop` 播 `synth.drawerSlideBurst(1)`；`overlays.js` 於第 1 段「下一步」補 `synth.cardSnap()`＋`haptics.tap()`。 | `[已實裝 v0.1.5.8]` |
| **FB-104** | 效能 / 閃卡 | 商店買卡入包與拖動切換上下欄明顯掉幀。 | `card-foil.js` 改小卡靜態離屏快取（`paintStaticSmallCards`，電腦 Hover 僅重繪單張傾斜閃光）＋動態花紋 rAF 迴圈僅於大卡開啟時啟動（`setInspectFoilLoopActive`）；`shop-view.js` 延後渲染隱藏中背包／鍊成台；`dock.js` 快取抽屜行程 `dragTravel`。 | `[已實裝 v0.1.5.9]` |
| **FB-105** | UI / 結算 | 關卡結算 Skip 按鈕與標題垂直置中（含第 2 段過關獎勵標題）。 | `styles.css` `.settle-hdr` 設固定 `40px` 置中Flex，`.settle-title` `line-height: 1`，`.settle-skip-btn` 改 `top: 50%; transform: translateY(-50%)`。 | `[已實裝 v0.1.5.9]` |
| **FB-106** | 音效 / 震動 / 商店 | 商店／干擾刷新長按蓄力加入聲音與震動回饋，時間加長至 `1.25s`。 | `synth.js` 新增升頻 `rerollChargeTick(p)`；`shop-view.js` `HOLD_TOTAL_MS` 調至 `1250ms` 並補 8 段音震脈衝與滿圈 `haptics.launch()`。 | `[已實裝 v0.1.5.9]` |
| **FB-107** | 演出 / 流程 | 最後一顆賢者原石落入熔爐時，等待進爐回饋播完再推進下一階段。 | `effects.js` 於 `heavy: true` 設 `heavyFurnaceHold = 0.72s` 並納入 `hasPendingScoreSettlement()`，讓 `stage.js` 等待完整漩渦＋衝擊波＋三段低音播完才進入狂熱／結算。 | `[已實裝 v0.1.5.9]` |
| **FB-108** | UI / 用語 / 圖示 | 統一購買／安裝／賣出文字與金幣 Icon 排版，加大結算貨幣 Icon。 | `shop-view.js`／`styles.css` 統一改為 `購買並安裝`／`購買並使用`／`購買`＋金幣 Icon `-N` 與 `賣出`＋金幣 Icon `+N`（`act-cost` 樣式）；結算頁 `.settle-val` 貨幣 Icon 放大至 `18px`，第 2 段過關獎勵金幣放大至 `22px`。 | `[已實裝 v0.1.5.9]` |
| **FB-109** | 規則 / 卡牌 | 大化合槽於當前波次可發射爐心彈數 `< 3` 顆時不觸發。 | `stage.js` `startNextWave()` 以 `state.waveBallsTotal >= TUNING.COMPOUND_CHAMBER_START_BALL` 把關，確保第 1、2 波（1 球）不觸發且不消耗保底。 | `[已實裝 v0.1.5.9]` |
| **FB-096** | UI / 演出 / 流程 | 結算視窗翻新為比照大卡尺寸的兩段式演出。 | `overlays.js`／`main.js`／`styles.css` 實作第 1 段 4 行逐行演出（得分／Boss 傷害滾動變綠／紅，可 Skip，中性「下一步」不預告發條），失敗有發條後播回溯（無發條原型放行無獎勵），過關清空轉場至第 2 段金幣獎勵＋類開卡包三選一。 | `[已實裝 v0.1.5.7]` |
| **FB-097** | UI / 卡片美術 / 手感 | 統一暗銅框、4 品類動態印花、5 階雙向閃卡與 3D 傾斜互動。 | 新增 `src/ui/card-foil.js` 並於 `index.html` 內嵌共用 `#fb97PatDefs`（`mod`/`array`/`part`/`potion` 單一 `rAF` 驅動）；整合低對比雙向 `N/R/SR/UR/LR` 閃卡材質、單張大卡 `±18°` 自由拖動傾斜／輪播大卡與電腦版小卡 hover 微傾。補 Test 32（共 **32 / 32 PASS**）。 | `[已實裝 v0.1.5.7]` |

### 波次 4：實裝於 [`v0.1.4`](../CHANGELOG.md#v014--2026-12-25)（`v0.1.4.0` ～ `v0.1.4.9`｜動態回饋強化、底條發亮、進階段等待、長按修復與細節打磨）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要（含 Commit） | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-036** | UI / 狀態提示 | 速度指示（`3x`）位置下修；`3x` 與 `⏭`（Skip）同時出現時交替顯示不額外佔位。 | 整體下修 `#stageIconStrip` 至 `top: 78px` 並改採單一重疊槽位；`3x` 與 `⏭` 同顯時以 `3x` 脈衝節奏（`0.65s`、總週期 `1.3s`）交錯顯示，常駐保留 `#btnSkip` 點擊熱區。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-037** | 物理 / 除錯 | 原型測試新增拍打力度調整（以現行 `2` 倍為新 `1x` 基準，提供 `1x～5x`）。 | `world.triggerNudge()` 雙層基礎推力加倍作為新 `1x` 基準（視覺晃動維持固定）；`☰` 除錯選單新增 `1x～5x` 力度倍率切換鈕。更新 Test 9。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-038** | UI / 演出 | 落槽跳分之 Combo 括號 `(N)` 僅於 Wave 1 顯示。 | `effects.js` `formatScoreText()` 改為僅在 `step.wave === 1` 且 `combo >= 2` 時附加 `(N)`，進入 Wave 2／3 後隱藏括號。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-039** | UI / 動態回饋 | 五行化合槽移除外框縮放改底條發亮；第 2 排三種投料彈依階段加上同規格底條與參與發亮。 | 移除五行槽 `.dock-pop` 外框縮放改採 `.bar-flash` 底條發亮（內文如常）；第 2 排左三格新增 `2px` 階段底條（`P0`/商店全隱藏、`P1/P2/P3` 各自顯示，對應球有效落槽即亮、金彈瞬閃金光 `.bar-flash-gold`，機台倍率格維持原樣）。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-040** | 演出 / 音效 | 落槽三波跳乘動畫拉長並補上跳乘音效。 | 拉長跳乘單跳至 `P1: 0.26s`、`P2/P3: 0.36s`（Wave 3 `0.40s`，吃 `3×` 加速）；`synth.js` 新增節流升階輕脆跳乘音 `cascadeHop()` 並於 Wave 2／3 跳變疊加播放。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-041** | 流程 / 演出 | 進入下一階段演出、波次或結算前，等待落槽跳乘演出跳完。 | `effects.js` 新增 `hasPendingScoreSettlement()` 搭配 `stage.js` `canAdvancePhase` 閘門：在不破純模擬決定性下，等待最後一跳定格與 Boss 光束命中後才推進（不等淡出尾段與白條收縮；Skip 仍直接略過）。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-042** | UI / 演出 | 第三層級演出文字（`.toast`）下移至略高於化合槽隔板處。 | `.toast` 由 `top: 84px` 統一移至依 `BOARD_VIEW` 對齊邏輯 `y = 434` 上方之單一位置；`#bsbExtraFlash` 維持原位。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-043** | UI / 動態回饋 | 左上階段徽章（`#bsbPhase`）轉換時加入翻牌換字＋框體閃光（回 `P0` 與波次遞增除外；吃 `3×` 加速）。 | `status-bar.js` 與 `styles.css` 於 `P0→P1`、`P1→P2`、`P2→P3`、`P3→高級狂熱`、`→結算` 觸發 3D 翻牌＋色框閃光動畫，並透過 WAAPI `playbackRate` 同步 `3×` 加速。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-044** | UI / 手勢修復 | 修復 `P1` 發射後狀態條與底部整合區長按說明卡被抽屜拖曳 capture 取消的 Bug。 | 移除 `icons.js` `bindLongPress()` 誤觸之 `pointerleave` 監聽並鎖定 `activePointerId`；`dock.js` `cancelActiveDrag()` 補 `releasePointerCapture()`；可拖曳區長按門檻統一調整為 `500ms`。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **FB-045** | 演出 / 時序修復 | 徹底消除大動態演出消失後之殘留暫停頓點。 | 將 `--banner-ms` 同步掛載至外層 `.stage-banner-wrap` 讓背板與橫幅 100% 同頻；改為 `linear`＋逐段關鍵影格曲線對齊 `84%` 解暫停；將 `P2`/`P3` 首球冷卻壓縮至 `0.08s`。補 Test 17。（`5e7d7bbb`） | `[已實裝 v0.1.4.0]` |
| **追加微調 1** | UI / 音效 | 速度指示回調、`.toast` 爐心置中、拉桿超載音效隨力度變頻。 | `#stageIconStrip` 往上回調一半至 `top: 72px`；`.toast` 水平置中對齊熔爐中心（`x = 184`，扣除發射槽）；拉桿超載音效改為 3 階頻率（`160/110/85ms`）並隨力度微升音高。（`bbf6a028`） | `[已實裝 v0.1.4.1]` |
| **FB-046** | UI / 動畫修復 | 進關時底部貨幣符號誤重播跳動。 | `dock.js` 為 `.wallet-item`、`.el-inner`、`.gauge-inner`、`.bar-flash` 補上 `animationend` 清理並於階段切換時清除 `.wallet-pop`；`main.js` 改以 `cabinetSlider` `transitionend` 交棒並重算 `--toast-bottom`；`styles.css` 補齊 `.fixed-buy-wallet` `1px` 高度對齊。（`08dc2656`） | `[已實裝 v0.1.4.2]` |
| **FB-047** | 經濟 / 演出 | 結算過關金幣獎勵延至點擊「前往下一關商店」時才入帳並跳動。 | 自 `stage.js` `enterSettle()` 移出 `run.gold += clearGold`（亦避免敗北消耗逆時發條時誤發），改於 `main.js` `onProceedNextShop` 切入商店後再入帳並觸發底部 `#fixedWalletGoldItem` 跳動與 `+N` 氣泡。（`08dc2656`） | `[已實裝 v0.1.4.2]` |
| **FB-048** | UI / HUD 修復 | 分數／Boss 血量正向增加時不要露出白血尾影。 | `hud.js`／`styles.css` 僅於實際扣減期間顯示 `#hpDrainTrail`，正向增加或收斂完成時即時隱藏（`opacity: 0; width: 0%`），杜絕白條搶先露於 `#hpFill` 前端。（`08dc2656`） | `[已實裝 v0.1.4.2]` |
| **FB-049** | 演出 / 音效 / 震動 | `P2`/`P3` 大獎槽落珠加入額外震動與音效回饋。 | `stage.js` 補傳 `isJackpot` 與 `baseSlotValue`；`P2`/`P3` 非歸零大獎槽落珠觸發 `effects.addJackpotEffect()` 畫面震動與金光波紋、`synth.jackpotHit()` 慶祝音效與 `haptics` 觸覺震動（高額獎 `50/100` 強度再升一階）。補 Test 18。（`08dc2656`） | `[已實裝 v0.1.4.2]` |
| **FB-050** | UI / 響應式佈局 | 介面拉至窄長時底部卡槽比例會變形，須固定標準比例並通用於卡槽、商店、背包與合成介面。 | 鎖定標準卡牌寬高比為 **`10 : 11`**（`--card-ratio = 0.9091`，以 5 格可用寬度推算 `--card-w × --card-h`，極扁視窗同步等比限高），`.dock-row-cards` 與 `.slot-card` 固定消費該尺寸；`--dock-h` 自動貼合卡牌高度，窄長螢幕下卡牌等比縮小且多出垂直空間直接還給物理檯面（同步升級共編器「已實裝」狀態）。（`fe0e2c19`） | `[已實裝 v0.1.4.3]` |
| **檯面擴展調整** | UI / 檯面佈局 | 搭配固定比例卡槽後嘗試讓檯面滿寬無留邊。 | 移除拱頂上方三孔儲槽外框圖樣、延伸 `.playfield-wrap` 至狀態列後方（`top: 0`）。（`5f8c59db`） | `[已實裝 v0.1.4.4]` |
| **檯面比例校正** | UI / 檯面佈局 | 回歸校正為改前標準檯面寬度與左右邊距。 | 校正 `BOARD_VIEW` 為 `x = 0..398, y = 12..550`，使 iPhone 17 PWA 搭配 `10:11` 卡槽回歸原標準寬度（實繪約 `382px`、左右各 `10px` 邊距）。（`96484818`） | `[已實裝 v0.1.4.5]` |
| **FB-035** | UI / 圖示 | 底部五行化合槽全面改為純線條幾何 Inline SVG，`逆時發條` 齒輪改為實心鏤空 `10:10` 指針造型。 | `src/ui/icons.js` 更新 `SVG_REWIND_GEAR`（`fill-rule="evenodd"` 鏤空 `10:10` 指針）並匯出 5 個共用 `45°` `米` 字骨架之純線條五行 SVG（`WUXING_SVGS`）；同步替換 `index.html`、`main.js`、`overlays.js`、`tuning.js`、`docs/ui_layout.md` §2.2、`tools/layout-sandbox.html` 與 Test 13。（`67dad328`） | `[已實裝 v0.1.4.6]` |
| **追加微調 2** | UI / 音效 | 五行偏小且靠上、逆時發條旋轉晃動、落珠音偏高且大獎格音色不一致。 | 五行改 `viewBox="2 1.8 20 20"`、`.el-ico` 放大至 `15px` 並補 `padding-top: 1px` 校正置中；逆時發條重繪為 `(12,12)` 精準 8 對稱齒輪外框並將旋轉動畫移至內層 `<svg>`（`linear`）徹底消除晃動；抽出共用 `pocketDropVoice()` 調低普通落珠音並讓大獎音成為同系列升階變化音。（`87a4fb43`） | `[已實裝 v0.1.4.7]` |
| **追加微調 3** | 音效 | 彈珠與銅釘碰撞音過於尖銳且音量偏大。 | 柔化並降頻 `pinHit()`（`920–1180 Hz`）與 `ballHit()`（`740–940 Hz → 520 Hz`），主波改 `sine` 並將音量調降一半。（`7a9fdcdf`） | `[已實裝 v0.1.4.8]` |
| **追加微調 4** | UI / 視覺 | 倍速／Skip 位置上修、Boss 剩餘血條統一圓角、高力度拉桿檯面震動視覺。 | `#stageIconStrip` 上修至 `top: 66px`（同步 `docs/ui_layout.md`）；`.hp-fill.boss` 移除扁平覆寫改繼承 `border-radius: 999px`；拉桿 `>= 75%` 啟動物理檯面高頻微震（`1.1–1.45px`，`>= 95%` 加強至 `2.2px`）。（`547a490f`） | `[已實裝 v0.1.4.9]` |

### 波次 3：實裝於 [`v0.1.3`](../CHANGELOG.md#v013--2026-12-24)（`v0.1.3.0` ～ `v0.1.3.7`｜跨平台 SVG 圖示、全介面長按大卡、三波跳乘、延遲白條與特效）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要（含 Commit） | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-022** | UI / 圖示 | 統一跨平台 Icon（三貨幣方案 A SVG、HUD 目標／結算 SVG、爆爐口向量重構、五行圖示調整）。 | 新增 `src/ui/icons.js`（金幣圓幣、賢者之石菱晶、逆時發條小齒輪、準星標靶、血滴、回中／返回、結算狀態 SVG）；五行槽更新為 `⛰ 🔩 💧 🍃 🔥`；爆爐口槽口照常顯分＋紅底延伸＋向量警告三角符號。（`50cf723f`） | `[已實裝 v0.1.3.0]` |
| **FB-023** | UI / 互動 | 底部整合區與機台狀態條各元素長按大說明卡（嚴格 `[投料彈]`／`[貨幣]` 標籤）。 | `icons.js` 實作防拖曳 `bindLongPress()`，`overlays.js` 新增 `openInfoInspect()`；完整綁定五行槽、投料彈／金彈、賢者原石、爐心彈、機台倍率、三貨幣列、階段徽章與非發射態拉桿（`680ms` 長按顯示壓力等級效果）。（`50cf723f`） | `[已實裝 v0.1.3.0]` |
| **FB-024** | UI / 檯面互動 | 檯面熔爐口與元素釘長按／點擊查看說明。 | `main.js` 以 `BOARD_VIEW` 反算座標：熔爐口全階段開放固定半徑（`32`）長按檢視即時開關與捕獲倍率；改造過的元素釘於預覽檯面／`P0` 待機開放檢視。（`50cf723f`） | `[已實裝 v0.1.3.0]` |
| **FB-025** | UI / 檯面互動 | 發射能量條起／終點調整（避開右上 `☰` 選單）。 | `board-painter.js` 能量條起點改為動態對齊撞針／待發射投料彈位置（`503 + svgDrop`），`100%` 上限下修至 `y = 128` 避開 `☰` 選單熱區。（`50cf723f`） | `[已實裝 v0.1.3.0]` |
| **FB-026** | UI / 視覺 / 音效 | 進熔爐回饋強化（外→內吸收動態＋音效）。 | `effects.js` 將 `addFurnaceRipple()` 升級為雙層向心收縮吸環＋8 條向心光絲＋核心閃光；`synth.js` 強化 `furnaceEnter` 帶通吸入掃頻與鐘鳴存在感。（`50cf723f`） | `[已實裝 v0.1.3.0]` |
| **FB-027** | UI / 檯面演出 | 元素釘受擊放射型視覺回饋。 | `stage.js` 轉發釘心座標，`effects.js` 新增 `addElementPinBurst()` 於撞擊時播放對應元素色短促放射光束與核心瞬閃（無常駐外環）。補 Test 13。（`50cf723f`） | `[已實裝 v0.1.3.0]` |
| **FB-028** | UI / 視覺 / 音效 / 互動 | 狀態條長按失效、`emitVisual` 靜默 Bug、說明卡分組輪播、機台＋壓力卡、對稱燈條與尾關地圖底圖。 | 修復 `stage.js` `emitVisual()` 展開順序（`{ ...payload, type }`）；修復 `.bsb-center` 長按與 `賢者原石` 副標；實作 4 組露邊橫向滑動輪播、上下分區機台＋壓力卡、等長 `64px` 對稱四元素燈條與 `5-3` 尾關地圖底圖過渡。補 Test 14。（`82885851`） | `[已實裝 v0.1.3.1]` |
| **FB-029** | 視覺 / 音效 / 卡片 | 發射 `100%` 上移、漩渦光束、元素釘縮 1/3、7 項音效、統一大卡長寬、小關停用大卡。 | 拉桿 `minTopY: 98`；進熔爐改 7 條螺旋漩渦光束（無同心圓）；元素釘受擊半徑縮 1/3；新增 `goldScore`／`mapTick`／`cardSwipe`／`cardOpen`／`cardClose`／`drawerCreak`／`plungerOverdriveTick`；統一全版卡長寬並停用一般小關說明卡。補 Test 15。（`ecf62021`） | `[已實裝 v0.1.3.2]` |
| **FB-030** | 演出 / 卡片 / 音效 | 過場吃 `3×` 加速、大動態 `2×` 時長、橫列大卡露邊修正、副標緊湊化、金幣音高與黃銅滑軌音。 | 過場改幀驅動＋WAAPI `playbackRate`（大動態 `2100ms`／高級狂熱 `2400ms`）；移除 `.inspect-backdrop` 內距並以 `container-type: size` 統一單卡與輪播卡尺寸與露邊；`goldScore` 上調至 `987.77Hz`；`drawerCreak` 重做黃銅滑軌＋微細棘輪音。（`2e1b332e`） | `[已實裝 v0.1.3.3]` |
| **FB-031** | UI / 演出 / 計分 | 嚴格先加後乘公式重構與三波落槽跳乘演出。 | `scoring.js`／`stage.js` 實作先加後乘；`effects.js` 實作 `computeScoreFontPx()` 對數字級曲線與 `addSlotScoreCascade()` 三波跳乘。補 Test 16。（`5cc88aca`） | `[已實裝 v0.1.3.4]` |
| **FB-032** | UI / 動畫 / 效能 | 低耗通用數值滾動核心（`NumberRoller`）。 | 新增 `src/ui/number-roller.js`（主 `rAF`、零額外計時器、吃 `3×` 加速），接入 `#scoreNow`、`#scoreTarget`、`#bossHpRem` 與落槽跳乘。（`5cc88aca`） | `[已實裝 v0.1.3.4]` |
| **FB-033** | UI / HUD / 演出 | 扣血／扣分延遲白條動態＋Boss 精準打擊白條中點。 | 新增 `#hpDrainTrail` 與 `hud.reserveBossBeamTarget()`；命中打出白條後停頓 `0.32s` 合併連擊再平滑縮短。（`5cc88aca`） | `[已實裝 v0.1.3.4]` |
| **FB-034** | 物理 / 手感 | 搖台力度加強、冷卻減半並疊加全局慣性脈衝。 | `world.js` `triggerNudge()` 冷卻減半至 `0.32s`、強化接觸速度並疊加 `1/sqrt(mass)` 縮放之方向性全局慣性脈衝。更新 Test 9。（`5cc88aca`） | `[已實裝 v0.1.3.4]` |
| **追加微調 A** | UI / 動態回饋 | 第 2 排儀表對齊貨幣內文發亮放大。 | `.gauge-inner` 比照貨幣 `.wallet-pop`／`.gauge-pop-gold` 僅發亮放大圖示＋文字，並浮出合併式 `+N`／`+0.1` 氣泡。（`4af1cc35`） | `[已實裝 v0.1.3.5]` |
| **追加微調 B** | 修復 / 演出 | Boss 白血誤歸零、Wave 2/3 位移、五行內外分跳與大動態解除暫停時機。 | 修復 `#hpDrainTrail` 同幀重置 Bug；Wave 2/3 補拋物線向上＋微幅左右偏移；大動態延至 `2200/2500ms` 並對齊 CSS 時鐘於 `84%` 解除暫停。（`82710ff9`） | `[已實裝 v0.1.3.6]` |
| **追加微調 C** | UI / 動態回饋 | 五行槽外框落珠與加值內文彈跳分離。 | 數值加值時僅跳內文 `.el-inner`（外框不動），有效落珠收緊外框彈跳節流。（`fd128b97`） | `[已實裝 v0.1.3.7]` |

### 波次 2：實裝於 [`v0.1.2`](../CHANGELOG.md#v012--2026-12-24)（`v0.1.2.0` ～ `v0.1.2.1`｜純圖示提示區、全階段 Skip、逆時發條、中離鎖定、真實搖台與決定性強化）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要（含 Commit） | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-007** | UI / 操作 / 流程 | 整併 `3×` 倍速、避免被右上 `☰` 蓋住並擴展全階段 Skip。 | 移除舊 `#speedBadge`/`#pauseBadge`，建立 `#stageIconStrip`（`3x`／`⏸`／`⏭`）；`stage.js` 實作 `canSkipStage()`／`fastForwardStage()`（`P1～P3`、`8×` 背景播放、保險絲燒毀標記）。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-010** | UI / 檯面美術 | 土元素釘與銅釘過於相近。 | 普通銅釘調色 `H=34°`＋一字螺口；元素釘放大 `5.5`（土 `6.0`）配 `0.75` 細框、土改 `#dfbd5b` 漸層；移除激活外環。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-011** | 除錯 / 測試 | 跳階段按鈕重試與 P0 重複。 | 選單「重試本關」改名為「↻ 重試（回商店）」呼叫 `retryStageToShop()`；「P0 投料」改名為「P0 待機」。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-013** | 規則 / 物理 / 手感 | 實裝真實接觸傳遞搖台模擬與測試開關。 | `collide.js` 納入 `boardVx/boardVy` 相對速度；`world.js` 新增 `triggerNudge()`；`☰` 選單新增「允許拍打」開關。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-014** | 經濟 / UI / 流程 | 新增第三種貨幣 **`逆時發條`**。 | 開局 `1` 個 `rewindSpring`，底部／商店改三欄並列；支援 `☰` 主動與敗北自動消耗，退回商店不回溯狀態並推進重試種子。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-015** | 物理 / UI / 系統 | 中離／回歸決定性鎖定與介面。 | `P0 → P1` 放手寫入 `localStorage` 快照；重開還原凍結態，點擊任意處微震釋放重播相同結果。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-016** | UI / 轉場 | 唯讀背包暫停遮罩與過渡動畫統一。 | 新增 `#boardDimMask` 共用變暗遮罩；`☰`、`#stageIconStrip` 與遮罩同步 `.board-status-bar` `0.34s` 轉場。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-017** | 規則 / 計分 | `forbidden_stone` 負分公式重構與 Boss 裝甲對稱減傷。 | `BASE_SCORES.forbidden_stone` 改存正數 `5`，`scoreBall()` 末端乘 `scoreSign = -1`；`applyBossDamage()` 對稱取整。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-019** | UI / 動畫 | 金彈需求燈條取消兩階段橫移。 | 統一商店 `#bsbShopStones`（`62px`）與遊玩紅石袋寬度，抽屜開合零水平位移。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-020** | UI / 演出 | Boss 傷害光束瞄準血量線前沿＋隨機弧度。 | `hud.js` 新增 `getBossVisualHpRatio()`，`effects.js` 以二次貝茲曲線繪製弧線光束。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **FB-021** | UI / 回饋 | 底部三貨幣列增加動畫回饋。 | `dock.js` 新增 `syncWallet(animate)` 觸發 `.wallet-pop` 彈跳發光與合併式 `+N` 氣泡。（`37cdff33`） | `[已實裝 v0.1.2.0]` |
| **追加排查修正** | 規則 / 決定性 / 音效 | `P2→P3` 未重置 Combo、Skip 結算／繪製崩潰、中離結果不一致、音效過弱。 | `enterFever()` 補 `combo.resetAll()`；`fastForwardStage()` 補派發 `stageSettle` 與修復 `skipBgWorld`／RNG；`stage.tick()` 改 `1/240s` 固定步長；重塑 `furnaceEnter` 與碰撞音效。補 Tests 11–12。（`58c48c94`） | `[已實裝 v0.1.2.1]` |

### 波次 1：實裝於 [`v0.1.1`](../CHANGELOG.md#v011--2026-12-23)（`v0.1.1.0` ～ `v0.1.1.6`｜iPhone 17 PWA 滿版、音效震動、HUD 與規則微調）

| 編號 | 類別 | 回饋現象／需求 | 實作摘要（含 Commit） | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-001 ～ FB-005** | UI / PWA / 手感 | iPhone 17 動態島延伸、大盤面左右貼滿、預覽提示條避讓、音效與 iOS 震動。 | 新增 `manifest.json`、`icon.svg`、`black-translucent`、`BOARD_VIEW`、壓縮器主增益與基礎震動支援。（`8c633a4c`） | `[已實裝 v0.1.1.0]` |
| **追加修正** | PWA / 音效 / 震動 | 消除 iOS PWA 底部黑邊、拉桿防裁切、放大音效與原生震動測試。 | Standalone 改採 `100lvh`、修正拉桿行程、`DynamicsCompressor` `3.5×` 增益、新增 iOS `switch` 震動測試鈕。（`127301d3`） | `[已實裝 v0.1.1.1]` |
| **追加 A / B / C** | UI / 音效 / 規則 | 進關防跳動、桌面比例統一、地圖置中、過場橫幅、閥門階段、4 元素釘與除錯擴充。 | 新增 `.wallet-pinned`、`402×815` 統一比例、佇列式 `#stageBannerLayer`、Boss 光束延遲、4 元素釘測試與獨立 debug `+1` 按鈕。（`66f37c30`） | `[已實裝 v0.1.1.2]` |
| **追加 D** | UI / 演出 / 手感 | Boss 數字發射 3 級傷害、兩層級過場、無框 `☰`、拉桿行程拆分與預覽返回區。 | 實作 `addBossDamageSequence`、`tier: 'major' \| 'small'` 過場、移除商店 `☰`、拆分 `powerMaxPull` / `visualMaxPull` 與擴大部分預覽返回熱區。（`70603605`） | `[已實裝 v0.1.1.3]` |
| **追加 D2** | UI / HUD | 右側目標分數與地圖置中球及左側按鈕水平置中對齊。 | `.hud-right-col` 固定垂直置中於 `top: 50%`。（`32dfb145`） | `[已實裝 v0.1.1.4]` |
| **追加 E** | UI / 規則 / 音效 | 預覽「檯面」用語、目標整組縮放與 Boss 血滴動態、Phase 0 待機、熔爐真實半徑、元素點亮音效。 | 換裝機台拱門 SVG、返回區拉高至 `y=455..548`、`.boss-hp-rem-wrap` 展開動畫、`.bsb-phase` 下移 `top: 17px`、新增 Phase 0「待機」、熔爐外圈對齊 `captureR * scale` 與四元素獨立音效。（`ed64c5d1`） | `[已實裝 v0.1.1.5]` |
| **追加 E2** | UI / 文件 | 修正 `P0` 待機徽章文字與規範同步。 | 修正 `status-bar.js` `ready → 待機` 顯示，同步 `docs/ui_layout.md` v1.2 與 iOS PWA 重加規範。（`6c3fb752`） | `[已實裝 v0.1.1.6]` |

### 初始原型：[`v0.1.0`](../CHANGELOG.md#v010--2026-12-23)（`v0.1.0.0`｜單局 15 關可玩原型）

| 編號 | 類別 | 項目 | 實作摘要（含 Commit） | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **原型首發** | 核心 / 全系統 | 15 關原質機台可玩原型 | 獨立 `1/240s` 物理引擎、15 關流程、18 個卡牌鉤子、中關／Boss 干擾、直式 9:16 介面、合成音效與 6 項自動化測試。（`621088de`） | `[已實裝 v0.1.0.0]` |
