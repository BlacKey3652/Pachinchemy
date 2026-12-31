# Pachinchemy — 專案總覽與 Agent 快速上手指南

**Pachinchemy** 是一款以「蒸氣龐克煉金（Steampunk Alchemy）」為主題的**手機直式優先（9:16 Portrait）Roguelike 彈珠台網頁遊戲**。核心玩法結合《黑洞沼澤 RUSH》類小鋼珠物理盤面與肉鴿卡牌構築（雙池賢者之石經濟、兩卡手動卡牌鍊成、六大「大業」機台塗裝、Tier 1～6 壓力階梯）。

本文件旨在讓**新加入的 AI Agent 或協作者**在數分鐘內完整掌握專案結構、單一資料源（SSOT）、硬性規範與目前進度。

---

## 1. 新 Agent 必讀順序（Single Sources of Truth）

開始任何設計討論、資料編輯或程式實作前，請依序閱讀以下文件：

1. **[core_rules.md](core_rules.md)（現為 v15）**
   - 遊戲的**核心機制、物理接口、資料模型、嚴格先加後乘計分公式與互動優先序**（純規則為主）。
   - 原則：只定義通用規則與系統邏輯，**不寫死個別卡牌數值**。
2. **[docs/ui_layout.md](docs/ui_layout.md)（現為 v1.4）**
   - 手機直式介面佈局、基準比例（`402 × 815` / iPhone 17 PWA Standalone `402 × 874`）、統一圖示對齊、空間配置與**實作防呆紅線**的唯一資料源；搭配互動驗證頁 [tools/layout-sandbox.html](tools/layout-sandbox.html)。
3. **[docs/motion_and_feedback.md](docs/motion_and_feedback.md)（現為 v1.0）**
   - **動態演出與多感官回饋唯一資料源**（與 UI 佈局及未來視覺美術規範清楚區隔）：三層級文字／過場演出、落槽三波乘區跳動與對數字級曲線、低耗數值滾動與扣血延遲白條、檯面特效、音效分層與震動分級規範。
4. **[data/cards.json](data/cards.json)（Schema v3）**
   - 全品類卡牌、五階稀有度與品類獨立價格梯度、六大機台抽池權重（`cabinetWeights`）、隱藏標籤池（`tagPool`）與指定配方（`recipes`）的**唯一資料源**。
   - 單張卡牌專屬的特殊互動規則與邊界案例，統一記錄於該卡的 `notes`（設計備註）。
5. **[docs/architecture.md](docs/architecture.md)（現為 v0.3）**
   - `src/` 模組分層、18 事件鉤子資料流、`scoreBall()` 嚴格先加後乘純函式計分管線、決定性鎖定／全階段 Skip 與 M0～M6 開發里程碑。
6. **[reference/README.md](reference/README.md)**（及 `reference/extracted/`）
   - 原版參考小鋼珠遊戲的**唯讀範本**（`marble_physics.js` 固定步長物理引擎、`rush_rules.js` 波次賠率與十格分流邏輯）。
7. **[CHANGELOG.md](CHANGELOG.md)** & **[docs/feedback.md](docs/feedback.md)**
   - 語意化版本變更紀錄（目前為 **`v0.1.6`**）與對應之待修改試玩回饋表（先列回饋與預計修改方向，確認後再一併修改並發佈）。

---

## 2. 目錄結構

