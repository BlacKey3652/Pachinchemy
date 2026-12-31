/**
 * Shared inline SVG icons (cross-platform consistent replacements for system Emojis)
 * and drag-safe long-press gesture helper for inspection cards (FB-022 / FB-023).
 */

// Scheme A: 3-currency icon set aligned with silver 8-tooth rewind gear
export const SVG_COIN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zm0 2.6a6.9 6.9 0 1 1 0 13.8 6.9 6.9 0 0 1 0-13.8zm0 2.5L13.4 10.6 16.4 12 13.4 13.4 12 16.4 10.6 13.4 7.6 12 10.6 10.6Z"/></svg>`;

export const SVG_SAGE_GEM = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 1.8 19.6 7.4v9.2L12 22.2 4.4 16.6V7.4L12 1.8zm0 3.2L7.3 8.5v7L12 19l4.7-3.5v-7L12 5zm0 2.4 2.7 4.6L12 16.6 9.3 12 12 7.4z"/></svg>`;

const REWIND_GEAR_OUTER_D = 'M19.13 10.42 L21.55 10.59 Q22.1 10.61 22.15 10.97 L22.15 13.03 Q22.1 13.39 21.55 13.41 L19.13 13.58 A7.3 7.3 0 0 1 18.16 15.92 L19.75 17.75 Q20.13 18.16 19.9 18.45 L18.45 19.9 Q18.16 20.13 17.75 19.75 L15.92 18.16 A7.3 7.3 0 0 1 13.58 19.13 L13.41 21.55 Q13.39 22.1 13.03 22.15 L10.97 22.15 Q10.61 22.1 10.59 21.55 L10.42 19.13 A7.3 7.3 0 0 1 8.08 18.16 L6.25 19.75 Q5.84 20.13 5.55 19.9 L4.1 18.45 Q3.87 18.16 4.25 17.75 L5.84 15.92 A7.3 7.3 0 0 1 4.87 13.58 L2.45 13.41 Q1.9 13.39 1.85 13.03 L1.85 10.97 Q1.9 10.61 2.45 10.59 L4.87 10.42 A7.3 7.3 0 0 1 5.84 8.08 L4.25 6.25 Q3.87 5.84 4.1 5.55 L5.55 4.1 Q5.84 3.87 6.25 4.25 L8.08 5.84 A7.3 7.3 0 0 1 10.42 4.87 L10.59 2.45 Q10.61 1.9 10.97 1.85 L13.03 1.85 Q13.39 1.9 13.41 2.45 L13.58 4.87 A7.3 7.3 0 0 1 15.92 5.84 L17.75 4.25 Q18.16 3.87 18.45 4.1 L19.9 5.55 Q20.13 5.84 19.75 6.25 L18.16 8.08 A7.3 7.3 0 0 1 19.13 10.42 Z';
const REWIND_HANDS_CUTOUT_D = 'M12 10.8L16.3 8.3L17.3 10.1L12 13.2L7.9 10.8L8.9 9.0Z';

export const SVG_REWIND_GEAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${REWIND_GEAR_OUTER_D} ${REWIND_HANDS_CUTOUT_D}"/></svg>`;

