# Pachinchemy — 美術與演出動畫素材規範書 (v1.0)

> **文件定位**：本文件為 Pachinchemy **卡面圖案美術、演出動畫（VFX / Cut-in）、檯面塗裝、UI 圖示與未來音效檔案**的單一規格資料源（SSOT）。
> - 靜態空間尺寸與介面層級依 [docs/ui_layout.md](ui_layout.md)（v1.4）。
> - 動態節奏、三層級演出與 `3×` 倍速同步依 [docs/motion_and_feedback.md](motion_and_feedback.md)（v1.0）。
> - 模組邊界依 [docs/architecture.md](architecture.md)（v0.3）。

---

## 1. 雙根目錄分工（Runtime 成品 vs 本地工程檔）

為避免大型 3D／繪圖原始檔灌爆 Git 倉庫與 GitHub Pages 首載速度，所有美術檔案嚴格拆為兩個根目錄：

| 根目錄 | 定位 | 允許副檔名 | 是否發布至 GitHub Pages |
| :--- | :--- | :--- | :---: |
| **`assets/`** | **進遊戲的輕量壓縮成品（Runtime）** | `.webp`、`.svg`、`.png`（僅限特殊需求）、`.json`、`.m4a`/`.webm`（音效） | **是** |
| **`art_source/`** | **本地原始工程檔與測試稿（WIP / Source）** | `.blend`、`.psd`、`.clip`、`.ai`、`.aep`、`.aseprite`、高解析無損渲染 `.png`、實驗檔 | **否**（已於 `.gitignore` 與 `tools/publish-github.ps1` 排除） |

### 完整資料夾結構

```text
Pachinchemy/
├── assets/                               ← Runtime 遊戲成品素材（會隨 GitHub Pages 發布）
│   ├── README.md                         ← 速查入口
│   ├── cards/
│   │   ├── art/                          ← 卡面主插圖（檔名對應 data/cards.json 之 card.id）
│   │   ├── frames/                       ← 未來卡片特效邊框／特殊框材質（對應 FB-097 預留位）
│   │   ├── patterns/                     ← 若日後改用貼圖版花紋底紋（預設採程式 Canvas）
│   │   └── packs/                        ← 卡包封面美術（pack_card / pack_part / pack_potion）
│   ├── vfx/
│   │   ├── sprites/                      ← 序列幀精靈表（.webp + 同名 .sheet.json）
│   │   ├── lottie/                       ← AE / Bodymovin 向量演出動畫（.json）
│   │   ├── particles/                    ← 單張柔光／火花／煙霧粒子貼圖（由程式 Canvas 著色縮放）
│   │   └── cutins/                       ← 大動態 Cut-in 橫幅底圖與紋章圖素
│   ├── board/
│   │   ├── cabinets/prima_materia/       ← 各機台塗裝背板、外框、熔爐外觀（以 cabinet.id 分子夾）
│   │   ├── balls/                        ← 彈珠精繪貼圖（lead / gold / red_stone / forbidden_stone / core）
│   │   └── pins/                         ← 釘子、元素釘、強化齒輪貼圖
│   ├── ui/
│   │   ├── icons/                        ← 共用貨幣、五行、操作鈕 SVG 圖示
│   │   ├── bosses/                       ← Boss 頂欄橫幅與頭像（以 boss_id 命名）
│   │   └── hazards/                      ← 中關／Boss 干擾圖示（對應 modifiers.js 之 key）
│   └── audio/
│       ├── sfx/                          ← 未來預留：短音效檔（現行以 WebAudio 合成）
│       └── bgm/                          ← 未來預留：背景音樂
│
└── art_source/                           ← 本地原始工程檔（絕不上傳 GitHub Pages）
    ├── README.md
    ├── patterns_test/                    ← 卡面印花測試工程檔（Pattern_test.blend、pattern_2~4.png）
    ├── cards/                            ← 卡面插畫工程檔（.psd / .clip / .ai / .blend）
    ├── vfx/                              ← 特效與演出動畫工程檔（.aep / .blend / .aseprite / 原始 PNG 序列）
    ├── board/                            ← 檯面與機台塗裝工程檔
    └── ui/                               ← UI / Boss 橫幅工程檔
```

---

## 2. 命名與程式對接鐵則

1. **命名格式**：一律全小寫 `snake_case`（僅限 `a-z`、`0-9`、`_`），**嚴禁空白、中文或大寫混用**（防 GitHub Pages 區分大小寫 404 與 URL 編碼問題）。
2. **ID 一一對應（零硬編碼）**：
   - 卡面插圖直接以 `data/cards.json` 的 `id` 命名：`assets/cards/art/<card_id>.webp`（例如 `red_stone_pocket.webp`、`forbidden_stone.webp`）。
   - 干擾圖示以 `src/rules/modifiers.js` 的 `key` 命名：`assets/ui/hazards/<modifier_key>.webp`（例如 `rusty_valve.webp`）。
   - 機台塗裝以 `cabinet.id` 建子夾：`assets/board/cabinets/<cabinet_id>/board_bg.webp`。
   - 序列幀特效採同名成對：`assets/vfx/sprites/<fx_id>.webp` ＋ `assets/vfx/sprites/<fx_id>.sheet.json`。