```text
Pachinchemy/
  README.md                 ← 本指南（新 Agent 入口）
  CHANGELOG.md              ← 開發版本日誌（語意化版本紀錄）
  core_rules.md             ← 核心規則與系統架構規格書（v15，純規則為主）
  index.html                ← 遊戲原型主入口頁（GitHub Pages 直接載入）
  啟動遊戲.bat               ← 本機一鍵啟動遊戲原型（http://localhost:8766/）
  data/
    cards.json              ← 單一卡牌／消耗品／定價／配方／標籤池資料源
    cards.json.bak          ← 編輯器每次儲存自動產生的備份（.gitignore 排除）
  docs/
    ui_layout.md            ← 介面佈局、互動手感與實作防呆規範書（v1.4）
    motion_and_feedback.md  ← 動態演出、數值跳動、特效與音效／震動規範書（v1.0）
    architecture.md         ← 程式架構設計與里程碑規劃（v0.3）
    feedback.md             ← 待修改試玩回饋與排程追蹤（對應 CHANGELOG.md）
  .agents/
    rules/presentation-tiers.md ← 工作區 Agent 演出分級提醒規則
    skills/feedback/SKILL.md    ← 工作區指令 /feedback（收錄回饋與擬定修改方向）
    skills/release/SKILL.md     ← 工作區指令 /release（確認實裝、驗收、更新日誌並發佈）
    skills/playtest/SKILL.md    ← 工作區指令 /playtest（自動試玩、無頭實驗室與 5 站 UI 巡檢）
  tools/
    card-editor.html        ← 本機視覺化卡牌共編網頁（左編輯、右庫、可拖曳調寬）
    layout-sandbox.html     ← 直式 UI 動態佈局沙盒（可即時拖曳調比例與切換商店／狂熱狀態）
    playtest-lab.html       ← 無頭自動試玩與平衡實驗室（模式一多流派／模式二演化／模式三矩陣）
    playtest/               ← 試玩策略設定 archetypes.json、headless-runner.js、bot.js、worker.js、report.js
    serve-editor.ps1        ← 卡牌編輯器本機伺服器（http://localhost:8765/）
    serve-game.ps1          ← 遊戲原型本機靜態伺服器（http://localhost:8766/）
    publish-github.ps1      ← 免裝 git 之增量發佈腳本（自動比對異動並推上 GitHub）
    啟動卡牌編輯器.bat         ← 使用者一鍵啟動編輯器入口
    啟動試玩實驗室.bat         ← 使用者一鍵啟動無頭自動試玩實驗室（http://localhost:8767/）
  reference/                ← 【唯讀／.gitignore 排除】原版參考原始碼，嚴禁修改或上傳公開庫
    README.md
    extracted/
      marble_physics.js     ← 固定步長 1/240s 物理模擬參考
      rush_rules.js         ← 波次、十格分流、高額獎、隱藏獎勵參考
    original/               ← 原始備份（唯讀）
    offline_port/           ← 原版離線試玩封裝（唯讀）
  src/                      ← 原生 ES Modules 遊戲主程式（v0.1.6 原型）
  tests/                    ← 瀏覽器決定性模擬測試（sim.test.html）
```

---

## 3. 不可違反的規範與紅線（Hard Conventions）

### 3.1 基礎用語規則（撰寫規格、文案、UI、卡牌敘述必守）
- **世界觀／物品（名詞、系統、道具、器物）**統一用「**煉金**」：蒸氣龐克煉金、煉金卡、煉金零件、煉金藥水、煉金圖鑑、煉金耗損。
- **動作／反應／結果（動詞、儀式、狀態、轉化產物）**統一用「**鍊成**」：鍊成狂熱、高級鍊成狂熱、卡牌鍊成、死亡鍊成、無效鍊成、鍊成封印、鼓勵鍊成、高純度／完美鍊成。
- **統一稱謂 & 已淘汰詞彙**：
  - 全品類卡牌統稱「**煉金卡**」，細分為「**卡槽煉金卡**」、「**煉金零件**」、「**煉金藥水**」；卡包稱為「**煉金卡包**」、「**零件卡包**」、「**藥水卡包**」。
  - **底部化合槽統一稱謂**：底部計分區統稱「**化合槽**」（淘汰「收集槽」「大格／小格／半格」混稱）；5 個主區為「**五行化合槽**」（大槽：土／金／水／木／火化合槽），分流後的半寬區段同稱「**化合槽**」（小槽／半槽）；狂熱期合併相鄰化合槽之區間稱「**大化合槽**」。
  - **投料彈與貨幣統一稱謂**（淘汰「子彈」「起始彈」「起始彈珠」「彈藥／彈藥替換」「機台內／外賢者之石」「金彈貨幣」）：
    - **投料彈類**：Phase 1 投料階段由發射道發射的基礎投料彈種與替換卡統稱「**投料彈**」（預設品名仍稱「**鉛彈**」，各替換卡保留《打火石》《冰彈》等品名）；進熔爐吐出的金色球稱「**金彈**」；機台內裝填供催化階段釋放的紅色晶球稱「**賢者原石**」；狂熱期釋放球稱「**爐心彈**」。跨階段泛指物理球體與機台類型維持稱「**彈珠**／彈珠台」。
    - **三種貨幣**：金彈落袋後收集之商店貨幣稱「**金幣** (`gold`)」；賢者原石於催化階段落袋轉化之跨關刷新貨幣稱「**賢者之石** (`red_stone_currency`)」；重試回溯貨幣稱「**逆時發條** (`rewind_spring`)」。
  - **禁止使用已淘汰舊稱**：「藍圖／煉金藍圖／藍圖卡包」、「分流改裝」（已定名為《分流鍊成陣》，僅單槽零件《分流隔板》動作敘述可稱改裝）、「黑鐵禁忌機」、「收集槽」、「子彈／起始彈／起始彈珠／彈藥替換」、「機台內／外賢者之石」、「金彈貨幣」。

