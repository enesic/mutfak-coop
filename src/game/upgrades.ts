import type {
  ApplianceDefinition,
  ApplianceId,
  ChefColorId,
  ChefCustomization,
  ChefHatStyle,
  CounterStyle,
  FloorTheme,
  PlayerProgress,
  RestaurantCustomization,
  UpgradeDefinition,
  UpgradeId,
} from '../types/game';
import { LAYOUT_HEIGHT, LAYOUT_WIDTH, LEVELS, getLevel, validateCustomLayout } from './levels';

export const UPGRADES: UpgradeDefinition[] = [
  {
    id: 'fast_stove',
    name: 'Hızlı Ocak',
    description: 'Et ve çorba daha hızlı pişer.',
    maxLevel: 3,
    costs: [80, 180, 320],
    effectLabels: ['+15% pişirme hızı', '+30% pişirme hızı', '+45% pişirme hızı'],
  },
  {
    id: 'sharp_knife',
    name: 'Keskin Bıçak',
    description: 'Doğrama daha kısa sürer.',
    maxLevel: 3,
    costs: [70, 160, 300],
    effectLabels: ['+20% doğrama hızı', '+40% doğrama hızı', '+60% doğrama hızı'],
  },
  {
    id: 'turbo_sink',
    name: 'Turbo Lavabo',
    description: 'Kirli tabaklar çabucak yıkanır.',
    maxLevel: 3,
    costs: [60, 140, 260],
    effectLabels: ['+25% yıkama hızı', '+50% yıkama hızı', '+75% yıkama hızı'],
  },
  {
    id: 'extra_time',
    name: 'Ekstra Süre',
    description: 'Her vardiya daha uzun sürer.',
    maxLevel: 3,
    costs: [90, 200, 350],
    effectLabels: ['+10 sn vardiya', '+20 sn vardiya', '+30 sn vardiya'],
  },
  {
    id: 'non_slip_shoes',
    name: 'Kaymaz Ayakkabı',
    description: 'Şefler mutfakta daha hızlı koşar.',
    maxLevel: 3,
    costs: [70, 160, 300],
    effectLabels: ['+8% hareket hızı', '+16% hareket hızı', '+24% hareket hızı'],
  },
];

export const UPGRADE_IDS: UpgradeId[] = UPGRADES.map((u) => u.id);

export const APPLIANCES: ApplianceDefinition[] = [
  {
    id: 'conveyor',
    name: 'Taşıyıcı Bant',
    description: 'Eşyaları ok yönündeki tezgâha otomatik taşır',
    cost: 60,
  },
  {
    id: 'safety_hob',
    name: 'Güvenli Ocak',
    description: 'Yemekleri pişirir ama asla yakmaz!',
    cost: 110,
  },
  {
    id: 'mixer',
    name: 'Otomatik Mikser',
    description: 'Malzemeleri başında beklemeden doğrar',
    cost: 120,
  },
  {
    id: 'dishwasher',
    name: 'Bulaşık Makinesi',
    description: 'Kirli tabakları otomatik yıkar',
    cost: 130,
  },
];

export const APPLIANCE_IDS: ApplianceId[] = APPLIANCES.map((a) => a.id);

export const PROGRESS_STORAGE_KEY = 'mutfak-coop-progress-v1';

const VALID_THEMES = new Set<FloorTheme | 'level'>(['level', 'bistro', 'terracotta', 'diner', 'sage', 'royal']);
const VALID_COUNTERS = new Set<CounterStyle>(['oak', 'walnut', 'marble', 'mint']);
const VALID_CHEF_COLORS = new Set<ChefColorId>(['coral', 'teal', 'lavender', 'gold', 'forest', 'rose']);
const VALID_CHEF_HATS = new Set<ChefHatStyle>(['toque', 'bandana', 'crown']);
const MAX_RESTAURANT_NAME_LENGTH = 22;

export interface UpgradeMultipliers {
  stoveSpeed: number;
  chopSpeed: number;
  washSpeed: number;
  moveSpeed: number;
  /** Extra shift seconds. */
  extraTime: number;
}

export function createDefaultUpgrades(): Record<UpgradeId, number> {
  return { fast_stove: 0, sharp_knife: 0, turbo_sink: 0, extra_time: 0, non_slip_shoes: 0 };
}