3. **漸進替換與自動回退（Graceful Fallback）**：
   - 未來實裝資產載入器時，凡 `assets/cards/art/` 已存在對應圖檔者優先顯示正式美術；**尚未繪製者自動回退現行 `renderCardArtHtml()` 程序球體／SVG／Emoji**，美術可一張一張替換上線，無須一次畫完才整合。
4. **檔案編碼**：所有 `.json` / `.md` / `.svg` 一律 **UTF-8 無 BOM**；範例範本檔前綴 `_example_`（程式載入時忽略）。

---

## 3. 卡面圖案美術規範（`assets/cards/`）

現行介面卡槽與商店／背包小卡鎖定 **`10 : 11`**（邏輯約 `72 × 79 px`，扣除底部卡名與安全距後中央圖示區約 `44 × 44 px`）；長按大說明卡邏輯約 `340 × 540 px`，中央 `.inspect-art` 圓框為 `124 × 124 px`。

### 3.1 建議規格 A — 去背獨立主體插畫（首推：無縫銜接現行小卡＋大卡）
- **畫布尺寸**：**`512 × 512 px`**（`1:1`，單檔同時滿足大卡 `@3x` 銳利度與小卡縮圖，無須維護兩套圖檔）。
- **安全邊距**：主體物集中於中央 **`80%`（`410 × 410 px`）內**，四角留出透明緩衝避免被大卡圓框或小卡底部卡名裁切。
- **輪廓與反差**：卡面底紋包含暗銅色底＋高階閃卡（`UR` 古銅流金／`LR` 虹彩稜鏡），主體外緣建議保留細暗輪廓或輕微內暗邊，確保縮至小卡 `44 px` 時剪影一眼可辨。
- **輸出格式**：
  - 繪畫／3D 渲染類：**`.webp`**（透明底，Quality `85–90`，單張目標 **`≤ 40 KB`**）。
  - 純幾何／煉金符號類：**`.svg`**（`viewBox="0 0 64 64"`，去除編輯器冗餘 metadata，單張 **`≤ 5 KB`**）。

### 3.2 預留規格 B — 若日後改版為全幅／半幅卡畫（Full-Bleed）
- **畫布尺寸**：`10 : 11`（`680 × 748 px`）或大卡比例 `2 : 3`（`680 × 1020 px`）。
- **文字避讓區**：頂部 **`16%`** 留給大卡標籤／右上數值徽章，底部 **`22%`** 留給卡名與深色底部漸層遮罩。

### 3.3 特殊卡框與卡包封面
- **卡包封面（`assets/cards/packs/`）**：`pack_card.webp`、`pack_part.webp`、`pack_potion.webp`，尺寸 `512 × 564 px`（對齊 `10 : 11`），`≤ 50 KB`。
- **特效邊框（`assets/cards/frames/`）**：預留 9-slice 或等比覆蓋圖層（PNG/WebP 透明中空），對應日後邊框特效系統。

---

## 4. 演出動畫與特效素材規範（`assets/vfx/`）

Pachinchemy 為**零打包原生 ES Module＋iPhone Safari PWA＋60fps 2D 物理**架構，演出動畫選型須同時滿足：**透明背景、低記憶體、吃按住 `3×` 加速、按 `⏭` Skip 可立即中斷清除**。

### 4.1 三種格式選型指南

| 優先級 | 格式 | 存放路徑 | 最適合場景 | 規格上限 |
| :---: | :--- | :--- | :--- | :--- |
| **首選** | **Sprite Sheet 序列幀**（`.webp`＋`.sheet.json`） | `assets/vfx/sprites/` | 熔爐重擊爆發、爆爐火焰、元素共鳴閃光、Boss 破甲裂紋、開包裂包特效 | 單格 `128×128`／`256×256`；整張圖集 **`≤ 1024×1024`**（iOS 硬上限 `2048×2048`）；**`24` 或 `30 fps`**、`8～24` 幀；**`≤ 150 KB`** |
| **選用** | **Lottie JSON**（AE → Bodymovin） | `assets/vfx/lottie/` | 大動態 Cut-in 紋章、過關結算勳章、精緻 UI 轉場徽章 | 純向量（禁嵌點陣與高斯模糊濾鏡）；**`≤ 80 KB`**；必須支援動態調整 `playbackRate` 對齊 `3×` 加速 |
| **極輕量** | **單張粒子貼圖**（`.webp`）＋Canvas 驅動 | `assets/vfx/particles/` | 火花、能量球光暈、衝擊波環、煙霧、飛散碎片 | `64×64` 或 `128×128` 透明底純白／灰階，由程式 Canvas 著色與旋轉縮放；**`≤ 8 KB`** |

