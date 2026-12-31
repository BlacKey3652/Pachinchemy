---
name: playtest
description: >-
  Use when the user asks to run automated playtesting, balance checks, bug hunting,
  or UI smoke testing on Pachinchemy. Combines sim.test.html regression, headless Mode 1
  playtest-lab.html batch runs (no screenshots), and a compact 5-checkpoint UI check
  via ?autotest=1. Outputs a categorized feedback draft without modifying src/.
---

# Pachinchemy 自動試玩與回饋流程 (`/playtest`)

兼顧**測試深度**與**低點數消耗**的四階段流程：將大量物理、卡牌組合與 15 關數值模擬留在無頭瀏覽器引擎中完成，右側瀏覽器代理只在最後關鍵 UI 檢查站拍少量截圖。**未經使用者確認前，不直接修改 `src/`。**

## 常用省點數工作流

1. **日常 0 點數本機跑量**：使用者雙擊 `tools/啟動試玩實驗室.bat` 打開 `http://localhost:8767/tools/playtest-lab.html`，自行跑 50～200 局後點「複製 AI 摘要 (Markdown)」貼給 Agent 分析。
2. **AI 當總教練（更新流派）**：每次在 `data/cards.json` 新增一批已實裝煉金卡後，請 Agent 讀取新卡池並更新 `tools/playtest/archetypes.json` 的流派權重與 `conflictPairs`（`lookahead_sim` 前瞻試跑流則會自動適應新卡）。
3. **發版前完整 `/playtest`**：依下方 4 階段自動跑完回歸＋無頭試玩＋5 站 UI 巡檢。

## 完整執行步驟（4 階段）

### 階段 0｜啟動本機環境
- 背景啟動（`IsDaemon: true`）：
  ```powershell
  powershell -ExecutionPolicy Bypass -File tools\serve-game.ps1 -Port 8766 -NoBrowser
  ```
- 確認 `src/rules/tuning.js` 的 `APP_VERSION` 與 `data/cards.json` 已實裝卡池數量。

### 階段 1｜底層回歸＋模式一無頭大量試玩（**不截圖，極低消耗**）
委派 `browser` subagent（`Model: "flash"`）：
1. 開啟 `http://localhost:8766/tests/sim.test.html`：等待 `document.body.dataset.testStatus` 變為 `PASS` 或 `FAIL`，檢查 Console 零錯誤。
2. 開啟 `http://localhost:8766/tools/playtest-lab.html?mode=archetypes&runs=5&autorun=1`：
   - 等待 `document.body.dataset.playtestStatus` 變為 `DONE`（或 `ERROR`）。
   - 直接讀取 `#aiSummaryJson` 的完整文字內容回報，**不需要截圖**。
3. 開啟 `http://localhost:8766/tools/playtest-lab.html?mode=oracles&autorun=1`：
   - 執行 4 類通用未知 Bug 探針（Oracle #1 常駐守恆／邊界／狀態機／封印漏觸發、Oracle #2 決定性／Skip／快照重播雙跑、Oracle #3 空槽死卡／精煉單調性／封印穿透對照、Oracle #4 商店／背包／鍊成／零件 Fuzzer）。
   - 等待 `document.body.dataset.playtestStatus` 變為 `DONE`（或 `ERROR`），直接讀取 `#aiSummaryJson` 回報，**不需要截圖**。

### 階段 2｜真實 UI「5 站精簡冒煙＋同步巡檢」（最多 5 張截圖）
在同一或新瀏覽器分頁開啟 `http://localhost:8766/?autotest=1`（建議視窗 `402×815` 直式比例），全程收集 Console / Runtime Error：
1. **商店＆背包＆拖曳站（Ante 1-1 購買期）**：確認貨架正常、執行 `window.__PACHINCHEMY_TEST__.getUiSyncCheck()` 須為 `ok: true`；雙點買卡／開卡包／切商店↔背包／長按開大說明卡。
2. **卡牌鍊成＆零件安裝站**：透過 `☰` 除錯加卡測同階精煉或配方（如《炎彈》＋《冰彈》→《蒸氣彈》），確認狀態同步。
3. **進關發射＆遊玩切頁＆結算站**：按進關 → 拉桿發射 → 切 `3×` → 檢查遊玩唯讀背包 → 達標按 Skip → 進下一關商店確認貨架自動刷新與金幣入帳。
4. **特殊環境抽檢站**：透過 `☰` 除錯直跳含 `forbidden_sage` 的中關，以及 Ante 5-3 Boss 關，檢查紫紅視覺、Boss 裝甲／鎖血條與無報錯。
5. **異常重現站（選配）**：僅當階段 1 出現 `CRITICAL` 異常時，才針對該 `seed` 與條件進行實機複驗。

### 階段 3｜彙整報告並停手等待確認
- 關閉背景 `serve-game.ps1` 任務。
- 依三級整理輸出報告：
  - 🔴 **確定 Bug / 物理與規則異常**（附 `seed`、流派、關卡與重現組合）
  - 🟠 **15 關數值平衡與流派診斷**（卡關斷崖、過易關卡、零／低觸發煉金卡、干擾異常）
  - 🟡 **UI / 版面 / 狀態同步問題**（附 `getUiSyncCheck()` 結果與異常畫面說明）
- 詢問使用者要將哪些條目交給 `/feedback` 收錄至 `docs/feedback.md`。

## 補充：AI 親自文字實玩 1 局 15 關（選配）
`tools/playtest-lab.html` 載入後會掛載 `window.createInteractivePlaytest(seed)`，提供純文字回合制 API（`getStateText()`、`buyOffer`、`buyPack`、`pickPackChoice`、`doAlchemy`、`launchStage`、`pickSettlementReward` 等），可讓 AI 不靠截圖、僅用 15 次文字決策親自打完一局體驗構築流暢度。
