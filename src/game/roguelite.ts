import type {
  BlueprintKind,
  BlueprintOffer,
  GameState,
  IngredientType,
  PlayerState,
  RecipeId,
  RestaurantCustomization,
  RunCardDefinition,
  RunCardId,
  RunMainDish,
  RunState,
  StationState,
  StationType,
  UpgradeId,
} from '../types/game';
import {
  LAYOUT_HEIGHT,
  LAYOUT_LEGEND,
  LAYOUT_WIDTH,
  getSpawnPointsFromLayout,
  isWalkableType,
} from './levels';
import { createPot } from './recipes';
import {
  UPGRADES,
  createDefaultUpgrades,
  normalizeCustomization,
} from './upgrades';

export const RUN_MAX_DAYS = 15;
export const RUN_INITIAL_REROLL_COST = 20;
export const RUN_REROLL_COST_STEP = 10;
export const RUN_INITIAL_PLATES = 6;
export const RUN_EXTRA_PLATES_AMOUNT = 4;

export interface RunMainDishDefinition {
  id: RunMainDish;
  name: string;
  subtitle: string;
  recipes: RecipeId[];
}

export const RUN_MAIN_DISHES: RunMainDishDefinition[] = [
  {
    id: 'steak',
    name: 'Izgara Biftek',
    subtitle: 'Az, Orta ve İyi Pişmiş biftek ustalığı',
    recipes: ['steak_rare', 'steak_medium', 'steak_well'],
  },
  {
    id: 'pie',
    name: 'Etli Turta',
    subtitle: 'Hamur + Doğranmış Et → Fırında altın turta',
    recipes: ['pie'],
  },
  {
    id: 'burger',
    name: 'Klasik Burger',
    subtitle: 'Klasik & Peynirli burger servisi',
    recipes: ['burger', 'cheeseburger'],
  },
  {
    id: 'pizza',
    name: 'Odun Ateşi Pizza',
    subtitle: 'Hamur, domates ve peynirle çıtır pizza',
    recipes: ['pizza'],
  },
  {
    id: 'salad',
    name: 'Taze Salata',
    subtitle: 'Hızlı doğrama, seri masa servisi',
    recipes: ['salad'],
  },
  {
    id: 'soup',
    name: 'Domates Çorbası',
    subtitle: 'Tencereyi kaynat, sıcak servis et',
    recipes: ['soup'],
  },
];

export function getRunMainDish(id: RunMainDish): RunMainDishDefinition {
  return RUN_MAIN_DISHES.find((d) => d.id === id) ?? RUN_MAIN_DISHES[0];
}

interface BlueprintCatalogEntry {
  kind: BlueprintKind;
  name: string;
  description: string;
  cost: number;
}

export const BLUEPRINT_CATALOG: BlueprintCatalogEntry[] = [
  {
    kind: 'conveyor',
    name: 'Taşıyıcı Bant',
    description: 'Eşyaları ok yönündeki tezgâha otomatik taşır',
    cost: 60,
  },
  {
    kind: 'safety_hob',
    name: 'Güvenli Ocak',
    description: 'Yemekleri pişirir ama asla yakmaz!',
    cost: 110,
  },
  {
    kind: 'mixer',
    name: 'Otomatik Mikser',
    description: 'Malzemeleri başında beklemeden doğrar',
    cost: 120,
  },
  {
    kind: 'dishwasher',
    name: 'Bulaşık Makinesi',
    description: 'Kirli tabakları otomatik yıkar',
    cost: 130,
  },
  {
    kind: 'extra_table',
    name: 'Ekstra Masa',
    description: 'Salona yeni müşteri masası ekler',
    cost: 80,
  },
  {
    kind: 'extra_stove',
    name: 'Ekstra Ocak',
    description: 'Mutfağa yeni bir ocak ekler',
    cost: 95,
  },
  {
    kind: 'extra_board',
    name: 'Ekstra Kesme Tahtası',
    description: 'Mutfağa yeni bir kesme tahtası ekler',
    cost: 75,
  },
  {
    kind: 'extra_plates',
    name: 'Ekstra Tabak (+4)',
    description: 'Tabak rafına anında +4 temiz tabak ekler',
    cost: 70,
  },
];

