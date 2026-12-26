/**
 * Mid-stage modifiers (all 9 active including forbidden_sage)
 * and final Boss hazards (all 7 active) per core_rules.md §6.3.
 */

export const MID_MODIFIERS = Object.freeze([
  {
    key: 'must_fever',
    kind: 'mid',
    name: '狂熱試煉',
    icon: '🔥',
    desc: '本關強制需要進入鍊成狂熱才算通關。'
  },
  {
    key: 'rusty_valve',
    kind: 'mid',
    name: '閥門鏽死',
    icon: '🔒',
    desc: '本關蒸氣閥門不會打開（優先級低於卡牌賦予之「永久開啟」效果）。'
  },
  {
    key: 'narrow_furnace',
    kind: 'mid',
    name: '爐口收縮',
    icon: '🕳️',
    desc: '本關轉化熔爐基礎捕獲半徑 ×0.9。'
  },
  {
    key: 'reduced_ration',
    kind: 'mid',
    name: '配給縮減',
    icon: '🪙',
    desc: '本關起始鉛彈減少 3 顆（20 → 17）。'
  },
  {
    key: 'cool_down',
    kind: 'mid',
    name: '降溫運行',
    icon: '❄️',
    desc: '本關鍊成狂熱波次倍率基數（wave_base）降低至 1.05。'
  },
  {
    key: 'alchemy_loss',
    kind: 'mid',
    name: '煉金耗損',
    icon: '📉',
    desc: '本關需每 15 顆金彈落入化合槽才產出 1 顆賢者原石。'
  },
  {
    key: 'inefficient_recipe',
    kind: 'mid',
    name: '低效配方',
    icon: '⚠️',
    desc: '本關投料階段進熔爐產出的金彈數量 -1（保底 1 顆）。'
  },
  {
    key: 'sealed_slot',
    kind: 'mid',
    name: '鍊成封印',
    icon: '⛓️',
    desc: '本關從全部卡槽中隨機封印 1 格卡片效果（進關後揭曉；被封卡槽關卡內禁止拖動）。'
  },
  {
    key: 'forbidden_sage',
    kind: 'mid',
    name: '禁忌賢者',
    icon: '🟣',
    desc: '本關附加 1 次禁忌賢者石效果（不佔卡槽；投料不產原石，催化改投放禁忌賢者石，落槽扣分並重生直到進入熔爐）。'
  }
]);

export const BOSS_HAZARDS = Object.freeze([
  {
    key: 'narrow_furnace_large',
    kind: 'boss',
    name: '爐口收縮（大）',
    icon: '🕳️',
    desc: '本關轉化熔爐基礎捕獲半徑 ×0.8。'
  },
  {
    key: 'double_burst',
    kind: 'boss',
    name: '雙重爆爐',
    icon: '💥',
    desc: '鍊成狂熱盤面額外增加 1 個爆爐口（每波共 2 個不重疊爆爐口）。'
  },
  {
    key: 'cryo_run',
    kind: 'boss',
    name: '低溫運行',
    icon: '🧊',
    desc: '鍊成狂熱不乘波次倍率（wave_mult 鎖定 1.0），且爆爐口每波必緊鄰大獎槽。'
  },
  {
    key: 'sage_gaze',
    kind: 'boss',
    name: '賢者凝視',
    icon: '👁️',
    desc: '催化階段禁止額外投入賢者之石（貨幣），但投料階段取消賢者原石產出上限。'
  },
  {
    key: 'gold_devourer',
    kind: 'boss',
    name: '吞金爐心',
    icon: '🌑',
    desc: '投料階段進入轉化熔爐時不再吐出金彈。'
  },
  {
    key: 'null_alchemy',
    kind: 'boss',
    name: '無效鍊成',
    icon: '🚫',
    desc: '兩側化合槽（土化合槽／火化合槽）效果全面歸零：強制得 0 分且不產出金幣或賢者之石。'
  },
  {
    key: 'reinforced_armor',
    kind: 'boss',
    name: '強化裝甲',
    icon: '🛡️',
    desc: 'Boss 初始改為 2 層裝甲（2 層減傷 0.5×，破 1 層後 0.8×，0 層 1.0×）；進入 Phase 3 仍自動解鎖 1 HP 鎖血。'
  }
]);

const MOD_MAP = new Map([
  ...MID_MODIFIERS.map((m) => [m.key, m]),
  ...BOSS_HAZARDS.map((m) => [m.key, m])
]);

export function getModifierByKey(key) {
  return MOD_MAP.get(key) ?? null;
}

export function pickMidModifier(rng, excludeKey = null) {
  const pool = excludeKey ? MID_MODIFIERS.filter((m) => m.key !== excludeKey) : MID_MODIFIERS;
  return pool[rng.int(pool.length)];
}

export function pickBossHazard(rng, excludeKey = null) {
  const pool = excludeKey ? BOSS_HAZARDS.filter((m) => m.key !== excludeKey) : BOSS_HAZARDS;
  return pool[rng.int(pool.length)];
}