// FB-035: Pure-line geometric Wuxing sigils (45° shared 米 skeleton)
export const SVG_WUXING_EARTH = `<svg viewBox="2 1.8 20 20" aria-hidden="true"><path d="M12 4.4V19.2 M6 11.8H18 M4 19.2H20" fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const SVG_WUXING_METAL = `<svg viewBox="2 1.8 20 20" aria-hidden="true"><path d="M4.6 11.8L12 4.4L19.4 11.8 M7.6 14.8L12 19.2L16.4 14.8 M5.2 19.2H18.8" fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const SVG_WUXING_WATER = `<svg viewBox="2 1.8 20 20" aria-hidden="true"><path d="M12 4.4V19.2 M6 11.8H12 M12 11.8L18 5.8 M12 11.8L6 17.8 M12 11.8L18 17.8" fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const SVG_WUXING_WOOD = `<svg viewBox="2 1.8 20 20" aria-hidden="true"><path d="M12 4.4V19.2 M6 11.8H18 M12 11.8L6 17.8 M12 11.8L18 17.8" fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const SVG_WUXING_FIRE = `<svg viewBox="2 1.8 20 20" aria-hidden="true"><path d="M12 4.4V11.8 M12 11.8L6 5.8 M12 11.8L18 5.8 M12 11.8L6 17.8 M12 11.8L18 17.8" fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const WUXING_SVGS = Object.freeze([
  SVG_WUXING_EARTH,
  SVG_WUXING_METAL,
  SVG_WUXING_WATER,
  SVG_WUXING_WOOD,
  SVG_WUXING_FIRE
]);

// Top HUD target & Boss HP icons (replacing 🎯 / 🩸)
export const SVG_TARGET = `<svg class="ui-ico-inline" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="#ff6b6b" stroke-width="2.2"/><circle cx="12" cy="12" r="4.6" fill="none" stroke="#ffd8d8" stroke-width="1.8"/><circle cx="12" cy="12" r="2.1" fill="#ff5555"/><line x1="12" y1="1.6" x2="12" y2="5.1" stroke="#ffd8d8" stroke-width="1.8" stroke-linecap="round"/><line x1="12" y1="18.9" x2="12" y2="22.4" stroke="#ffd8d8" stroke-width="1.8" stroke-linecap="round"/><line x1="1.6" y1="12" x2="5.1" y2="12" stroke="#ffd8d8" stroke-width="1.8" stroke-linecap="round"/><line x1="18.9" y1="12" x2="22.4" y2="12" stroke="#ffd8d8" stroke-width="1.8" stroke-linecap="round"/></svg>`;

export const SVG_BLOOD_DROP = `<svg class="ui-ico-inline" viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff4757" stroke="#ff9aa6" stroke-width="1.1" d="M12 2.4c3.4 4.8 7 8.4 7 12.6a7 7 0 1 1-14 0c0-4.2 3.6-7.8 7-12.6z"/><path fill="rgba(255,235,238,0.55)" d="M9.6 13.8a3.1 3.1 0 0 0 1.4 3.4c.5.3.1 1.1-.5.9a4 4 0 0 1-2.2-4.2c.1-.7 1.1-.7 1.3-.1z"/></svg>`;

// Top HUD left button icons (replacing ⌖ / ◀)
export const SVG_CROSSHAIR_HOME = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/><line x1="12" y1="2.5" x2="12" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="18" x2="12" y2="21.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="2.5" y1="12" x2="6" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="18" y1="12" x2="21.5" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

export const SVG_BACK_ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="16,4 6,12 16,20" fill="currentColor"/></svg>`;

// Settlement & run summary status icons (replacing ✅ / ⚠️ / 🔥 / 🏆)
export const SVG_CHECK_OK = `<svg class="ui-ico-inline" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="rgba(89,196,122,0.25)" stroke="#68d68a" stroke-width="2"/><path d="M7.6 12.4l3 3 5.8-6.4" fill="none" stroke="#b9f7cb" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const SVG_WARN_TRI = `<svg class="ui-ico-inline" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f0a850" stroke="#ffd8a0" stroke-width="1" stroke-linejoin="round" d="M12 3.2 21.4 20H2.6L12 3.2z"/><rect x="11" y="9" width="2" height="5.6" rx="1" fill="#2a1708"/><circle cx="12" cy="17.2" r="1.2" fill="#2a1708"/></svg>`;

export const SVG_FUSE_FLAME = `<svg class="ui-ico-inline" viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff7043" d="M12.6 2.4c.5 3.1-1.3 5-2.6 6.7-.9 1.2-1.5 2.3-1.4 3.7a4.6 4.6 0 0 0 9.1-.8c0-2.6-1.5-5.2-3.4-7.1.1 1.6-.4 2.7-1.1 3.3-.2-2-.1-3.9-.6-5.8z"/><path fill="#ffe082" d="M12.1 11.4c-.7 1.3-1.5 2.2-1.5 3.6a2.3 2.3 0 0 0 4.6 0c0-1.4-.9-2.5-1.7-3.4-.3.8-.7 1.1-1.1 1.3 0-.6-.1-1.1-.3-1.5z"/></svg>`;