const DISH_CRATE_CODES: Record<RunMainDish, string> = {
  steak: 'M',
  pie: 'AM',
  burger: 'BMLCT',
  pizza: 'ATC',
  salad: 'LT',
  soup: 'T',
};

/** Generates a clean 12x9 PlateUp! starter restaurant tailored to `mainDish`. */
export function createRunLayout(mainDish: RunMainDish): string[] {
  const crates = (DISH_CRATE_CODES[mainDish] ?? 'M').padEnd(5, '#');
  return [
    'P,,,,E,,,,,P',
    ',,,U,,,,U,,,',
    ',,,,,,,,,,,,',
    '###J#..#####',
    'K..........S',
    '#..........#',
    '#...1..2...X',
    '#..........#',
    `#${crates}##WR##`,
  ];
}

export const RUN_CARDS: RunCardDefinition[] = [
  {
    id: 'rush_hour',
    title: 'Yoğun Saatler',
    subtitle: '+%25 Bahşiş · Hızlı Dalgalar',
    category: 'rule',
    badge: '+%25 Bahşiş',
  },
  {
    id: 'impatient_guests',
    title: 'Sabırsız Müşteriler',
    subtitle: '+%30 Bahşiş · -%20 Sabır',
    category: 'rule',
    badge: '+%30 Bahşiş',
  },
  {
    id: 'messy_eaters',
    title: 'Dağınık Yiyenler',
    subtitle: '-%15 Müşteri · Yerde Kir Oluşur',
    category: 'rule',
    badge: '-%15 Müşteri',
  },
  {
    id: 'generous_tips',
    title: 'Cömert Gurmeler',
    subtitle: '+%25 Ödül · +%15 Pişirme Süresi',
    category: 'rule',
    badge: '+%25 Ödül',
  },
  {
    id: 'side_salad',
    title: 'Ek Menü: Salata',
    subtitle: '-%15 Müşteri · Taze Salata Eklenir',
    category: 'menu',
    badge: '-%15 Müşteri',
  },
  {
    id: 'side_soup',
    title: 'Ek Menü: Çorba',
    subtitle: '-%15 Müşteri · Domates Çorbası Eklenir',
    category: 'menu',
    badge: '-%15 Müşteri',
  },
  {
    id: 'fast_eaters',
    title: 'Hızlı Yiyenler',
    subtitle: '2× Hızlı Yeme · -%15 Sabır',
    category: 'rule',
    badge: '2× Yeme',
  },
  {
    id: 'double_booking',
    title: 'Telefon Hattı',
    subtitle: 'Çağrı +30 Coin · +2 Müşteri',
    category: 'rule',
    badge: 'Çağrı +30',
  },
];

export function getRunCard(id: RunCardId): RunCardDefinition | undefined {
  return RUN_CARDS.find((c) => c.id === id);
}

/** Scales daily customer count smoothly from Day 1 (4) to Day 15 (18). */
export function getDayCustomerCount(day: number): number {
  const clamped = Math.max(1, Math.min(RUN_MAX_DAYS, Math.floor(day)));
  return clamped + 3;
}

/** Applies active Roguelite card modifiers (-15% per messy/side card, min 2; +2 for double_booking). */
export function getEffectiveDayCustomerCount(run: RunState): number {
  const base = getDayCustomerCount(run.day);
  let reductionFactor = 1;
  for (const card of run.activeCards) {
    if (card === 'messy_eaters' || card === 'side_salad' || card === 'side_soup') {
      reductionFactor *= 0.85;
    }
  }
  let count = Math.max(2, Math.round(base * reductionFactor));
  if (run.activeCards.includes('double_booking')) {
    count += 2;
  }
  return Math.max(2, count);
}

