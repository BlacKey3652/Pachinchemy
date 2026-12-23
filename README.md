# Pachinchemy — 專案總覽與 Agent 快速上手指南

**Pachinchemy** 是一款以「蒸氣龐克煉金（Steampunk Alchemy）」為主題的**手機直式優先（9:16 Portrait）Roguelike 彈珠台網頁遊戲**。核心玩法結合《黑洞沼澤 RUSH》類小鋼珠物理盤面與肉鴿卡牌構築（雙池賢者之石經濟、兩卡手動卡牌鍊成、六大「大業」機台塗裝、Tier 1～6 壓力階梯）。

本文件旨在讓**新加入的 AI Agent 或協作者**在數分鐘內完整掌握專案結構、單一資料源（SSOT）、硬性規範與目前進度。

---

## 1. 新 Agent 必讀順序（Single Sources of Truth）

開始任何設計討論、資料編輯或程式實作前，請依序閱讀以下文件：

1. **[core_rules.md](core_rules.md)（現為 v13）**
   - 遊戲的**核心機制、物理接口、資料模型、計分公式與互動優先序**（純規則為主）。
   - 原則：只定義通用規則與系統邏輯，**不寫死個別卡牌數值**。
2. **[docs/ui_layout.md](docs/ui_layout.md)（現為 v1.2）**
   - 手機直式介面佈局、基準比例（`402 × 815` / iPhone 17 PWA Standalone `402 × 874`）、統一圖示對齊、動態轉場、拉桿手感與**實作防呆紅線**的唯一資料源；搭配互動驗證頁 [tools/layout-sandbox.html](tools/layout-sandbox.html)。
3. **[data/cards.json](data/cards.json)（Schema v3）**
   - 全品類卡牌、五階稀有度與品類獨立價格梯度、六大機台抽池權重（`cabinetWeights`）、隱藏標籤池（`tagPool`）與指定配方（`recipes`）的**唯一資料源**。
   - 單張卡牌專屬的特殊互動規則與邊界案例，統一記錄於該卡的 `notes`（設計備註）。
4. **[docs/architecture.md](docs/architecture.md)**
   - `src/` 模組分層、事件鉤子資料流、`scoreBall()` 純函式計分管線與 M0～M6 開發里程碑。
5. **[reference/README.md](reference/README.md)**（及 `reference/extracted/`）
   - 原版參考小鋼珠遊戲的**唯讀範本**（`marble_physics.js` 固定步長物理引擎、`rush_rules.js` 波次賠率與十格分流邏輯）。
6. **[CHANGELOG.md](CHANGELOG.md)** & **[docs/feedback.md](docs/feedback.md)**
   - 語意化版本變更紀錄（目前為 **`v0.1.1`**）與對應之待修改試玩回饋表（先列回饋與預計修改方向，確認後再一併修改並發佈）。

---

## 2. 目錄結構