export const SVG_TROPHY = `<svg class="ui-ico-inline" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f5c84c" stroke="#ffe999" stroke-width="1" stroke-linejoin="round" d="M7 3h10v6a5 5 0 0 1-10 0V3z"/><path fill="none" stroke="#f5c84c" stroke-width="1.8" stroke-linecap="round" d="M7 5H4.2a2.5 2.5 0 0 0 2.6 4.8M17 5h2.8a2.5 2.5 0 0 1-2.6 4.8M12 14v4M8.2 20.5h7.6M9.8 18h4.4"/></svg>`;

// Unified Inline SVG set for §3.7 Dual-Page Shop / Backpack / Action Bar (only card art & hazard icons use Emoji)
export const UI_SVGS = Object.freeze({
  arch: `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 18V9.5a7 7 0 0 1 14 0V18H3Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="10" cy="10.5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="6.5" y1="18" x2="6.5" y2="15" stroke="currentColor" stroke-width="1.4"/><line x1="10" y1="18" x2="10" y2="15" stroke="currentColor" stroke-width="1.4"/><line x1="13.5" y1="18" x2="13.5" y2="15" stroke="currentColor" stroke-width="1.4"/></svg>`,
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6,4 20,12 6,20" fill="currentColor"/></svg>`,
  backpack: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6V4.8A2.8 2.8 0 0 1 11.8 2h.4A2.8 2.8 0 0 1 15 4.8V6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="4" y="6" width="16" height="15" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 12.5h16" stroke="currentColor" stroke-width="1.8"/><rect x="9.5" y="10.5" width="5" height="4" rx="1" fill="currentColor"/></svg>`,
  shop: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5L6 4h12l2 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 9.5h18v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0v-1Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M5 13.5V20h14v-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="9.5" y="15" width="5" height="5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><polyline points="20 3.5 20 8.5 15 8.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="13,2 4,14 11,14 10,22 20,10 13,10" fill="currentColor"/></svg>`,
  cross: `<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><line x1="18" y1="6" x2="6" y2="18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  down: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="5,7 19,7 12,18" fill="currentColor"/></svg>`,
  flask: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 8.5A2.2 2.2 0 0 0 6.9 21h10.2a2.2 2.2 0 0 0 1.9-3.5L14 9V3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.2 15.5h9.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  calm: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 12.2l2.4 2.4 4.8-5.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  pack_card: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="11" height="15" rx="2" fill="rgba(255,255,255,0.1)" stroke="currentColor" stroke-width="1.9" transform="rotate(-7 9.5 12.5)"/><rect x="9" y="4" width="11" height="15" rx="2" fill="#1e1812" stroke="currentColor" stroke-width="2"/><polygon points="14.5,7.5 17,11.5 14.5,15.5 12,11.5" fill="currentColor"/></svg>`,
  pack_part: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  pack_potion: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 3h5M10.5 3v5.5L5.5 17a2.5 2.5 0 0 0 2.1 3.8h8.8A2.5 2.5 0 0 0 18.5 17l-5-8.5V3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.6 15.2h8.8l1.1 2a1.2 1.2 0 0 1-1.1 1.8H7.6a1.2 1.2 0 0 1-1.1-1.8l1.1-2Z" fill="currentColor" opacity="0.72"/></svg>`,
  sort: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M8 5l-3.2 3.4M8 5l3.2 3.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 19V5M16 19l-3.2-3.4M16 19l3.2-3.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  book: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h11.5v16.5H7a2.5 2.5 0 0 0-2.5 2V5.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M4.5 19.5A2.5 2.5 0 0 1 7 17h11.5M9 7.5h6M9 11h4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  skip: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="4,5 15,12 4,19" fill="currentColor" stroke="none"/><line x1="18.5" y1="5.5" x2="18.5" y2="18.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`
});