/** Returns 2 distinct unowned PlateUp! cards valid for the current run. */
export function generateCardChoices(run: RunState, seed: number): RunCardId[] {
  const owned = new Set<RunCardId>(run.activeCards);
  const pool: RunCardId[] = RUN_CARDS.map((c) => c.id).filter((id) => {
    if (owned.has(id)) return false;
    if (id === 'side_salad' && run.mainDish === 'salad') return false;
    if (id === 'side_soup' && run.mainDish === 'soup') return false;
    return true;
  });

  const choices: RunCardId[] = [];
  const d = Math.max(1, Math.floor(run.day));
  const s = Math.max(0, Math.floor(seed));
  for (let i = 0; i < 2 && pool.length > 0; i++) {
    const h = hash32(d * 733 + s * 197 + i * 53 + 29);
    const idx = h % pool.length;
    choices.push(pool.splice(idx, 1)[0]);
  }
  return choices;
}

function ensureCrateForIngredient(state: GameState, ingredient: IngredientType): boolean {
  if (state.stations.some((s) => s.type === 'crate' && s.crateIngredient === ingredient)) {
    return true;
  }
  const hasAdjacentKitchenFloor = (s: StationState): boolean => {
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const n = stationAt(state, s.gx + dx, s.gz + dz);
      if (n && n.type === 'floor') return true;
    }
    return false;
  };

  const candidates = state.stations.filter((s) => s.type === 'counter' && hasAdjacentKitchenFloor(s));
  if (candidates.length === 0) return false;

  // Prefer bottom wall counters (next to starter crates), then other kitchen walls, then divider
  candidates.sort((a, b) => {
    const rank = (s: StationState) => (s.gz === state.gridHeight - 1 ? 0 : s.gz >= 4 ? 1 : 2);
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.gz !== b.gz ? b.gz - a.gz : a.gx - b.gx;
  });

  const target = candidates[0];
  target.type = 'crate';
  target.id = `crate_${target.gx}_${target.gz}`;
  target.crateIngredient = ingredient;
  target.item = null;
  target.progress = 0;
  target.burnProgress = 0;
  target.isWarning = false;
  target.isActive = false;
  delete target.dir;
  return true;
}

/**
 * Applies a chosen PlateUp! Roguelite card, mutates kitchen stations for side menus if needed,
 * generates the day's 3 fresh blueprints, and transitions to `prep` phase.
 */
export function applyRunCard(state: GameState, cardId: RunCardId): boolean {
  const run = state.run;
  if (!run || !run.active) return false;
  if (!getRunCard(cardId)) return false;
  if (run.activeCards.includes(cardId)) return false;

  run.activeCards.push(cardId);
  run.pendingCards = [];

  if (cardId === 'side_salad') {
    if (!state.allowedRecipes.includes('salad')) {
      state.allowedRecipes.push('salad');
    }
    ensureCrateForIngredient(state, 'lettuce');
    ensureCrateForIngredient(state, 'tomato');
  } else if (cardId === 'side_soup') {
    if (!state.allowedRecipes.includes('soup')) {
      state.allowedRecipes.push('soup');
    }
    ensureCrateForIngredient(state, 'tomato');
    const hasPot = state.stations.some((s) => s.item?.kind === 'pot');
    if (!hasPot) {
      const emptyStove = state.stations.find(
        (s) => (s.type === 'stove' || s.type === 'safety_hob') && s.item === null,
      );
      const anyStove = emptyStove ?? state.stations.find((s) => s.type === 'stove' || s.type === 'safety_hob');
      if (anyStove) {
        anyStove.item = createPot();
        anyStove.progress = 0;
        anyStove.burnProgress = 0;
        anyStove.isWarning = false;
        anyStove.isActive = false;
      }
    }
  }

  run.pendingPlacement = null;
  run.blueprints = generateBlueprintOffers(run.day, 0);
  run.customersTotal = getEffectiveDayCustomerCount(run);
  state.phase = 'prep';
  return true;
}

