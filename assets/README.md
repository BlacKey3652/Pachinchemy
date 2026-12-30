# `assets/` — Runtime 遊戲正式美術與動畫素材目錄

本目錄**僅放置進遊戲、已壓縮之輕量成品檔**（`.webp` / `.svg` / `.json` / `.m4a`），並會隨 `tools/publish-github.ps1` 一併發布至 GitHub Pages。

> ⚠️ **請勿將 `.blend`、`.psd`、`.clip`、`.ai`、`.aep`、`.aseprite` 或大型無損測試圖放入本目錄！**  
> 所有原始工程檔與實驗素材請統一放入根目錄的 `art_source/`（不隨 GitHub Pages 上傳）。

## 子目錄速查
- `cards/art/` — 卡面主插圖（檔名對應 `data/cards.json` 之 `card.id`，見 `_example_cards_art.manifest.json`）
- `cards/frames/` — 未來特殊卡片特效邊框素材
- `cards/patterns/` — 日後貼圖版花紋底紋（現行以程式 2D Canvas 繪製）
- `cards/packs/` — 卡包封面圖
- `vfx/sprites/` — 序列幀精靈表 `.webp` ＋ 同名 `.sheet.json`（見 `_example_furnace_stone_burst.sheet.json`）
- `vfx/lottie/` — AE / Bodymovin 匯出之純向量 Lottie `.json`
- `vfx/particles/` — 單張柔光／火花／衝擊波粒子貼圖（`64×64`～`128×128`）
- `vfx/cutins/` — 大動態 Cut-in 橫幅與紋章圖素
- `board/cabinets/<cabinet_id>/` — 機台盤面背板與塗裝
- `board/balls/`、`board/pins/` — 彈珠與改造釘精繪貼圖
- `ui/icons/`、`ui/bosses/`、`ui/hazards/` — UI 圖示、Boss 橫幅／頭像與干擾圖示
- `audio/sfx/`、`audio/bgm/` — 未來實錄音檔預留區

完整尺寸、壓縮、幀率與命名規範請見：[docs/assets_spec.md](../docs/assets_spec.md)。
