# Pachinchemy — 待修改回饋與排程追蹤

本文件與 [CHANGELOG.md](../CHANGELOG.md) 一對一版本對應，用於記錄每一波實機試玩回饋、擬定**預計修改方向**，經人工確認後才一併實作並發佈新版本。

## 狀態定義
- **`[待確認]`**：已收錄回饋與預計修改方向，待使用者確認或調整。
- **`[已確認]`**：修改方向已定案，準備一併實作。
- **`[已實裝 vX.Y.Z]`**：已完成修改、通過測試並同步記錄於 `CHANGELOG.md`。
- **`[暫緩]`** / **`[不調整]`**：暫不納入本版或維持現狀。

---

## 待處理波次（目標版本：`v0.1.2`｜針對 `v0.1.1` 實機試玩回饋）

| 編號 | 類別 | 回饋現象／需求 | 預計修改方向 | 預計影響檔案 | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **FB-006** | 物理 / 干擾 | 中關干擾「閥門鏽死 (`rusty_valve`)」生效時，閥門口碰撞行為異常（因閥門永不打開，固定不動的 `valve.figure` 與旁邊 `right-guide` 弧形導軌形成死角夾縫，可能造成卡球或異常連彈；且目前僅鉛彈／金彈撞閥門，賢者之石／爐心彈會穿過）。 | 1. 檢視並調整 `rusty_valve` 時的閥門幾何或防卡保護（參考原版 `collideGhostGuard` 機制：當球在鏽死閥門與右側導軌夾縫停滯超過極短時間如 `0.1s` 時自動微推滑出，或於鏽死狀態改為平滑封口擋板防凹槽卡球）。<br>2. 確認 `rusty_valve` 時閥門是否阻擋所有球種或僅阻擋投料球，並於 `tests/sim.test.html` 補上鏽死閥門百球無卡死回歸測試。 | `src/engine/world.js`<br>`src/cabinets/classic.js`<br>`tests/sim.test.html` | `[待確認]` |

---

## 已歸檔波次（對應 CHANGELOG.md）

### 波次 1：實裝於 [`v0.1.1`](../CHANGELOG.md#v011--2026-12-23)（2026-12-23｜iPhone 17 PWA 實機滿版與手感調校）

> 基準機型：**iPhone 17（`402 × 874` PWA Standalone）**，一般手機瀏覽器維持自適應等比保底。

| 編號 | 類別 | 回饋現象／需求 | 實作摘要 | 狀態 |
| :--- | :--- | :--- | :--- | :---: |
| **FB-001** | UI / PWA | iPhone 17 加入主畫面頂部動態島出現黑條；希望延伸底色或 Boss Phase 3 橫幅底圖至頂部區域，介面資訊維持原位。 | 新增 `manifest.json`、`icon.svg` 與 iOS `black-translucent` meta；將 `--safe-top` 併入 `.top-hud` 高度，底色與 `.boss-banner-bg` `inset: 0` 延伸至動態島，所有資訊鎖定於 `.hud-inner`。 | `[已實裝 v0.1.1]` |
| **FB-002** | UI | 加入主畫面底部留有約 `59px` 黑色空隙斷層，且 `T1` 拉桿拉到底被邊界裁切。 | 抓出 iOS PWA `black-translucent` 下 `100dvh` 會扣除動態島 `59px` 的 WebKit 特性：Standalone 模式改用 `100vh / 100lvh`（搭配 JS `.is-standalone` 偵測）吃滿整個 `874px` 螢幕，底部僅留緊湊 `~13px` 小白條緩衝；同步修正 `launch-control.js` 拉桿最大行程防底緣裁切。 | `[已實裝 v0.1.1]` |
| **FB-003** | UI / 盤面比例 | 優先呈現大機台盤面並左右貼滿、避免頂部儲槽被狀態條切到。 | 恢復 `playfield-wrap` 與 `board-status-bar` 零重疊（儲槽完整露出），搭配 `BOARD_VIEW`（`378×538`）與完整 `874px` 高度及緊湊底欄（`~185px`），優先呈現大盤面且左右貼齊。 | `[已實裝 v0.1.1]` |
| **FB-004** | UI | 預覽盤面提示條遮蓋底部化合槽數字。 | 將 `.target-banner` 上移至 `bottom: 78px`，避開底部化合槽與分隔柱。 | `[已實裝 v0.1.1]` |
| **FB-005** | 手感 / 震動與音量 | 實作手機震動回饋（iPhone 17 相容）並加大過小的合成音效音量。 | 1. [synth.js](../src/audio/synth.js) 加入 `DynamicsCompressorNode` 與 `3.5×` 主增益放大器，音量顯著加大且不破音。<br>2. [haptics.js](../src/ui/haptics.js) 修正 iOS 原生 `<input type="checkbox" switch>` 改置於視窗內非零透明度（`opacity: 0.001`）避免被 WebKit 靜音略過，並於 `☰` 選單加入震動開關與原生 `⚡ 測試震動` 驗證鈕。 | `[已實裝 v0.1.1]` |