function hash32(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Returns 3 deterministic blue Blueprint Envelopes for `(day, seed)`. */
export function generateBlueprintOffers(day: number, seed: number): BlueprintOffer[] {
  const pool = [...BLUEPRINT_CATALOG];
  const offers: BlueprintOffer[] = [];
  const d = Math.max(1, Math.floor(day));
  const s = Math.max(0, Math.floor(seed));

  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const h = hash32(d * 997 + s * 131 + i * 37 + 17);
    const idx = h % pool.length;
    const entry = pool.splice(idx, 1)[0];
    offers.push({
      id: `bp_d${d}_s${s}_${i}_${entry.kind}`,
      kind: entry.kind,
      name: entry.name,
      description: entry.description,
      cost: entry.cost,
      purchased: false,
    });
  }
  return offers;
}

function normalizeUpgradeRecord(upgrades?: Partial<Record<UpgradeId, number>>): Record<UpgradeId, number> {
  const rec = createDefaultUpgrades();
  if (!upgrades) return rec;
  for (const u of UPGRADES) {
    const raw = upgrades[u.id];
    const v = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 0;
    rec[u.id] = Math.max(0, Math.min(u.maxLevel, v));
  }
  return rec;
}

function buildStations(layout: string[], includePot: boolean): StationState[] {
  const stations: StationState[] = [];
  let potPlaced = false;
  for (let gz = 0; gz < LAYOUT_HEIGHT; gz++) {
    const row = layout[gz] ?? '';
    for (let gx = 0; gx < LAYOUT_WIDTH; gx++) {
      const code = row[gx] ?? '#';
      const cell = LAYOUT_LEGEND[code] ?? { type: 'counter' as StationType };
      const s: StationState = {
        id: `${cell.type}_${gx}_${gz}`,
        gx,
        gz,
        type: cell.type,
        item: null,
        plateCount: cell.type === 'plate_rack' ? RUN_INITIAL_PLATES : 0,
        progress: 0,
        burnProgress: 0,
        isWarning: false,
        isActive: false,
      };
      if (cell.crate) s.crateIngredient = cell.crate;
      if (cell.dir !== undefined) s.dir = cell.dir;
      if (includePot && !potPlaced && (cell.type === 'stove' || cell.type === 'safety_hob')) {
        s.item = createPot();
        potPlaced = true;
      }
      stations.push(s);
    }
  }
  return stations;
}

function makeResetPlayer(old: PlayerState, spawn: { x: number; z: number }): PlayerState {
  return {
    id: old.id,
    name: old.name,
    colorIndex: old.colorIndex,
    x: spawn.x,
    z: spawn.z,
    rotY: Math.PI,
    isMoving: false,
    carrying: null,
    targetStationId: null,
    actionContext: 'NONE',
    isWorking: false,
    dashTimer: 0,
    dashCooldown: 0,
  };
}

/**
 * Starts a new 15-day PlateUp! Roguelite run on Day 1 in `prep` phase so players
 * can inspect/rearrange their starter restaurant before clicking "Günü Başlat".
 */