### 3.2 UI 與資料隱藏邊界
- **卡槽煉金卡前端二分類**：前端 UI 僅顯示 **`機台改造`** 與 **`鍊成陣`** 兩大類；更細分類（常駐硬體、防爆裝置、投料彈替換等）僅作為開發內部欄位，不顯示於前端 UI。
- **隱藏標籤池（`meta.tagPool`）**：僅用於後台「非配方自由鍊成」關聯加權與內部機制判定，**不顯示於前端 UI，亦不作為卡片分類或圖鑑篩選依據**；未經使用者指示勿自動批量幫卡牌貼標籤。
- **底部五行化合槽固定排序**：由左至右對應 5 個五行化合槽（大槽）固定為 **`土(0) / 金(1) / 水(2) / 木(3) / 火(4)`**（含首尾環繞符合「相鄰相生、隔槽相剋」）。
- **直式三段＋垂直一體機台佈局（詳見 [docs/ui_layout.md](docs/ui_layout.md)）**：
  - 主畫面採極簡圖示＋數值呈現、全場統一投料彈（鉛彈／金彈／賢者原石／爐心彈）與三貨幣（金幣／賢者之石／逆時發條）視覺圖示與固定卡牌尺寸，卡牌、干擾與介面欄位統一長按跳出同比例近滿版大說明卡。
  - 頂部 HUD（`62px (+safe-top)`，戰況 ↔ 無連線圓弧地圖）→ 機台頂部狀態條（`24px` ↔ `18px` 輪廓極細條，下方配置純圖示提示區 `3x`/`⏸`/`⏭`）→ 底部貼齊物理檯面（`BOARD_VIEW`）→ 底部整合區（`184px`：五行計數槽 → 基礎分儀表條 → 卡槽 → **三貨幣列**，購買階段貨幣固定底端、遊戲階段跟隨整合區）。
  - 右側同一顆懸浮拉桿鈕在 `P0`（待機）為下拉蓄力發射器（上修 `100%` 力道距離但實體鈕仍可拉到底、超載加強震動、上方通道生長力度條），中離回歸時預拉鎖定於先前力道＋共用機台變暗遮罩；非 `P0` 鎖死為 1:1 跟手滑動鈕（購買切商店／預覽檯面，遊戲上滑暫停模擬看唯讀背包並套用共用變暗遮罩）。
- **四元素指示燈**：盤面四元素狀態以**非線性分段亮度＋瀕熄微閃**呈現，不使用進度條；視覺形式預計**融入彈珠台場景設計**（可為燈條、發光區塊等造型，不限定為單顆燈泡）。
- **消耗卡效期標示**：煉金零件卡面於商店、卡包與背包皆須明確標示 **`[永久]`** 或 **`[臨時]`**（僅限本關）。

### 3.3 技術架構與實作紅線
- **技術棧與執行環境**：Windows 環境、**無 Node**；採用**原生 ES Modules、零打包、無框架**；所有文字／JSON 檔一律以 **UTF-8（無 BOM）** 讀寫。
- **`reference/` 嚴格唯讀**：僅供理解物理、演算法與手感邏輯，新遊戲須於 `src/` 獨立重寫，不可直接沿用原站程式碼或美術資源作公開版本。
- **嚴格分層解耦**：
  - `src/engine/`（固定步長 `1/240s` 純模擬）**不可 import `rules/`，亦不可碰 DOM**；只透過 `world.update(dt) -> events[]` 輸出事件。
  - `render/`、`ui/`、`audio/` 只讀狀態，不改寫規則狀態。
  - 平衡數值集中置於 `src/rules/tuning.js`；卡牌與定價資料直接由 `data/cards.json` 載入。