// Pure-line Wuxing path data (shared with WUXING_SVGS) for embedding inside potion flasks (FB-063)
const WUXING_POTION_META = Object.freeze({
  potion_earth: { color: '#d8a657', path: 'M12 4.4V19.2 M6 11.8H18 M4 19.2H20' },
  potion_metal: { color: '#e8e3d5', path: 'M4.6 11.8L12 4.4L19.4 11.8 M7.6 14.8L12 19.2L16.4 14.8 M5.2 19.2H18.8' },
  potion_water: { color: '#67c9f0', path: 'M12 4.4V19.2 M6 11.8H12 M12 11.8L18 5.8 M12 11.8L6 17.8 M12 11.8L18 17.8' },
  potion_wood:  { color: '#7cd47c', path: 'M12 4.4V19.2 M6 11.8H18 M12 11.8L6 17.8 M12 11.8L18 17.8' },
  potion_fire:  { color: '#ff7c5c', path: 'M12 4.4V11.8 M12 11.8L6 5.8 M12 11.8L18 5.8 M12 11.8L6 17.8 M12 11.8L18 17.8' }
});

const CARD_ORB_MAP = Object.freeze({
  gold_bullet: 'orb-gold',
  heavy_lead: 'orb-heavy-lead',
  flame_bullet: 'orb-flame',
  ice_bullet: 'orb-ice',
  flint_bullet: 'orb-flint',
  steam_bullet: 'orb-steam',
  forged_bullet: 'orb-forged',
  forbidden_stone: 'orb-forbidden',
  part_fire_stone: 'orb-el-fire',
  part_water_stone: 'orb-el-water',
  part_air_stone: 'orb-el-air',
  part_earth_stone: 'orb-el-earth'
});

const SVG_REINFORCED_GEAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${REWIND_GEAR_OUTER_D} M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 1 0 0-9Z"/><circle cx="12" cy="12" r="2.1" fill="currentColor" opacity="0.65"/></svg>`;

// FB-006: Red 6-lobe handwheel + brass gate valve SVG inspired by industrial brass valve
const SVG_VALVE_ART = `<svg viewBox="0 0 36 36" aria-hidden="true">
  <rect x="3.5" y="19.5" width="7" height="11.5" rx="1.2" fill="#b48a46" stroke="#5a3f16" stroke-width="1.2"/>
  <rect x="25.5" y="19.5" width="7" height="11.5" rx="1.2" fill="#b48a46" stroke="#5a3f16" stroke-width="1.2"/>
  <ellipse cx="6.8" cy="25.2" rx="2.1" ry="4.2" fill="#462e10"/>
  <line x1="6.2" y1="21.8" x2="6.2" y2="28.6" stroke="#85622a" stroke-width="0.9"/>
  <path d="M10 20.5h16v9.5H10z" fill="#d3a858" stroke="#5a3f16" stroke-width="1.2"/>
  <path d="M12.5 20.5V16.2a5.5 2.4 0 0 1 11 0v4.3Z" fill="#c39548" stroke="#5a3f16" stroke-width="1.1"/>
  <rect x="14.5" y="11.6" width="7" height="4.2" rx="0.8" fill="#dfbb70" stroke="#5a3f16" stroke-width="1.1"/>
  <rect x="16.4" y="8.2" width="3.2" height="3.8" fill="#b08642" stroke="#5a3f16" stroke-width="1"/>
  <ellipse cx="18" cy="7.5" rx="11.6" ry="4.5" fill="none" stroke="#8c1520" stroke-width="3.6"/>
  <ellipse cx="18" cy="7.1" rx="11.6" ry="4.3" fill="none" stroke="#dc303b" stroke-width="2.4"/>
  <path d="M8.5 8.5l4-2.5M27.5 8.5l-4-2.5M18 11.4V3.4M11.8 4.4l12.4 5.4" stroke="#d42b36" stroke-width="1.9" stroke-linecap="round"/>
  <path d="M8.8 5.4q9.2-3.3 18.4 0" fill="none" stroke="#ff8a8a" stroke-width="1.1" stroke-linecap="round" opacity="0.8"/>
  <circle cx="18" cy="7.1" r="2.3" fill="#e6c478" stroke="#5a3f16" stroke-width="1"/>
</svg>`;