export function startRogueliteRun(
  state: GameState,
  mainDish: RunMainDish,
  maxHearts: 1 | 3 = 3,
  upgrades?: Partial<Record<UpgradeId, number>>,
  customization?: Partial<RestaurantCustomization>,
): void {
  const dishDef = getRunMainDish(mainDish);
  const layout = createRunLayout(mainDish);
  const normalizedUpgrades = normalizeUpgradeRecord(upgrades ?? state.upgrades);
  const cust = normalizeCustomization(
    customization ?? {
      restaurantName: state.restaurantName,
      themeOverride: state.theme,
      counterStyle: state.counterStyle,
      chefs: [{ ...state.chefCustomizations[0] }, { ...state.chefCustomizations[1] }],
      customLayouts: {},
    },
  );
  const spawns = getSpawnPointsFromLayout(layout);
  const theme = cust.themeOverride === 'level' ? 'bistro' : cust.themeOverride;

  const players: Record<string, PlayerState> = {};
  const existingIds = Object.keys(state.players).sort();
  if (existingIds.length === 0) {
    players.p1 = {
      id: 'p1',
      name: 'Şef 1',
      colorIndex: 0,
      x: spawns[0].x,
      z: spawns[0].z,
      rotY: Math.PI,
      isMoving: false,
      carrying: null,
      targetStationId: null,
      actionContext: 'NONE',
      isWorking: false,
      dashTimer: 0,
      dashCooldown: 0,
    };
  } else {
    for (const id of existingIds) {
      const old = state.players[id];
      players[id] = makeResetPlayer(old, spawns[old.colorIndex]);
    }
  }

  state.gridWidth = LAYOUT_WIDTH;
  state.gridHeight = LAYOUT_HEIGHT;
  state.levelId = 1;
  state.levelName = dishDef.name;
  state.restaurantName = cust.restaurantName;
  state.theme = theme;
  state.counterStyle = cust.counterStyle;
  state.chefCustomizations = [{ ...cust.chefs[0] }, { ...cust.chefs[1] }];
  state.allowedRecipes = [...dishDef.recipes];
  state.starThresholds = [150, 300, 500];
  state.earnedStars = 0;
  state.upgrades = normalizedUpgrades;
  state.phase = 'prep';
  state.elapsedTime = 0;
  state.dayDuration = 180;
  state.timeRemaining = 180;
  state.score = 0;
  state.tips = 0;
  state.combo = 0;
  state.ordersCompleted = 0;
  state.ordersFailed = 0;
  state.players = players;
  state.stations = buildStations(layout, dishDef.recipes.includes('soup'));
  state.orders = [];
  state.customers = [];
  state.messes = [];
  state.pendingPlateReturns = [];
  state.events = [];
  state.sfxQueue = [];
  state.run = {
    active: true,
    day: 1,
    maxDays: RUN_MAX_DAYS,
    mainDish,
    hearts: maxHearts,
    maxHearts,
    customersTotal: getDayCustomerCount(1),
    customersSpawned: 0,
    customersServed: 0,
    runCoins: 0,
    blueprints: generateBlueprintOffers(1, 0),
    cabinetBlueprint: null,
    rerollCost: RUN_INITIAL_REROLL_COST,
    pendingPlacement: null,
    activeCards: [],
    pendingCards: [],
  };
}

/** Transitions a Roguelite run from `prep` into `playing` for the current day. */
export function beginRunDay(state: GameState): void {
  const run = state.run;
  if (!run || !run.active) return;

  // Count total plates currently in the restaurant so extra_plates upgrades persist across days
  let totalPlates = 0;
  for (const s of state.stations) {
    if (s.type === 'plate_rack' || s.type === 'plate_return') totalPlates += s.plateCount;
    if (s.item?.kind === 'plate') totalPlates += 1;
  }
  for (const p of Object.values(state.players)) {
    if (p.carrying?.kind === 'plate') totalPlates += 1;
  }

  // Clear residual items, dirty plates, and progress on all stations
  let hasSoupPot = false;
  for (const s of state.stations) {
    s.item = null;
    s.progress = 0;
    s.burnProgress = 0;
    s.isWarning = false;
    s.isActive = false;
    if (s.type === 'plate_return') s.plateCount = 0;
    if (s.type === 'plate_rack') {
      s.plateCount = Math.max(RUN_INITIAL_PLATES, totalPlates);
    }
  }

  // Ensure soup pot is placed on a stove/safety_hob when soup is on the menu
  if (state.allowedRecipes.includes('soup')) {
    const stove = state.stations.find((s) => s.type === 'stove' || s.type === 'safety_hob');
    if (stove && !hasSoupPot) {
      stove.item = createPot();
      hasSoupPot = true;
    }
  }

  // Reset player carried items and ensure they stand on valid kitchen floor tiles
  const floorTiles = state.stations.filter((s) => s.type === 'floor');
  const defaultSpawns = [
    { x: 4.5, z: 6.5 },
    { x: 7.5, z: 6.5 },
  ];
  for (const id of Object.keys(state.players).sort()) {
    const p = state.players[id];
    const preferred = defaultSpawns[p.colorIndex] ?? defaultSpawns[0];
    const prefStation = state.stations.find(
      (s) => s.gx === Math.floor(preferred.x) && s.gz === Math.floor(preferred.z) && isWalkableType(s.type),
    );
    const fallback = floorTiles[p.colorIndex] ?? floorTiles[0];
    const pos = prefStation
      ? preferred
      : fallback
        ? { x: fallback.gx + 0.5, z: fallback.gz + 0.5 }
        : preferred;
    state.players[id] = makeResetPlayer(p, pos);
  }

  state.orders = [];
  state.customers = [];
  state.messes = [];
  state.pendingPlateReturns = [];
  state.events = [];
  state.elapsedTime = 0;
  state.timeRemaining = state.dayDuration;

  run.customersSpawned = 0;
  run.customersServed = 0;
  run.customersTotal = getEffectiveDayCustomerCount(run);
  run.pendingPlacement = null;
  run.pendingCards = [];

  state.phase = 'playing';
}