```text
Pachinchemy/
  README.md                 ← 本指南（新 Agent 入口）
  CHANGELOG.md              ← 開發版本日誌（語意化版本紀錄）
  core_rules.md             ← 核心規則與系統架構規格書（v13，純規則為主）
  index.html                ← 遊戲原型主入口頁（GitHub Pages 直接載入）
  啟動遊戲.bat               ← 本機一鍵啟動遊戲原型（http://localhost:8766/）
  data/
    cards.json              ← 單一卡牌／消耗品／定價／配方／標籤池資料源
    cards.json.bak          ← 編輯器每次儲存自動產生的備份（.gitignore 排除）
  docs/
    ui_layout.md            ← 介面佈局、互動手感與實作防呆規範書（v1.2）
    architecture.md         ← 程式架構設計與里程碑規劃
    feedback.md             ← 待修改試玩回饋與排程追蹤（對應 CHANGELOG.md）
  .agents/skills/
    feedback/SKILL.md       ← 工作區指令 /feedback（收錄回饋與擬定修改方向）
    release/SKILL.md        ← 工作區指令 /release（確認實裝、驗收、更新日誌並發佈）
  tools/
    card-editor.html        ← 本機視覺化卡牌共編網頁（左編輯、右庫、可拖曳調寬）
    layout-sandbox.html     ← 直式 UI 動態佈局沙盒（可即時拖曳調比例與切換商店／狂熱狀態）
    serve-editor.ps1        ← 卡牌編輯器本機伺服器（http://localhost:8765/）
    serve-game.ps1          ← 遊戲原型本機靜態伺服器（http://localhost:8766/）
    publish-github.ps1      ← 免裝 git 之增量發佈腳本（自動比對異動並推上 GitHub）
    啟動卡牌編輯器.bat       ← 使用者一鍵啟動編輯器入口
  reference/                ← 【唯讀／.gitignore 排除】原版參考原始碼，嚴禁修改或上傳公開庫
    README.md
    extracted/
      marble_physics.js     ← 固定步長 1/240s 物理模擬參考
      rush_rules.js         ← 波次、十格分流、高額獎、隱藏獎勵參考
    original/               ← 原始備份（唯讀）
    offline_port/           ← 原版離線試玩封裝（唯讀）
  src/                      ← 原生 ES Modules 遊戲主程式（v0.1.0 原型）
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
  - **禁止使用已淘汰舊稱**：「藍圖／煉金藍圖／藍圖卡包」、「分流改裝」（已定名為《分流鍊成陣》，僅單槽零件《分流隔板》動作敘述可稱改裝）、「黑鐵禁忌機」、「收集槽」。

### 3.2 UI 與資料隱藏邊界
- **卡槽煉金卡前端二分類**：前端 UI 僅顯示 **`機台改造`** 與 **`鍊成陣`** 兩大類；更細分類（常駐硬體、防爆裝置、彈藥替換等）僅作為開發內部欄位，不顯示於前端 UI。
- **隱藏標籤池（`meta.tagPool`）**：僅用於後台「非配方自由鍊成」關聯加權與內部機制判定，**不顯示於前端 UI，亦不作為卡片分類或圖鑑篩選依據**；未經使用者指示勿自動批量幫卡牌貼標籤。
- **底部五行化合槽固定排序**：由左至右對應 5 個五行化合槽（大槽）固定為 **`土(0) / 金(1) / 水(2) / 木(3) / 火(4)`**（含首尾環繞符合「相鄰相生、隔槽相剋」）。
- **直式三段＋垂直一體機台佈局（詳見 [docs/ui_layout.md](docs/ui_layout.md)）**：
  - 主畫面採極簡圖示＋數值呈現、全場統一金彈／賢者之石／爐心彈視覺圖示與固定卡牌尺寸，卡牌與干擾統一長按跳出同比例近滿版大說明卡。
  - 頂部 HUD（`62px (+safe-top)`，戰況 ↔ 無連線圓弧地圖）→ 機台頂部狀態條（`24px` ↔ `18px` 輪廓極細條）→ 底部貼齊物理檯面（`BOARD_VIEW`）→ 底部整合區（`184px`：五行計數槽 → 基礎分儀表條 → 卡槽 → 雙貨幣列，**購買階段貨幣固定底端、遊戲階段跟隨整合區**）。
  - 右側同一顆懸浮拉桿鈕在 `P0`（待機）為下拉蓄力發射器（上修 `100%` 力道距離但實體鈕仍可拉到底、超載加強震動、上方通道生長力度條），非 `P0` 鎖死為 1:1 跟手滑動鈕（購買切商店／預覽檯面，遊戲上滑暫停模擬看唯讀背包）。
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
- **卡牌資料共編防衝突**：使用者會透過 `tools/啟動卡牌編輯器.bat` 本機編輯 `data/cards.json`（或搬至另一台電腦編輯再覆蓋回來）。在修改 `data/cards.json` 前，務必先重新讀取最新磁碟版本，避免覆蓋使用者剛存的修改。
- **回饋與發佈工作流（工作區指令）**：
  - **`/feedback`**：收錄新一波試玩回饋至 [docs/feedback.md](docs/feedback.md)（標記 `[待確認]` 與預計修改方向），等待使用者確認後才動工。
  - **`/release`**：依已確認項目修改原型 → 執行瀏覽器與 `tests/sim.test.html` 驗收 → 同步歸檔 `docs/feedback.md` 並更新 [CHANGELOG.md](CHANGELOG.md) → 透過 `tools/publish-github.ps1` 增量推送至 GitHub（自動更新 GitHub Pages）。
- **iOS PWA 重新加入主畫面提醒規範**：每次上傳更新版本至 GitHub Pages 時，凡異動涉及 `manifest.json`、`icon.svg` 或 `index.html` 中 PWA meta（`apple-mobile-web-app-*`、`theme-color`、`viewport`）與圖示／啟動設定，**務必於回報時明確提醒使用者在 iPhone 上重新「加入主畫面」**；反之若僅為 JS／CSS／邏輯更新，則明確告知無須重加。

---

## 4. 核心系統速覽（10 秒心智模型）

- **單局結構**：5 大關 × 3 關 = 15 關，排程 **`小・小・中` × 4 ＋ `小・小・尾`**（第 15 關 Ante 5-3 為最終 Boss，需進狂熱破防）；**每關開始前進入商店**（開局自帶 `20` 金彈 ＋ `1` 顆機台外賢者之石）。
- **單關四階段**：
  - `Phase 0 待機`：涵蓋進關前商店整備期與按下進關後拉拉桿前的待機期（進關即觸發開關事件與干擾，鎖定商店與背包拆裝，僅允許卡槽排序；`P0 → P1` 不播過場動態）。
  - `Phase 1 投料`：下拉拉桿蓄力放手自動連發 20 顆鉛彈；進熔爐吐 3 金彈，金彈落槽 `+1 gold` 且每 10 顆產 1 顆機台內賢者之石（上限 3）。
  - `Phase 2 催化`：釋放機台內賢者之石（尾關可梭哈機台外庫存）；**進熔爐消耗消失並開狂熱**（多顆進洞疊高 `high_fever_prob_mult`），**落底計分者轉化為機台外賢者之石貨幣 `+1`**。
  - `Phase 3 鍊成狂熱`：釋放爐心彈波次制；採「5 大槽 × 2 半槽（`0..9`）」化合槽模型與獨立風險槽（一般機台 `burst_slot`／終局機台 `scrap_slot`）；復活順序 **① 保險絲即時 → ② 機率復活 → ③ 復活庫存**。
- **計分公式（無整關 Base × Mult，採單珠入袋即時累加）**：
  - `effective_slot_value = (base_slot_value + slot_potion_bonus[group]) * high_fever_slot_mult`（Phase 3 覺醒時 `×2` 並亮金字）
  - `score = Math.max(1, Math.round(ball_base * effective_slot_value * combo_mult * [wave_mult] * machine_mult * ball_temp_mult))`（`null_alchemy` 歸零槽與 `forbidden_stone` 負分例外）
- **雙層變化**：橫向 6 台「大業」機台（`原質 / 黑化 / 白化 / 黃化 / 紅化 / 終局`）× 縱向 6 層壓力等級（`Tier 1 常壓 ～ Tier 6 超載`，外觀呈現於發射拉桿；Tier 5 引入 `易碎` 邊框與通用基因遺傳 `0% / 50% / 100%`）。

---

## 5. 目前專案進度與待補項目

### 已完成
- [x] 核心規則與系統規格書定案（[core_rules.md](core_rules.md) v13）
- [x] 介面佈局、互動手感與實作防呆規範書定案（[docs/ui_layout.md](docs/ui_layout.md) v1.2）
- [x] 技術架構草案與 M0～M6 里程碑規劃（[docs/architecture.md](docs/architecture.md)）
- [x] 本機視覺化卡牌共編工具與本機伺服器（[tools/card-editor.html](tools/card-editor.html)、[tools/啟動卡牌編輯器.bat](tools/啟動卡牌編輯器.bat)）
- [x] 直式 UI 動態佈局沙盒（[tools/layout-sandbox.html](tools/layout-sandbox.html)）
- [x] 初始卡牌庫 Schema v3（[data/cards.json](data/cards.json)：23 張卡槽煉金卡、8 張煉金零件、5 張五行煉金藥水、1 條指定配方、22 個隱藏標籤、五階稀有度與品類獨立固定定價）
- [x] **`v0.1.0` ～ `v0.1.1` 單局 15 關原質機台可玩原型**（`src/` 物理引擎＋規則層＋8 中關／7 Boss 干擾＋18 事件鉤子骨架＋iPhone 17 PWA 滿版與音效震動＋兩層級過場＋Boss 數字發射分級動畫＋Phase 0 待機；詳見 [CHANGELOG.md](CHANGELOG.md)）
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