export function createDefaultAppliances(): Record<ApplianceId, number> {
  return { conveyor: 2, mixer: 1, dishwasher: 0, safety_hob: 0 };
}

export function createDefaultCustomization(): RestaurantCustomization {
  return {
    restaurantName: 'Bizim Mutfak',
    themeOverride: 'level',
    counterStyle: 'oak',
    chefs: [
      { color: 'coral', hat: 'toque' },
      { color: 'teal', hat: 'toque' },
    ],
    customLayouts: {},
  };
}

function normalizeChefCustomization(raw: unknown, fallback: ChefCustomization): ChefCustomization {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const r = raw as Partial<ChefCustomization>;
  const color = typeof r.color === 'string' && VALID_CHEF_COLORS.has(r.color as ChefColorId)
    ? (r.color as ChefColorId)
    : fallback.color;
  const hat = typeof r.hat === 'string' && VALID_CHEF_HATS.has(r.hat as ChefHatStyle)
    ? (r.hat as ChefHatStyle)
    : fallback.hat;
  return { color, hat };
}

export function normalizeCustomization(raw: unknown): RestaurantCustomization {
  const d = createDefaultCustomization();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<RestaurantCustomization>;

  if (typeof r.restaurantName === 'string') {
    const trimmed = r.restaurantName.trim().slice(0, MAX_RESTAURANT_NAME_LENGTH).trim();
    d.restaurantName = trimmed || d.restaurantName;
  }
  if (typeof r.themeOverride === 'string' && VALID_THEMES.has(r.themeOverride as FloorTheme | 'level')) {
    d.themeOverride = r.themeOverride as FloorTheme | 'level';
  }
  if (typeof r.counterStyle === 'string' && VALID_COUNTERS.has(r.counterStyle as CounterStyle)) {
    d.counterStyle = r.counterStyle as CounterStyle;
  }
  if (Array.isArray(r.chefs)) {
    d.chefs = [
      normalizeChefCustomization(r.chefs[0], d.chefs[0]),
      normalizeChefCustomization(r.chefs[1], d.chefs[1]),
    ];
  }
  if (r.customLayouts && typeof r.customLayouts === 'object') {
    for (const [k, v] of Object.entries(r.customLayouts as Record<string, unknown>)) {
      const levelId = Number(k);
      if (!Number.isInteger(levelId) || levelId < 1 || levelId > LEVELS.length) continue;
      if (!Array.isArray(v) || !v.every((row) => typeof row === 'string')) continue;
      const layout = v as string[];
      // Old 10x7 (pre dining-room) layouts are dropped cleanly; only 12x9 maps are kept.
      if (layout.length !== LAYOUT_HEIGHT || layout.some((row) => row.length !== LAYOUT_WIDTH)) continue;
      const level = getLevel(levelId);
      if (validateCustomLayout(layout, level).valid) {
        d.customLayouts[levelId] = [...layout];
      }
    }
  }
  return d;
}

export function createDefaultProgress(): PlayerProgress {
  return {
    coins: 0,
    unlockedLevel: 1,
    levelStars: {},
    upgrades: createDefaultUpgrades(),
    ownedAppliances: createDefaultAppliances(),
    soundEnabled: true,
    customization: createDefaultCustomization(),
  };
}

function clampLevel(n: unknown, max: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : 0;
  return Math.max(0, Math.min(max, v));
}

export function getUpgradeMultipliers(upgrades?: Partial<Record<UpgradeId, number>>): UpgradeMultipliers {
  const lv = (id: UpgradeId) => clampLevel(upgrades?.[id], 3);
  return {
    stoveSpeed: 1 + 0.15 * lv('fast_stove'),
    chopSpeed: 1 + 0.2 * lv('sharp_knife'),
    washSpeed: 1 + 0.25 * lv('turbo_sink'),
    moveSpeed: 1 + 0.08 * lv('non_slip_shoes'),
    extraTime: 10 * lv('extra_time'),
  };
}

export function getUpgradeCost(p: PlayerProgress, id: UpgradeId): number | null {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return null;
  const level = p.upgrades[id] ?? 0;
  return level >= def.maxLevel ? null : def.costs[level];
}