/**
 * Purchases an unpurchased blueprint offer (from `run.blueprints` or `run.cabinetBlueprint`).
 * `extra_plates` immediately adds +4 plates to the plate rack; all other blueprints set `pendingPlacement`.
 */
export function buyBlueprint(state: GameState, offerId: string): boolean {
  const run = state.run;
  if (!run || !run.active || state.phase !== 'prep') return false;

  let fromCabinet = false;
  let offer = run.blueprints.find((o) => o.id === offerId && !o.purchased);
  if (!offer && run.cabinetBlueprint && run.cabinetBlueprint.id === offerId && !run.cabinetBlueprint.purchased) {
    offer = run.cabinetBlueprint;
    fromCabinet = true;
  }
  if (!offer) return false;
  if (offer.kind !== 'extra_plates' && run.pendingPlacement !== null) return false;
  if (run.runCoins < offer.cost) return false;

  run.runCoins -= offer.cost;
  if (fromCabinet) {
    run.cabinetBlueprint = null;
  } else {
    offer.purchased = true;
  }

  if (offer.kind === 'extra_plates') {
    const rack = state.stations.find((s) => s.type === 'plate_rack');
    if (rack) rack.plateCount += RUN_EXTRA_PLATES_AMOUNT;
  } else {
    run.pendingPlacement = offer.kind;
  }
  return true;
}

/** Convenience helper to purchase the blueprint currently stored in the cabinet. */
export function buyCabinetBlueprint(state: GameState): boolean {
  const cab = state.run?.cabinetBlueprint;
  if (!cab) return false;
  return buyBlueprint(state, cab.id);
}

/** Spends `run.rerollCost` to generate 3 fresh unpurchased blueprint envelopes (increases rerollCost by +10). */
export function rerollRunBlueprints(state: GameState): boolean {
  const run = state.run;
  if (!run || !run.active || state.phase !== 'prep') return false;
  if (run.runCoins < run.rerollCost) return false;

  run.runCoins -= run.rerollCost;
  run.rerollCost += RUN_REROLL_COST_STEP;
  const seed = Math.max(1, Math.floor((run.rerollCost - RUN_INITIAL_REROLL_COST) / RUN_REROLL_COST_STEP));
  run.blueprints = generateBlueprintOffers(run.day, seed);
  return true;
}

/** Saves an unpurchased blueprint envelope into the persistent Filing Cabinet for future days. */
export function storeBlueprintInCabinet(state: GameState, offerId: string): boolean {
  const run = state.run;
  if (!run || !run.active || state.phase !== 'prep') return false;

  const offer = run.blueprints.find((o) => o.id === offerId && !o.purchased);
  if (!offer) return false;

  run.cabinetBlueprint = { ...offer, purchased: false };
  offer.purchased = true;
  return true;
}

const FUNCTIONAL_STATION_TYPES = new Set<StationType>([
  'cutting_board',
  'stove',
  'safety_hob',
  'mixer',
  'dishwasher',
  'conveyor',
  'sink',
  'plate_rack',
  'plate_return',
  'serving_window',
  'trash',
  'table',
  'crate',
  'booking_desk',
]);

function stationAt(state: GameState, gx: number, gz: number): StationState | undefined {
  if (gx < 0 || gz < 0 || gx >= state.gridWidth || gz >= state.gridHeight) return undefined;
  const idx = gz * state.gridWidth + gx;
  const s = state.stations[idx];
  if (s && s.gx === gx && s.gz === gz) return s;
  return state.stations.find((t) => t.gx === gx && t.gz === gz);
}