function renderWuxingPotionSvg(color, pathD) {
  return `<svg viewBox="0 0 36 36" aria-hidden="true">
    <path d="M14.4 5.4v5.0c-4.5 1.6-7.6 5.9-7.6 10.9a11.2 11.2 0 0 0 22.4 0c0-5.0-3.1-9.3-7.6-10.9V5.4Z" fill="${color}" fill-opacity="0.18"/>
    <path d="M12.6 5.4h10.8 M14.4 5.4v5.0c-4.5 1.6-7.6 5.9-7.6 10.9a11.2 11.2 0 0 0 22.4 0c0-5.0-3.1-9.3-7.6-10.9V5.4" fill="none" stroke="rgba(244,234,214,0.88)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="translate(8.88 12.6) scale(0.76)">
      <path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </svg>`;
}

/**
 * Shared card art renderer aligned with in-game orb / Wuxing / SVG visual specs (FB-063).
 * Used uniformly across equipped slots, shop offers, backpack, pack choices, settlement rewards,
 * drag ghost, and large inspection cards.
 */
export function renderCardArtHtml(card, size = 'card') {
  if (!card) return '';
  const sz = size === 'large' ? 'lg' : 'sm';
  const orbCls = CARD_ORB_MAP[card.id];
  if (orbCls) {
    return `<span class="card-art-orb ${orbCls} ${sz}" aria-hidden="true"></span>`;
  }
  const potion = WUXING_POTION_META[card.id];
  if (potion) {
    return `<span class="card-art-potion ${sz}" style="--potion-col:${potion.color};" aria-hidden="true">${renderWuxingPotionSvg(potion.color, potion.path)}</span>`;
  }
  if (card.id === 'reinforced_gear') {
    return `<span class="card-art-svg art-gear ${sz}" aria-hidden="true">${SVG_REINFORCED_GEAR}</span>`;
  }
  if (card.id.startsWith('valve_artisan')) {
    return `<span class="card-art-svg art-valve ${sz}" aria-hidden="true">${SVG_VALVE_ART}</span>`;
  }
  return `<span class="card-art-emoji ${sz}">${card.icon || '🃏'}</span>`;
}

/**
 * Reusable drag-safe long-press binder.
 * Cancels cleanly on pointer move exceeding moveTolPx, up, leave, or cancel.
 * Swallows the synthetic click event immediately after a long-press fires.
 */
export function bindLongPress(el, {
  delayMs = 360,
  moveTolPx = 8,
  canStart = null,
  onTrigger = null,
  onStartCancel = null
} = {}) {
  if (!el || !onTrigger) return () => {};
  let timer = null;
  let startX = 0;
  let startY = 0;
  let active = false;
  let activePointerId = null;
  let triggered = false;
  let swallowClick = false;

  const detachWindow = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (active) {
      active = false;
      activePointerId = null;
      detachWindow();
    }
  };

  const onDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (canStart && !canStart(e)) return;
    cancel();
    active = true;
    activePointerId = e.pointerId;
    triggered = false;
    startX = e.clientX;
    startY = e.clientY;
    // Listen on window so parent setPointerCapture (e.g. #boardStatusBar / #bottomDock) cannot swallow move/up.
    // Do NOT listen to pointerleave on el because parent setPointerCapture synthesizes pointerleave immediately (FB-044).
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    timer = setTimeout(() => {
      timer = null;
      if (!active) return;
      active = false;
      activePointerId = null;
      detachWindow();
      triggered = true;
      swallowClick = true;
      onStartCancel?.();
      onTrigger(e);
      setTimeout(() => { swallowClick = false; }, 450);
    }, delayMs);
  };

  const onMove = (e) => {
    if (!active) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (dx * dx + dy * dy > moveTolPx * moveTolPx) {
      cancel();
    }
  };

  const onUp = (e) => {
    if (active && activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) {
      return;
    }
    cancel();
    triggered = false;
  };

  const onClick = (e) => {
    if (swallowClick || triggered) {
      e.preventDefault();
      e.stopPropagation();
      swallowClick = false;
      triggered = false;
    }
  };

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('click', onClick, true);

  return () => {
    cancel();
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('click', onClick, true);
  };
}
