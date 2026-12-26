---
name: release
description: >-
  Use when the user confirms items in docs/feedback.md and asks to implement the fixes,
  verify the Pachinchemy prototype, update CHANGELOG.md and docs/feedback.md, and publish to GitHub Pages.
---

# Pachinchemy 確認修改、驗收與發佈 (`/release`)

當使用者已確認 `docs/feedback.md` 的待修改方向並要求落地實作與更新至 GitHub 時，依序完成以下完整發佈閉環。

## 硬性紅線（實作前必核）
- `reference/` 嚴格唯讀，且嚴禁上傳至 GitHub。
- `src/engine/` 不可 import `src/rules/` 或碰 DOM；`src/rules/element_interactions.js` 維持空接口。
- 寫入文字／JSON 一律 UTF-8（無 BOM）；修改 `data/cards.json` 前必先重讀磁碟最新版。
- 用語統一：「煉金」（名詞／道具）、「鍊成」（動詞／狀態）、「化合槽／五行化合槽／槽分」、「檯面」。
- **四碼版本號規則（自 `v0.1.5` 起）**：格式為 **`vX.Y.Z.N`**（前三碼為里程碑版本，第四碼 `.N` 為 GitHub 上傳序號；首發 `.0`，後續每次追加推送遞增 `.1`、`.2`…）。`☰ 選單 / 原型除錯` 標題後方需同步顯示該版本號常數。
- **iPhone PWA 重新加入主畫面提醒**：每次發佈必檢查本次異動是否涉及 `manifest.json`、`icon.svg` 或 `index.html` 內 `<meta name="apple-mobile-web-app-*">`／`<meta name="theme-color">`／`<meta name="viewport">`／圖示與啟動設定。

## 執行步驟

1. **對齊已確認清單**：
   - 讀取 `docs/feedback.md`，鎖定本波標記為 `[已確認]`（或使用者剛批准）的所有 `FB-xxx` 項目。
   - 若部分項目涉及規格變更，一併同步更新 `core_rules.md` 或 `docs/ui_layout.md`。

2. **實作原型修改與測試**：
   - 依規劃修改 `src/`、`index.html`、`tests/sim.test.html`（若為新機制或修 Bug，於 `tests/sim.test.html` 補上對應回歸測試）。
   - 啟動本機伺服器 `powershell -ExecutionPolicy Bypass -File tools\serve-game.ps1 -Port 8766 -NoBrowser`（背景 daemon）。
   - 透過 `browser` subagent 驗證：
     - `http://localhost:8766/tests/sim.test.html` 全數 **PASS** 且 Console 零錯誤。
     - `http://localhost:8766/` 實際驗證本波修改的互動與畫面表現，確認零 Console／Runtime 錯誤。
   - 驗證完畢後關閉背景伺服器任務。

3. **更新回饋表與版本日誌**：
   - 更新 `docs/feedback.md`：將本波已完成條目標記為 `[已實裝 vX.Y.Z.N]` 並歸檔至「已歸檔波次」，建立下一波空白預備區。
   - 更新 `CHANGELOG.md`：在頂端新增 `## [vX.Y.Z] — YYYY-MM-DD` 條目（或於當前版本補記 `vX.Y.Z.N`），簡明對應本次完成之 `FB-xxx` 變更內容。
   - 同步更新選單內顯示之版本號常數為本次目標 `vX.Y.Z.N`（首發 `.0`，後續追加推送 `.N + 1`）。
   - 若有結構性進度變化，同步更新 `README.md` §5。

4. **推送至 GitHub（自動更新 GitHub Pages）**：
   - 先試跑確認變更清單：
     ```powershell
     powershell -ExecutionPolicy Bypass -File tools\publish-github.ps1 -DryRun
     ```
   - 確認不含 `reference/` 且異動檔案正確後，執行正式發佈（帶版本標籤）：
     ```powershell
     powershell -ExecutionPolicy Bypass -File tools\publish-github.ps1 -Message "release: vX.Y.Z <簡述>" -Tag "vX.Y.Z"
     ```
   - **iOS PWA 重加檢核**：回報結果時必明確標註「本次是否需要在 iPhone 上刪除並重新『加入主畫面』」——若異動含 `manifest.json`、`icon.svg` 或 `index.html` 中 PWA meta／圖示設定，**務必明確提醒使用者重加**；若僅為 JS／CSS／邏輯或 `index.html` 內文調整，則告知無須重加（待 GitHub Pages 部署完成重開即可）。
   - 回報 Commit SHA、更新項目摘要、以及線上試玩網址 `https://blackey3652.github.io/Pachinchemy/`。
