---
description: 裝備卡槽、數值加成與關卡狀態的介面即時更新鐵則（Live UI State Sync Invariant），新增或修改任何卡牌效果、商店／干擾操作、除錯項或頂底狀態介面時必讀。
---

# 狀態介面即時更新鐵則（Live UI State Sync Invariant）

凡任何會改變**裝備卡槽、基礎分、倍率、五行槽加成、原石上限、禁忌賢者石狀態或當前關卡干擾**的操作，必須在**同一回合內即時同步規則狀態與所有可見介面**，嚴禁「等進關／等下次重繪才更新」：

## 1. 必同步的規則層狀態
- **裝備／卸下／互換／賣出／鍊成台進出／購買直裝**：一律立即呼叫 `stage?.refreshP0Cards?.()` 並觸發 `syncUI()`。
- **基礎分異動（尤其 `red_stone`）**：必須同步更新 `params.base.forbidden_stone`（`= TUNING.BASE_SCORES.forbidden_stone + (run.baseScoreBonus.red_stone || 0)`），使裝備《禁忌賢者石》期間第 2 排與浮動跳字同步更新（`-5 → -6`，跳字顯示 `-1`）。
- **購買階段尚未進關前**：`computeCardDerived()`、`getForbiddenStoneCount(null, -1)`、`getEffectiveStoneCap(null, -1)` 與 `dock.update()` fallback 一律以 `effectiveSealedIdx = -1` 計算，避免尚未進關就遭 `sealed_slot` 靜默屏蔽卡槽效果。
- **刷新關卡干擾（`onRerollHazard`）**：改寫 `stageDef.modifier` 後必須立即 `buildStageInstance()`（再 `hud.rebuild()` → `shopView.render()` → `syncUI()`），確保 `forbidden_sage`、`alchemy_loss`、`sage_gaze`、`sealed_slot`、`reduced_ration` 等立即反映。

## 2. 必同步的可見介面層
- **頂部狀態條（`#boardStatusBar`）**：需求金彈條、原石袋／極細條（`cap > 3` 顯示 `Icon + 1/5`；禁忌賢者石置中紫紅無空心點）。
- **底部第 1 排（`#rowElements`）**：五行化合槽加成即時更新；拖動五行藥水時對應槽位底部呼吸微亮提示。
- **底部第 2 排（`#rowGauge`）**：投料彈／賢者原石（或禁忌賢者石 `-5/-6`）／爐心彈／機台倍率統一透過 `getShownBallBase()` 與 `formatMachineMult()` 即時呈現。
- **底部第 3 排（`#rowCards`）**：卡槽右上 `.sc-scale-badge` 就地更新並同步跳動浮字（避免整排重建切斷動畫）。
- **開啟中之大說明卡**：透過 `liveSubBuilder`／`liveArtBuilder` 與 `overlays.refreshLiveInspect()` 同步更新。

## 3. 驗證要求
- 新增會影響狀態欄或卡槽顯示之卡牌／干擾／除錯功能時，須在 `tests/sim.test.html` 補上對應之即時同步回歸測試（參照 Test 26 與 Test 30）。