- **`element_interactions.js` 實作紅線**：`core_rules.md §7.4` 規劃之元素與球種狀態微互動查表模組，**目前僅預留空接口，任何具體微互動規則實作前皆須經人類確認**。
- **卡牌資料共編與 ID／實裝狀態管理**：使用者會透過 `tools/啟動卡牌編輯器.bat` 本機編輯 `data/cards.json`（或搬至另一台電腦編輯再覆蓋回來）。在修改 `data/cards.json` 前，務必先重新讀取最新磁碟版本，避免覆蓋使用者剛存的修改。**卡片 `id` 統一由 Agent 設計與防重複管理**（遇使用者暫填 `tbd` 或重複 ID 時由 Agent 補齊修正）；共編器定案狀態支援 `implemented`（**已實裝**，不可由使用者手動設定，僅由 Agent 成功實裝後標示）與 `implemented_modified`（**已實裝 (經修改)**，使用者修改原屬已實裝之卡牌時自動加註，待 Agent 檢查並同步實裝後再改回 `implemented`）。
- **發射後結果決定性鎖定紅線**：自 `P0 → P1` 放手發射起，關卡結果由鎖定之起始狀態決定，中離再回歸不得刷新結果（僅未來「真實搖台」預留為手動例外）；後續設計與開發若發現任何可能引入不可控或意外重抽的實作缺口，須即時發現並提出。
- **回饋與發佈工作流（工作區指令）**：
  - **`/feedback`**：收錄新一波試玩回饋至 [docs/feedback.md](docs/feedback.md)（標記 `[待確認]` 與預計修改方向），等待使用者確認後才動工。
  - **`/release`**：依已確認項目修改原型 → 執行瀏覽器與 `tests/sim.test.html` 驗收 → 同步歸檔 `docs/feedback.md` 並更新 [CHANGELOG.md](CHANGELOG.md) → 透過 `tools/publish-github.ps1` 增量推送至 GitHub（自動更新 GitHub Pages）。
- **iOS PWA 重新加入主畫面提醒規範**：每次上傳更新版本至 GitHub Pages 時，凡異動涉及 `manifest.json`、`icon.svg` 或 `index.html` 中 PWA meta（`apple-mobile-web-app-*`、`theme-color`、`viewport`）與圖示／啟動設定，**務必於回報時明確提醒使用者在 iPhone 上重新「加入主畫面」**；反之若僅為 JS／CSS／邏輯更新，則明確告知無須重加。

---

## 4. 核心系統速覽（10 秒心智模型）

- **單局結構**：5 大關 × 3 關 = 15 關，排程 **`小・小・中` × 4 ＋ `小・小・尾`**（第 15 關 Ante 5-3 為最終 Boss，需雙軌破防解鎖擊殺）；**每關開始前進入商店**（開局自帶 `20` 金幣 ＋ `1` 顆賢者之石 ＋ `1` 個 `逆時發條` 銀色小齒輪；敗北有剩餘逆時發條時自動消耗退回 `P0` 頭且不回溯狀態）。
- **單關四階段**：
  - `Phase 0 待機`：涵蓋進關前商店整備期與按下進關後拉拉桿前的待發射期，機台狀態徽章統一顯示**待機**；僅此階段允許拖曳卡槽排序（按進關後鎖定商店與背包拆裝，並即時觸發開關事件與《鍊成封印》，被封槽不可動；`P0 → P1` 不播過場動態，放手即寫入 `P1` 開頭鎖定快照）。
  - `Phase 1 投料`：拉桿放手起進入（徽章切為**投料**，**卡槽順序自此刻至本關結算全面鎖定禁拖**）；自動連發 20 顆投料彈（預設鉛彈），進熔爐吐 3 金彈，金彈落槽 `+1 金幣` 且每 10 顆產 1 顆賢者原石（上限 3）。
  - `Phase 2 催化`：釋放賢者原石（尾關**強制全數**額外投入庫存賢者之石，《禁忌賢者石》與《賢者凝視》除外）；**進熔爐消耗消失並開狂熱**（多顆進洞疊高 `high_fever_prob_mult`），**落底計分者轉化為賢者之石 `+1`**。
  - `Phase 3 鍊成狂熱`：釋放爐心彈波次制；採「5 大槽 × 2 半槽（`0..9`）」化合槽模型與獨立風險槽（一般機台 `burst_slot`／終局機台 `scrap_slot`）；復活順序 **① 保險絲即時 → ② 機率復活 → ③ 復活庫存**。全階段（`P1～P3`）滿足過關條件支援 `⏭` 無頭快進（禁忌賢者石生效時僅限 `P3`）。
