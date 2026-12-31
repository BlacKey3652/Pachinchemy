/**
 * Centralized balance and tuning constants (single source of tuning values).
 */
export const TUNING = Object.freeze({
  // App version (4-digit: vX.Y.Z.N where .N increments per GitHub upload)
  APP_VERSION: 'v0.1.6.3',

  // Run starting resources
  INITIAL_GOLD: 20,
  INITIAL_RED_STONE_CURRENCY: 1,
  INITIAL_REWIND_SPRING: 1,
  CARD_SLOT_CAP: 5,

  // Shop & reward rarity tiering (FB-054)
  SHOP_PACK_PRICES: Object.freeze({
    card: 12,
    part: 7,
    potion: 6
  }),
  SHOP_SINGLE_CATEGORY_WEIGHTS: Object.freeze({
    card: 50,
    part: 30,
    potion: 20
  }),
  RARITY_ORDER: Object.freeze(['N', 'R', 'SR', 'UR', 'LR']),
  RARITY_TIER_WEIGHTS: Object.freeze([
    Object.freeze([70, 25, 5, 0, 0]),   // Tier 1 (Ante 1)
    Object.freeze([55, 32, 11, 2, 0]),  // Tier 2 (Ante 2)
    Object.freeze([42, 35, 17, 5, 1]),  // Tier 3 (Ante 3)
    Object.freeze([32, 34, 23, 9, 2]),  // Tier 4 (Ante 4)
    Object.freeze([24, 32, 27, 13, 4])  // Tier 5 (Ante 5+)
  ]),

  // Gear part parameters
  GEAR_BASE_ADD: Object.freeze([0, 1, 2, 3]),
  GEAR_OMEGA: 8,
  GEAR_RADIUS_DELTA: 0.9,

  // Steam jet part parameters (v0.1.6.2 / FB-128)
  STEAM_JET_MAX_BOUNCES: 5,
  STEAM_JET_SPEEDS: Object.freeze([370, 460, 560, 670, 780]),
  STEAM_JET_MAX_INSTALLS: 6,
  STEAM_JET_SPEED: 370,

  // Compound chamber card parameters (Wave-1 confirmed, v0.1.6.2 lowered to 150)
  COMPOUND_CHAMBER_BASE_SCORE: 150,
  COMPOUND_CHAMBER_START_BALL: 3,
  COMPOUND_CHAMBER_CHANCE: 0.4,
  COMPOUND_CHAMBER_HALF_WIDTH: 3,

  // High purity / perfect alchemy card parameters (v0.1.6.2 / FB-131)
  HIGH_PURITY_START_BALL: 3,
  PERFECT_ALCHEMY_BALL_INDEX: 5,
  PERFECT_ALCHEMY_FLAT_BONUS: 10000,

  // Per-stage loading
  LEAD_BALL_COUNT: 20,
  STAGE_RED_STONE_BASE: 1,
  STAGE_RED_STONE_CAP: 3,

  // Heavy lead ball physics tuning (v0.1.6.3 / FB-133)
  HEAVY_LEAD_RADIUS: 6.4,
  HEAVY_LEAD_BOUNCE_MULT: 0.72,

  // Economy & safety limits (v0.1.6.3 / FB-136 raised MAX_FURNACE_SPAWNS to 500)
  GOLD_PER_RED_STONE: 10,
  MAX_ACTIVE_BALLS: 60,
  MAX_FURNACE_SPAWNS: 500,
  FURNACE_GOLD_OUT: 3,
  FURNACE_SPAWN_INTERVAL: 0.14,
  FURNACE_FIRST_DELAY: 0.12,

  // Drop / launch timing (seconds in sim time)
  LAUNCH_INTERVAL: 0.24,
  CATALYST_DROP_INTERVAL: 0.70,
  FEVER_DROP_INTERVAL: 0.70,
  SETTLE_GRACE_SECONDS: 0.18,

  // Furnace capture scale per phase
  FURNACE_SCALE_LAUNCH: 1.0,
  FURNACE_SCALE_CATALYST: 0.70,

  // Base ball scores (gold is always dynamically lead * 2; forbidden_stone stores positive 5 & uses score_sign = -1)
  BASE_SCORES: Object.freeze({
    lead: 1,
    red_stone: 5,
    core: 10,
    forbidden_stone: 5
  }),

  // Multipliers & combo (v0.1.6.3 / FB-134: P1 unlimited, P3 resets per wave)
  COMBO_BASE: 1.1,
  COMBO_TIMEOUT: null,
  WAVE_BASE: 1.1,
  MACHINE_MULT: 1.0,
  HIGH_FEVER_SLOT_MULT: 2.0,
  HIGH_FEVER_QUAD_COEFF: 0.005,
  HIGH_FEVER_PROB_MULT_STEP: 0.5,
  RESET_COMBO_EACH_WAVE: true,

  // Stage clear flat gold reward
  STAGE_CLEAR_GOLD: Object.freeze({
    small: 5,
    mid: 8,
    boss: 12
  }),

  // 15-stage Tier 1 curve (Ante 1-5: small, small, mid x4 + small, small, boss)
  STAGE_TARGETS: Object.freeze([
    120, 180, 300,      // Ante 1
    450, 650, 1000,     // Ante 2
    1500, 2200, 3500,   // Ante 3
    5000, 7500, 12000,  // Ante 4
    16000, 24000, 40000 // Ante 5 (stage 15 = final Boss HP)
  ]),

  // Four-element timers & resonance
  ELEMENT_DURATIONS: Object.freeze([0, 5.0, 8.5, 13.0]),
  RESONANCE_FURNACE_SCALE: 1.45,
  RESONANCE_DURATION: 4.5,

  // Wuxing slot order (left -> right across the 5 bottom main slots)
  WUXING_SLOTS: Object.freeze([
    { group: 0, key: 'earth', name: '土', color: '#d8a657' },
    { group: 1, key: 'metal', name: '金', color: '#e8e3d5' },
    { group: 2, key: 'water', name: '水', color: '#67c9f0' },
    { group: 3, key: 'wood', name: '木', color: '#7cd47c' },
    { group: 4, key: 'fire', name: '火', color: '#ff7c5c' }
  ]),

  // Pressure tiers (Tier 1..6 cumulative stack, displayed on plunger inspection card)
  PRESSURE_TIERS: Object.freeze([
    { tier: 1, name: '常壓', desc: '基礎標準難度，無額外懲罰。' },
    { tier: 2, name: '增壓', desc: '通關固定金幣獎勵減半（無條件捨去）。' },
    { tier: 3, name: '高溫', desc: '所有關卡目標分數與 Boss HP ×1.2。' },
    { tier: 4, name: '鍊化', desc: '每關投料彈減少 2 顆。' },
    { tier: 5, name: '臨界', desc: '卡槽煉金卡有 30% 機率附帶「易碎」邊框（結算 30% 損毀）。' },
    { tier: 6, name: '超載', desc: '所有關卡目標分數與 Boss HP 再 ×1.5（累計 ×1.8）。' }
  ]),

  // Boss armor multipliers (index = remaining armor layers)
  BOSS_ARMOR_MULT: Object.freeze([1.0, 0.8, 0.5])
});