export function canBuyUpgrade(p: PlayerProgress, id: UpgradeId): boolean {
  const cost = getUpgradeCost(p, id);
  return cost !== null && p.coins >= cost;
}

/** Buys the next level of an upgrade (mutates `p`). Returns true on success. */
export function buyUpgrade(p: PlayerProgress, id: UpgradeId): boolean {
  const cost = getUpgradeCost(p, id);
  if (cost === null || p.coins < cost) return false;
  p.coins -= cost;
  p.upgrades[id] = (p.upgrades[id] ?? 0) + 1;
  return true;
}

export function getApplianceCost(id: ApplianceId): number | null {
  const def = APPLIANCES.find((a) => a.id === id);
  return def ? def.cost : null;
}

export function canBuyAppliance(p: PlayerProgress, id: ApplianceId): boolean {
  const cost = getApplianceCost(id);
  return cost !== null && p.coins >= cost;
}

/** Buys an automation appliance blueprint (mutates `p`). Returns true on success. */
export function buyAppliance(p: PlayerProgress, id: ApplianceId): boolean {
  const cost = getApplianceCost(id);
  if (cost === null || p.coins < cost) return false;
  p.coins -= cost;
  if (!p.ownedAppliances) p.ownedAppliances = createDefaultAppliances();
  p.ownedAppliances[id] = (p.ownedAppliances[id] ?? 0) + 1;
  return true;
}

/**
 * Applies a finished shift (mutates and returns `p`): adds coins, keeps the best star count
 * for the level, and unlocks the next level when at least 1 star was earned.
 */
export function recordShiftResult(p: PlayerProgress, levelId: number, earnedCoins: number, stars: number): PlayerProgress {
  p.coins += Math.max(0, Math.floor(earnedCoins));
  const s = Math.max(0, Math.min(3, Math.floor(stars)));
  p.levelStars[levelId] = Math.max(p.levelStars[levelId] ?? 0, s);
  if (s >= 1) p.unlockedLevel = Math.max(p.unlockedLevel, Math.min(levelId + 1, LEVELS.length));
  return p;
}

function getStorage(): Storage | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

/** Sanitizes arbitrary parsed data into a valid PlayerProgress (backwards-compatible with older saves). */
export function normalizeProgress(raw: unknown): PlayerProgress {
  const d = createDefaultProgress();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PlayerProgress>;
  if (typeof r.coins === 'number' && Number.isFinite(r.coins)) d.coins = Math.max(0, Math.floor(r.coins));
  if (typeof r.unlockedLevel === 'number') d.unlockedLevel = Math.max(1, Math.min(LEVELS.length, Math.floor(r.unlockedLevel)));
  if (r.levelStars && typeof r.levelStars === 'object') {
    for (const [k, v] of Object.entries(r.levelStars)) {
      const id = Number(k);
      if (Number.isFinite(id) && typeof v === 'number') d.levelStars[id] = Math.max(0, Math.min(3, Math.floor(v)));
    }
  }
  if (r.upgrades && typeof r.upgrades === 'object') {
    for (const u of UPGRADES) d.upgrades[u.id] = clampLevel((r.upgrades as Record<string, unknown>)[u.id], u.maxLevel);
  }
  if (r.ownedAppliances && typeof r.ownedAppliances === 'object') {
    for (const a of APPLIANCES) {
      const rawCount = (r.ownedAppliances as Record<string, unknown>)[a.id];
      if (typeof rawCount === 'number' && Number.isFinite(rawCount)) {
        d.ownedAppliances[a.id] = Math.max(0, Math.min(99, Math.floor(rawCount)));
      }
    }
  }
  if (typeof r.soundEnabled === 'boolean') d.soundEnabled = r.soundEnabled;
  d.customization = normalizeCustomization(r.customization);
  return d;
}

export function loadProgress(): PlayerProgress {
  const ls = getStorage();
  if (!ls) return createDefaultProgress();
  try {
    const txt = ls.getItem(PROGRESS_STORAGE_KEY);
    return txt ? normalizeProgress(JSON.parse(txt)) : createDefaultProgress();
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(p: PlayerProgress): boolean {
  const ls = getStorage();
  if (!ls) return false;
  try {
    ls.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
