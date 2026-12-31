---
description: Pachinchemy 演出動態三層級規範（大動態 major / 小橫幅 small / 微型文字提示 toast），新增或修改遊戲事件演出、過場橫幅、文字提示與 Skip 行為時必讀。
---

# 演出動態三層級規範（Presentation Tiers）

本專案所有檯面與階段文字／過場演出採**三層級系統**（完整動態演出、落槽三波跳乘、字級曲線與音效／震動規範見唯一資料源 [docs/motion_and_feedback.md](../../docs/motion_and_feedback.md) v1.0；過場橫幅實作於 `src/ui/overlays.js` `enqueueBanner()`，微型提示實作於 `src/main.js` `showToast()` 與 `src/ui/status-bar.js` `triggerBossExtraFlash()`）：

## 1. 第一層級：大動態（`tier: 'major'`）
- **行為**：附微暗背板（scrim），播放期間**立即暫停背景物理模擬**（連動 `pausedByCutIn = true`；若當下正播放 `small` 橫幅則直接搶佔讓位），`--banner-ms` 掛載於外層 `.stage-banner-wrap` 讓背板與橫幅 100% 同頻，採佇列依序播放。**波尾關鍵演出（`deathAlchemyTrigger`、`waveRevived`）採 `holdFull: true`，必須播完才切換下一波槽表與發射**；一般過場預設於 `84%` 退場淡出起點解除暫停。**所有大／小動態橫幅一律僅顯示單行大字標題（不顯示下方小字）**。預設時長 **`2200ms`**（高級狂熱 **`2500ms`**），並支援**按住檯面 `3×` 加速**（Web Animations `playbackRate` 同步加速）。
- **現有歸類**：
  - 進入催化階段（`P2`）
  - 進入鍊成狂熱（`P3`）
  - 高級鍊成狂熱覺醒（`high_fever`）
  - Boss 破甲／鎖血解除（`boss_break`）
  - 卡牌與復活觸發：**波次結束復活揭曉**（統一於整波落定後播 1 次：`保險絲復活`、`死亡鍊成・復活`、未來機率復活卡等；保險絲於波次中途即時耗損改歸第三層級 `toast`）、**分流鍊成陣**全盤分流（`splitArrayTrigger`）、**黃金鍊成陣**（`goldenArrayTrigger`）、**大化合槽**生成（`compoundChamberTrigger`）、**死亡鍊成**獲得復活庫存（`deathAlchemyTrigger`）、**完美鍊成**（`perfectAlchemyBonus`）

## 2. 第二層級：小橫幅（`tier: 'small'`）
- **行為**：精簡條狀橫幅，**僅顯示單行大字標題（無下方小字）**、**不暫停背景物理模擬**，採佇列依序播放，不中斷物理推演節奏（若遇 `major` 進隊立即讓位）；預設時長 `1200ms`，並同樣支援**按住檯面 `3×` 加速**。
- **現有歸類**：
  - 元素共鳴觸發（`resonance`）
  - 命中爆爐口（`burst`）
  - 幸運之石發動（`luckyStoneTrigger`）
  - 高純度鍊成（`highPurityBonus`）

## 3. 第三層級：微型文字提示（`toast` / 狀態快閃）
- **行為**：輕量單行文字膠囊或局部狀態快閃，**不暫停背景物理模擬、不進橫幅佇列阻斷其他演出**；`.toast` 統一錨定於檯面下方略高於化合槽隔板處（邏輯 `y ≈ 434`），預設 `~1.8s` 自動淡出且新訊息可直接覆蓋舊訊息。
- **現有歸類**：
  - **遊戲中事件快報（`showToast`）**：
    - `蒸氣閥門開啟！`（`valveOpen`）
    - `賢者原石 +N`（`stoneProduced`）
    - `賢者之石 +1`（`currencyStoneGained`）
    - `以 X% 力道發射！`（`onFire`）
    - `保險絲損耗／已燒毀`（波次中途踩爆爐口即時耗損保險絲，搭配卡槽彈跳／燒毀消失＋音效紅閃；復活原因統一延至波次結束以 `major` 大動態揭曉）
    - `沒有可用的逆時發條`（操作受阻提示）
  - **狀態條局部快閃（`triggerBossExtraFlash`）**：
    - 尾關催化 `+N 額外投入`（`#bsbExtraFlash`，獨立節點僅播一次）
  - **系統／除錯操作回饋（`showToast`）**：
    - 跳關、返回商店、套用干擾、開新局 Seed、切換高級狂熱／允許拍打模式等。

## 4. 明確例外與規則
- **`P0 → P1`（待機轉投料）**：**不播放任何第一／二層級過場演出**（僅觸發第三層級發射力道提示）。
- **Skip 快進期間**：按下 `⏭` 後立即清空佇列（`overlays.clearBanners()`），排除所有會觸發暫停之演出過場，背景僅播放純球體 `8×` 模擬動畫至結算視窗淡入。
- **長按說明大卡層級**：`.inspect-backdrop` 固定 `z-index: 95`，永遠高於所有三層級演出提示與結算彈窗。

## 5. 後續開發原則
- 新增任何卡牌觸發、干擾事件、資源變動或階段提示時，務必明確指定歸屬層級：**第一層級（`major`）／第二層級（`small`）／第三層級（`toast`）**。
- 若新事件的歸類存在模糊空間，**不要自行臆測**，先即時向使用者確認層級後再實作。