/**
 * BFS reachability check over `state.stations` to ensure no chef, table, door,
 * or functional station becomes trapped or unreachable.
 */
function validateRunStationConnectivity(state: GameState): { ok: boolean; reason?: string } {
  const floorTile = state.stations.find((s) => s.type === 'floor');
  if (!floorTile) return { ok: false, reason: 'Mutfak zemini bulunamadı!' };

  const startTile = (() => {
    const p1 = state.players.p1;
    if (p1) {
      const s = stationAt(state, Math.floor(p1.x), Math.floor(p1.z));
      if (s && isWalkableType(s.type)) return s;
    }
    return floorTile;
  })();

  const reached = new Set<string>();
  const queue: Array<{ gx: number; gz: number }> = [{ gx: startTile.gx, gz: startTile.gz }];
  reached.add(`${startTile.gx},${startTile.gz}`);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      const key = `${nx},${nz}`;
      if (reached.has(key)) continue;
      const next = stationAt(state, nx, nz);
      if (!next || !isWalkableType(next.type)) continue;
      reached.add(key);
      queue.push({ gx: nx, gz: nz });
    }
  }

  const isAdjacentToReached = (gx: number, gz: number): boolean =>
    reached.has(`${gx + 1},${gz}`) ||
    reached.has(`${gx - 1},${gz}`) ||
    reached.has(`${gx},${gz + 1}`) ||
    reached.has(`${gx},${gz - 1}`);

  // All chefs must remain reachable from each other
  for (const p of Object.values(state.players)) {
    const pgx = Math.floor(p.x);
    const pgz = Math.floor(p.z);
    if (!reached.has(`${pgx},${pgz}`)) {
      return { ok: false, reason: 'Şeflerden biri sıkışıyor!' };
    }
  }

  // Door must remain connected to dining/kitchen walkable space
  const door = state.stations.find((s) => s.type === 'door');
  if (!door || !isAdjacentToReached(door.gx, door.gz)) {
    return { ok: false, reason: 'Giriş kapısı yolu kapanıyor!' };
  }

  // Every functional station must be reachable, and every table must have a reachable north dining_floor seat
  for (const s of state.stations) {
    if (FUNCTIONAL_STATION_TYPES.has(s.type) && !isAdjacentToReached(s.gx, s.gz)) {
      return { ok: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };
    }
    if (s.type === 'table') {
      const north = stationAt(state, s.gx, s.gz - 1);
      if (!north || north.type !== 'dining_floor' || !reached.has(`${north.gx},${north.gz}`)) {
        return { ok: false, reason: 'Masaların kuzeyinde ulaşılabilir müşteri sandalyesi olmalı!' };
      }
    }
  }

  return { ok: true };
}

function blueprintToStationType(kind: BlueprintKind): StationType | null {
  switch (kind) {
    case 'conveyor':
      return 'conveyor';
    case 'mixer':
      return 'mixer';
    case 'dishwasher':
      return 'dishwasher';
    case 'safety_hob':
      return 'safety_hob';
    case 'extra_stove':
      return 'stove';
    case 'extra_board':
      return 'cutting_board';
    case 'extra_table':
      return 'table';
    default:
      return null;
  }
}

/**
 * Places `state.run.pendingPlacement` at grid coordinates `(gx, gz)` during `prep` phase.
 * - `extra_table` requires a `dining_floor` tile with an open north `dining_floor` seat.
 * - Kitchen appliances/stations require a plain `counter` (`#`) tile.
 * Validates with BFS so no chef, door, table, or station gets trapped.
 */