> [!WARNING]
> **嚴禁在遊戲內小特效使用 GIF 或透明 WebM/MP4 `<video>`**：
> - GIF 色深僅 256 色、不支援半透明（無柔光邊緣）、檔案龐大且無法與遊戲 `3×` 倍速同步。
> - iOS Safari 不支援透明 WebM，且行動端禁止多段 `<video>` 併發自動播放並會佔用硬體解碼管線造成物理掉幀。

### 4.2 Sprite Sheet 拼圖與 JSON 規範
- 格線採**固定等寬等高格（Uniform Grid）**，由左至右、由上至下依序排列（無需不規則裁切，Canvas 單行 `drawImage` 零解算成本）。
- Alpha 通道採標準 **Straight / Non-premultiplied Alpha**，邊緣不可有白邊或黑邊溢色。
- 每張 Sprite Sheet 必配同名 `.sheet.json`（完整範本見 [assets/vfx/sprites/_example_furnace_stone_burst.sheet.json](../assets/vfx/sprites/_example_furnace_stone_burst.sheet.json)），明確標註：
  - `presentationTier`（對齊 `docs/motion_and_feedback.md` §2：`major` / `small` / `board_fx` / `ui_fx`）
  - `scaleToSpeed3x`（是否跟隨按住 `3×` 加速）
  - `blendMode`（Canvas `globalCompositeOperation`，常用 `source-over` 或 `lighter` 加色發光）
  - `anchor`（正規化錨點 `[0.5, 0.5]`，確保對齊熔爐中心／釘子中心／槽口）

---

## 5. 檯面塗裝、UI 與音效預留規範

| 類別 | 路徑 | 建議尺寸（`@2x` 基準） | 備註 |
| :--- | :--- | :--- | :--- |
| **機台盤面背板** | `assets/board/cabinets/<cabinet_id>/board_bg.webp` | `800 × 1120 px`（對應邏輯 `400 × 560`） | 暗色低雜訊底，確保銅釘、彈珠與浮字對比度；`≤ 160 KB` |
| **Boss 頂部橫幅** | `assets/ui/bosses/<boss_id>_banner.webp` | `780 × 240 px`（對應頂欄 `390 × 120` 區域） | 中央偏下保留主體，左右與底部須自然漸暗以配合動態島與血條 |
| **Boss 頭像** | `assets/ui/bosses/<boss_id>_avatar.webp` | `128 × 128 px` | 透明底或圓框構圖，`≤ 20 KB` |
| **干擾圖示** | `assets/ui/hazards/<modifier_key>.webp` / `.svg` | `128 × 128 px`（或 SVG） | 同步用於商店關卡資訊欄、圓弧地圖與長按干擾大卡 |
| **未來音效（預留）** | `assets/audio/sfx/*.m4a`（或 `.webm`） | 單聲道 `44.1 kHz`、`-1 dBFS` 正規化 | 目前原型採純 WebAudio 合成，日後僅於特殊演出疊加短音檔 |

---

## 6. iPhone PWA 效能與檔案大小預算紅線

- **單張圖集尺寸**：任何單張圖片寬或高嚴禁超過 **`2048 px`**（建議控制在 `≤ 1024 px`），避免 iOS Safari Canvas/WebGL 記憶體溢出重整頁面。
- **單檔體積目標**：
  - 卡面主圖 `.webp` ≤ `40 KB`（`.svg` ≤ `5 KB`）
  - 單套 VFX Sprite Sheet `.webp` ≤ `150 KB`
  - 單張盤面背板 `.webp` ≤ `160 KB`
  - 整體 `assets/` 首期原型階段建議控制在 **`≤ 15 MB`**。
- **快取與非同步載入**：遊戲啟動僅預載當前機台與共用 UI；卡面大圖與非當前 Boss 橫幅按需快取載入，確保首頁開啟時間維持在 1 秒內。

---

## 7. 美術交付前快速檢核清單（Checklist）

- [ ] 原始檔（`.blend` / `.psd` / `.aep` / `.aseprite`）放在 `art_source/`，**未放進 `assets/`**。
- [ ] 成品檔名全小寫 `snake_case`，且與 `data/cards.json` 的 `id` 或程式事件 ID 一致。
- [ ] 卡面圖案尺寸為 `512 × 512`（安全區 `80%` 內），在 `44 px` 縮圖下剪影清晰不糊成一團。
- [ ] 序列幀 Sprite Sheet 總圖 `≤ 1024 × 1024`、`24～30 fps`、已附同名 `.sheet.json` 並標明 `blendMode` 與 `scaleToSpeed3x`。
- [ ] 已壓縮為 `.webp`（或精簡 `.svg`）並符合容量預算；文字描述檔為 UTF-8 無 BOM。
