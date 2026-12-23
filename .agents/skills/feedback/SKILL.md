---
name: feedback
description: >-
  Use when the user submits playtest feedback, bug reports, or change requests for Pachinchemy.
  Logs each item into docs/feedback.md mapped to the next CHANGELOG.md version with proposed fix directions,
  and pauses for user confirmation before editing src/.
---

# Pachinchemy 回饋收錄與修改規劃 (`/feedback`)

當使用者提供一波試玩回饋或待修清單時，依以下流程整理，**未經使用者確認前不直接修改 `src/` 程式碼**。

## 執行步驟

1. **讀取現況**：
   - 讀取 `docs/feedback.md` 確認目前最後一個編號（`FB-xxx`）與目標版本。
   - 讀取 `CHANGELOG.md` 確認目前最新版本號（據此推算下一目標版本，如 `v0.1.0` → `v0.1.1`）。
   - 依回饋涉及的範圍，先檢視相關規格（`core_rules.md`、`docs/ui_layout.md`）與實際程式碼（`src/`），確認現狀與根因。

2. **寫入 `docs/feedback.md`**：
   - 將使用者回饋逐條編號（`FB-001`、`FB-002`...），歸類為 `物理 / 規則 / UI / 手勢 / 音效 / 效能 / 除錯`。
   - 為每條回饋撰寫具體、可執行的**預計修改方向**與**預計影響檔案**，狀態標記為 `[待確認]`。
   - 若回饋內容涉及規則變更（`core_rules.md` 或 `docs/ui_layout.md`）或有歧義，明確在該條目下方標註需確認之疑問。
   - 嚴守專案用語規範（「煉金」名詞／「鍊成」動詞狀態／「化合槽、五行化合槽、槽分」，禁用已淘汰詞彙）與 UTF-8 無 BOM 編碼。

3. **回覆使用者確認**：
   - 簡潔列出本波收錄之條目編號、預計修改方向與需要拍板的疑問。
   - 等待使用者回覆確認（例如「全部照做」或「FB-002 改為…」）；確認後再執行 `/release`（或依使用者指示開始實作）。