export function placeRunBlueprintAt(state: GameState, gx: number, gz: number): { ok: boolean; reason?: string } {
  const run = state.run;
  if (!run || !run.active || state.phase !== 'prep') {
    return { ok: false, reason: 'Sadece hazırlık fazında yerleştirilebilir!' };
  }
  const kind = run.pendingPlacement;
  if (!kind) {
    return { ok: false, reason: 'Yerleştirilecek plan yok!' };
  }
  if (kind === 'extra_plates') {
    run.pendingPlacement = null;
    return { ok: true };
  }
  if (!Number.isInteger(gx) || !Number.isInteger(gz)) {
    return { ok: false, reason: 'Geçersiz karo!' };
  }

  const target = stationAt(state, gx, gz);
  if (!target) return { ok: false, reason: 'Harita sınırları dışında!' };

  const newType = blueprintToStationType(kind);
  if (!newType) return { ok: false, reason: 'Geçersiz plan türü!' };

  if (kind === 'extra_table') {
    if (target.type !== 'dining_floor') {
      return { ok: false, reason: 'Masa sadece yemek salonu zeminine yerleştirilebilir!' };
    }
    const north = stationAt(state, gx, gz - 1);
    if (!north || north.type !== 'dining_floor') {
      return { ok: false, reason: 'Masanın kuzeyinde boş sandalye alanı olmalı!' };
    }
    const south = stationAt(state, gx, gz + 1);
    if (south && south.type === 'table') {
      return { ok: false, reason: 'Alttaki masanın sandalyesini kapatır!' };
    }
  } else {
    if (target.type !== 'counter') {
      return { ok: false, reason: 'Cihazlar sadece boş tezgâhlara yerleştirilebilir!' };
    }
  }

  // Tentatively apply and verify BFS connectivity
  const prevType = target.type;
  const prevId = target.id;
  const prevDir = target.dir;

  target.type = newType;
  target.id = `${newType}_${gx}_${gz}`;
  if (newType === 'conveyor') target.dir = 0;
  else delete target.dir;

  const check = validateRunStationConnectivity(state);
  if (!check.ok) {
    target.type = prevType;
    target.id = prevId;
    if (prevDir !== undefined) target.dir = prevDir;
    else delete target.dir;
    return check;
  }

  target.item = null;
  target.progress = 0;
  target.burnProgress = 0;
  target.isWarning = false;
  target.isActive = false;
  run.pendingPlacement = null;
  return { ok: true };
}

/**
 * Safely swaps two stations during Roguelite `prep` phase (validating with BFS).
 * Locks the entrance door (`door`) and outer border kitchen floor safety.
 */
export function swapRunStations(
  state: GameState,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { ok: boolean; reason?: string } {
  if (!state.run?.active || state.phase !== 'prep') {
    return { ok: false, reason: 'Sadece hazırlık fazında düzenlenebilir!' };
  }
  if (ax === bx && az === bz) return { ok: true };
  const a = stationAt(state, ax, az);
  const b = stationAt(state, bx, bz);
  if (!a || !b) return { ok: false, reason: 'Geçersiz karo!' };
  if (a.type === 'door' || b.type === 'door') {
    return { ok: false, reason: 'Giriş kapısı taşınamaz!' };
  }

  const isBorder = (x: number, z: number) =>
    x === 0 || z === 0 || x === state.gridWidth - 1 || z === state.gridHeight - 1;
  if ((isBorder(ax, az) && b.type === 'floor') || (isBorder(bx, bz) && a.type === 'floor')) {
    return { ok: false, reason: 'Dış duvarlarda boş mutfak zemini olamaz!' };
  }

  // Snapshot and swap visual/functional properties
  const snapA = { ...a };
  const snapB = { ...b };

  const applyProps = (dst: StationState, src: StationState, gx: number, gz: number) => {
    dst.type = src.type;
    dst.id = `${src.type}_${gx}_${gz}`;
    dst.crateIngredient = src.crateIngredient;
    dst.dir = src.dir;
    dst.item = src.item;
    dst.plateCount = src.plateCount;
    dst.progress = 0;
    dst.burnProgress = 0;
    dst.isWarning = false;
    dst.isActive = false;
  };

  applyProps(a, snapB, ax, az);
  applyProps(b, snapA, bx, bz);

  const check = validateRunStationConnectivity(state);
  if (!check.ok) {
    applyProps(a, snapA, ax, az);
    applyProps(b, snapB, bx, bz);
    return check;
  }

  return { ok: true };
}