- **計分公式（嚴格先加後乘・三波乘區結構，採單珠入袋即時累加，詳見 [core_rules.md](core_rules.md) §8.3 與 [docs/motion_and_feedback.md](docs/motion_and_feedback.md) §3）**：
  - `effective_slot_value = (base_slot_value + slot_add[group]) * slot_mult[group] * high_fever_slot_mult`（預先算好並顯示於盤面槽口；Phase 3 覺醒時 `×2` 亮金字）
  - `effective_ball = ((ball_base_raw + ball_flight_add) * ball_mult(kind)) * ball_temp_mult`（靜態顯示值 `(init_base + ball_add) * ball_mult` 預先顯示於第 2 排；飛行中加分同採嚴格先加後乘）
  - `score = score_sign * Math.max(1, Math.round(effective_slot_value * combo_mult * [wave_mult] * effective_ball * machine_mult * final_card_mult))`（`forbidden_stone` 存正數 `5`、末端乘獨立 `score_sign = -1`；Boss 裝甲對稱減傷於光束命中血條時結算；`null_alchemy` 歸零槽優先強制為 `0`）
- **雙層變化**：橫向 6 台「大業」機台（`原質 / 黑化 / 白化 / 黃化 / 紅化 / 終局`）× 縱向 6 層壓力等級（`Tier 1 常壓 ～ Tier 6 超載`，外觀呈現於發射拉桿；Tier 5 引入 `易碎` 邊框與通用基因遺傳 `0% / 50% / 100%`）。

---

## 5. 目前專案進度與待補項目

### 已完成
- [x] 核心規則與系統規格書定案（[core_rules.md](core_rules.md) v15）
- [x] 介面佈局、互動手感與實作防呆規範書定案（[docs/ui_layout.md](docs/ui_layout.md) v1.4）
- [x] 動態演出與多感官回饋規範書定案（[docs/motion_and_feedback.md](docs/motion_and_feedback.md) v1.0）
- [x] 技術架構與 M0～M6 里程碑規劃（[docs/architecture.md](docs/architecture.md) v0.3）
- [x] 本機視覺化卡牌共編工具與本機伺服器（[tools/card-editor.html](tools/card-editor.html)、[tools/啟動卡牌編輯器.bat](tools/啟動卡牌編輯器.bat)）
- [x] 直式 UI 動態佈局沙盒（[tools/layout-sandbox.html](tools/layout-sandbox.html)）
- [x] 初始卡牌庫 Schema v3（[data/cards.json](data/cards.json)：共 **43 張已實裝煉金卡**〔30 張卡槽煉金卡／8 張煉金零件／5 張五行煉金藥水〕、指定配方、隱藏標籤池、五階稀有度與品類獨立固定定價）
- [x] **`v0.1.0` ～ `v0.1.6` 單局 15 關原質機台可玩原型**（`src/` 物理引擎＋雙層搖台預設 `3x`＋規則層＋**全部 9 項中關干擾〔含 `forbidden_sage` 禁忌賢者與 `FB-006` 重構閥門／鏽死三角導流板〕**／7 項 Boss 干擾＋**43 張煉金卡實裝（含多階精煉／配方／自由三模式卡牌鍊成台）**＋**`§3.7` 雙頁商店／背包與 `Tier 1～5` 稀有度分級／結算免費三選一**＋禁忌賢者石紫紅色系完整環境＋Combo 方案 A（P1 不限時／P3 每波重置）＋統一單球產金分裂繼承＋《重鉛彈》物理加重＋無頭試玩實驗室 [tools/playtest-lab.html](tools/playtest-lab.html)＋18 事件鉤子＋iPhone 17 PWA 滿版與音效震動＋`v0.1.6.3`；詳見 [CHANGELOG.md](CHANGELOG.md)）
- [x] 版本日誌（[CHANGELOG.md](CHANGELOG.md)）與公開試玩發佈（GitHub Pages）

### 尚待企劃補完（請與使用者討論後再定案）
- [ ] **白化（Albedo）機台**的正面補償特色
- [ ] **`LR`（紅）終極卡**的嚴苛解鎖條件與卡牌清單
- [ ] **`card_edition`（卡片邊框效果）**其餘對標 `易碎` 之正／負面邊框設計
- [ ] 更多卡槽煉金卡（特別是「條件觸發—分數結算」子類）、進階煉金藥水、指定合成配方與隱藏標籤貼標
- [ ] 無盡模式（Ante 6+）關卡排程規則、終局機台 `furnace_pool` 長波收斂實測調參

### 下一階段開發項目
- [ ] 實裝卡槽煉金卡、煉金零件、煉金藥水效果與完整商店／背包／卡牌鍊成台
- [ ] 實裝其餘機台塗裝（黑化／白化／黃化／紅化／終局）與 Tier 2～6 壓力等級
