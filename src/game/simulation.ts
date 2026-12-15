import type {
  ActionContext,
  CustomerState,
  GameEvent,
  GameState,
  IngredientItem,
  ItemState,
  MessState,
  OrderState,
  PlateItem,
  PlayerInput,
  PlayerState,
  PotItem,
  RecipeId,
  RestaurantCustomization,
  RunCardId,
  SfxType,
  StationDirection,
  StationState,
  StationType,
  UpgradeId,
} from '../types/game';
import {
  LAYOUT_LEGEND,
  getLevel,
  getSpawnPoints,
  getSpawnPointsFromLayout,
  isWalkableType,
  validateCustomLayout,
} from './levels';
import {
  RECIPES,
  addIngredientToPlate,
  addToPot,
  canAddIngredientToPlate,
  canAddToPot,
  canChop,
  canCombineForPie,
  canCook,
  canCookPot,
  canPourPotToPlate,
  cookResult,
  createPot,
  emptyPot,
  getNextSteakStage,
  isCookedStoveItem,
  pourPotToPlate,
  recipeSatisfiesOrder,
} from './recipes';
import {
  RUN_INITIAL_REROLL_COST,
  generateBlueprintOffers,
  generateCardChoices,
  getEffectiveDayCustomerCount,
} from './roguelite';
import {
  UPGRADES,
  createDefaultUpgrades,
  getUpgradeMultipliers,
  normalizeCustomization,
} from './upgrades';

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------
export const GRID_WIDTH = 12;
export const GRID_HEIGHT = 9;
export const PLAYER_SPEED = 3.8; // tiles / second
export const PLAYER_RADIUS = 0.32;
export const INTERACT_RANGE = 1.15; // max distance player center -> station tile center
export const FACING_MIN_DOT = 0.35;
export const CHOP_TIME = 1.5;
export const WASH_TIME = 1.8;
export const COOK_TIME = 4.5;
export const STEAK_STAGE_TIME = 2.6;
export const POT_COOK_TIME = 5.0;
export const BURN_TIME = 6.0;
export const BOOKING_DESK_BONUS = 15;
export const MESS_SLOW_MULT = 0.55;
export const MESS_CLEAN_TIME = 1.1;
export const MIXER_CHOP_TIME = 2.0;
export const DISHWASHER_WASH_TIME = 2.2;
export const CONVEYOR_TIME = 0.85;
export const DASH_DURATION = 0.18;
export const DASH_COOLDOWN = 1.35;
export const DASH_SPEED_MULT = 2.4;
export const PLATE_RETURN_DELAY = 6.0;
export const ORDER_SPAWN_INTERVAL = 11;
export const MAX_ORDERS = 4;
export const INITIAL_ORDERS = 2;
export const INITIAL_PLATES = 6;
export const EVENT_LIFETIME = 4;
const MAX_SFX_QUEUE = 64;

// Customers (PlateUp!-style dining room)
export const CUSTOMER_SPEED = 2.4; // tiles / second
export const CUSTOMER_FIRST_SPAWN = 0.5; // seconds into the shift
export const CUSTOMER_SPAWN_INTERVAL = 7.5;
export const CUSTOMER_EAT_TIME = 4.5;
/** Seated customer z = table.gz + CUSTOMER_SEAT_OFFSET_Z (north side of the table, facing south). */
export const CUSTOMER_SEAT_OFFSET_Z = -0.32;
export const CUSTOMER_COLOR_COUNT = 6;

/** Fallback spawn points by colorIndex (P1 coral, P2 teal). */
export const SPAWN_POINTS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 4.5, z: 6.5 },
  { x: 7.5, z: 6.5 },
];

/**
 * Coordinate conventions (for renderers):
 * - Tile (gx, gz) covers world [gx, gx+1] x [gz, gz+1]; its center is (gx + 0.5, gz + 0.5).
 * - gz = 0 is the top row (serving window), gz grows "down" toward the camera.
 * - Player facing vector = (sin(rotY), cos(rotY)) in (x, z), i.e. three.js rotation.y.
 */

// ---------------------------------------------------------------------------
// Stations & Players
// ---------------------------------------------------------------------------
function makeStationsFromLayout(layout: string[], includePot: boolean): StationState[] {
  const stations: StationState[] = [];
  let potPlaced = false;
  for (let gz = 0; gz < GRID_HEIGHT; gz++) {
    const row = layout[gz] ?? '';
    for (let gx = 0; gx < GRID_WIDTH; gx++) {
      const code = row[gx] ?? '#';
      const cell = LAYOUT_LEGEND[code] ?? { type: 'counter' as StationType };
      const s: StationState = {
        id: `${cell.type}_${gx}_${gz}`,
        gx,
        gz,
        type: cell.type,
        item: null,
        plateCount: cell.type === 'plate_rack' ? INITIAL_PLATES : 0,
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

export function createPlayer(
  id: string,
  name: string,
  colorIndex: 0 | 1,
  spawn?: { x: number; z: number },
): PlayerState {
  const pos = spawn ?? SPAWN_POINTS[colorIndex];
  return {
    id,
    name,
    colorIndex,
    x: pos.x,
    z: pos.z,
    rotY: Math.PI, // facing the serving window (-z)
    isMoving: false,
    carrying: null,
    targetStationId: null,
    actionContext: 'NONE',
    isWorking: false,
    dashTimer: 0,
    dashCooldown: 0,
  };
}

/** Adds (or replaces) a player at the current level's spawn point for its color. */
export function addPlayer(state: GameState, id: string, name: string, colorIndex: 0 | 1): PlayerState {
  const spawn = getSpawnPoints(getLevel(state.levelId))[colorIndex];
  const p = createPlayer(id, name, colorIndex, spawn);
  state.players[id] = p;
  return p;
}

export function removePlayer(state: GameState, id: string): void {
  delete state.players[id];
}

// ---------------------------------------------------------------------------
// Orders & Stars (deterministic, derived purely from state)
// ---------------------------------------------------------------------------
function hash32(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Recipe for the n-th order spawned this shift. Cycles through allowedRecipes first for onboarding. */
export function recipeForOrderIndex(index: number, allowedRecipes: RecipeId[] = ['salad', 'burger']): RecipeId {
  const pool: RecipeId[] = allowedRecipes.length > 0 ? allowedRecipes : ['salad'];
  if (index < pool.length) return pool[index];
  return pool[hash32(index) % pool.length];
}

function hasRunCard(state: GameState | undefined, cardId: RunCardId): boolean {
  return Boolean(state?.run?.active && state.run.activeCards.includes(cardId));
}

function getEffectiveReward(state: GameState, baseReward: number): number {
  return hasRunCard(state, 'generous_tips') ? Math.round(baseReward * 1.25) : baseReward;
}

function spawnOrder(state: GameState): OrderState {
  const index = state.ordersCompleted + state.ordersFailed + state.orders.length;
  const recipe = RECIPES[recipeForOrderIndex(index, state.allowedRecipes)];
  const order: OrderState = {
    id: `order_${index}`,
    recipeId: recipe.id,
    timeLeft: recipe.timeLimit,
    maxTime: recipe.timeLimit,
    reward: getEffectiveReward(state, recipe.reward),
  };
  state.orders.push(order);
  return order;
}

export function computeEarnedStars(score: number, thresholds: [number, number, number]): number {
  if (score >= thresholds[2]) return 3;
  if (score >= thresholds[1]) return 2;
  if (score >= thresholds[0]) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// State creation
// ---------------------------------------------------------------------------
function resolveLevelLayout(levelId: number, customization: RestaurantCustomization): string[] {
  const level = getLevel(levelId);
  const custom = customization.customLayouts[level.id];
  if (custom && validateCustomLayout(custom, level).valid) {
    return custom;
  }
  return level.layout;
}

export function createInitialState(
  levelId = 1,
  upgrades?: Partial<Record<UpgradeId, number>>,
  customization?: Partial<RestaurantCustomization>,
): GameState {
  const level = getLevel(levelId);
  const normalizedUpgrades = normalizeUpgradeRecord(upgrades);
  const cust = normalizeCustomization(customization);
  const activeLayout = resolveLevelLayout(level.id, cust);
  const mult = getUpgradeMultipliers(normalizedUpgrades);
  const dayDuration = level.dayDuration + mult.extraTime;
  const spawns = getSpawnPointsFromLayout(activeLayout);
  const theme = cust.themeOverride === 'level' ? level.theme : cust.themeOverride;

  const state: GameState = {
    gridWidth: GRID_WIDTH,
    gridHeight: GRID_HEIGHT,
    levelId: level.id,
    levelName: level.name,
    restaurantName: cust.restaurantName,
    theme,
    counterStyle: cust.counterStyle,
    chefCustomizations: [{ ...cust.chefs[0] }, { ...cust.chefs[1] }],
    allowedRecipes: [...level.allowedRecipes],
    starThresholds: [...level.starThresholds] as [number, number, number],
    earnedStars: 0,
    upgrades: normalizedUpgrades,
    phase: 'menu',
    elapsedTime: 0,
    timeRemaining: dayDuration,
    dayDuration,
    score: 0,
    tips: 0,
    combo: 0,
    ordersCompleted: 0,
    ordersFailed: 0,
    players: { p1: createPlayer('p1', 'Şef 1', 0, spawns[0]) },
    stations: makeStationsFromLayout(activeLayout, level.allowedRecipes.includes('soup')),
    orders: [],
    customers: [],
    messes: [],
    pendingPlateReturns: [],
    events: [],
    sfxQueue: [],
  };
  // Legacy kitchens without dining tables get abstract ticket orders; restaurants get customers.
  if (!hasDiningTables(state)) {
    for (let i = 0; i < INITIAL_ORDERS; i++) spawnOrder(state);
  }
  return state;
}

/** Resets the shift for `levelId` (default: current level), preserves connected players, and enters `playing`. */
export function startGame(
  state: GameState,
  levelId?: number,
  upgrades?: Partial<Record<UpgradeId, number>>,
  customization?: Partial<RestaurantCustomization>,
): void {
  const targetLevelId = levelId ?? state.levelId;
  const targetUpgrades = upgrades ?? state.upgrades;
  const effectiveCustomization: Partial<RestaurantCustomization> = customization ?? {
    restaurantName: state.restaurantName,
    themeOverride: levelId === undefined ? state.theme : 'level',
    counterStyle: state.counterStyle,
    chefs: [{ ...state.chefCustomizations[0] }, { ...state.chefCustomizations[1] }],
    customLayouts: {},
  };
  const fresh = createInitialState(targetLevelId, targetUpgrades, effectiveCustomization);
  const cust = normalizeCustomization(effectiveCustomization);
  const spawns = getSpawnPointsFromLayout(resolveLevelLayout(fresh.levelId, cust));
  const players: Record<string, PlayerState> = {};
  for (const id of Object.keys(state.players).sort()) {
    const old = state.players[id];
    players[id] = createPlayer(old.id, old.name, old.colorIndex, spawns[old.colorIndex]);
  }
  Object.assign(state, fresh, { players, phase: 'playing' as const });
  delete state.run;
}

/**
 * Updates `state` in place for live 3D preview in menu/design mode (level layout, theme,
 * counter style, restaurant name, and chef cosmetics) without leaving the current phase.
 */
export function applyCustomizationPreview(
  state: GameState,
  levelId: number,
  customization: Partial<RestaurantCustomization>,
): void {
  const prevPhase = state.phase;
  const cust = normalizeCustomization(customization);
  const fresh = createInitialState(levelId, state.upgrades, cust);
  const spawns = getSpawnPointsFromLayout(resolveLevelLayout(fresh.levelId, cust));
  const players: Record<string, PlayerState> = {};
  for (const id of Object.keys(state.players).sort()) {
    const old = state.players[id];
    players[id] = createPlayer(old.id, old.name, old.colorIndex, spawns[old.colorIndex]);
  }
  Object.assign(state, fresh, { players, phase: prevPhase });
  delete state.run;
}

/** Convenience helper to drain queued SFX from `state.sfxQueue`. */
export function drainSfxQueue(state: GameState): SfxType[] {
  return state.sfxQueue.splice(0, state.sfxQueue.length);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function getStation(state: GameState, gx: number, gz: number): StationState | undefined {
  if (gx < 0 || gz < 0 || gx >= state.gridWidth || gz >= state.gridHeight) return undefined;
  const s = state.stations[gz * state.gridWidth + gx];
  if (s && s.gx === gx && s.gz === gz) return s;
  return state.stations.find((t) => t.gx === gx && t.gz === gz);
}

export function getStationById(state: GameState, id: string | null): StationState | undefined {
  if (!id) return undefined;
  return state.stations.find((s) => s.id === id);
}

function isSolid(state: GameState, gx: number, gz: number): boolean {
  const s = getStation(state, gx, gz);
  return !s || !isWalkableType(s.type);
}

export function hasDiningTables(state: GameState): boolean {
  return state.stations.some((s) => s.type === 'table');
}

export function getCustomerAtTable(state: GameState, tableId: string): CustomerState | undefined {
  return state.customers.find((c) => c.tableStationId === tableId);
}

function pushEvent(state: GameState, type: GameEvent['type'], text: string, s?: StationState): void {
  state.events.push({
    id: `ev_${Math.round(state.elapsedTime * 1000)}_${state.events.length}_${type}`,
    type,
    text,
    x: s ? s.gx + 0.5 : undefined,
    z: s ? s.gz + 0.5 : undefined,
    createdAt: state.elapsedTime,
  });
}

function pushSfx(state: GameState, sfx: SfxType): void {
  state.sfxQueue.push(sfx);
  if (state.sfxQueue.length > MAX_SFX_QUEUE) {
    state.sfxQueue.splice(0, state.sfxQueue.length - MAX_SFX_QUEUE);
  }
}

function resetStationWork(s: StationState): void {
  s.progress = 0;
  s.burnProgress = 0;
  s.isWarning = false;
  s.isActive = false;
}

function takeItem(s: StationState): ItemState | null {
  const item = s.item;
  s.item = null;
  resetStationWork(s);
  return item;
}

function placeItem(s: StationState, item: ItemState): void {
  s.item = item;
  resetStationWork(s);
  // Cooked terminal items or cooked pot dropped back on a stove resume burn countdown (safety_hob stays safe).
  // Multi-stage steaks that can still cook further (rare/medium) start their next stage from progress = 0.
  if (s.type === 'stove' || s.type === 'safety_hob') {
    if (item.kind === 'ingredient' && item.prep === 'cooked' && !canCook(item)) s.progress = 1;
    else if (item.kind === 'pot' && item.prep === 'cooked') s.progress = 1;
  }
}

function newPlate(dirty: boolean): PlateItem {
  return { kind: 'plate', dirty, contents: [] };
}

function isCleanPlate(item: ItemState | null): item is PlateItem {
  return !!item && item.kind === 'plate' && !item.dirty;
}

function isDirtyPlate(item: ItemState | null): item is PlateItem {
  return !!item && item.kind === 'plate' && item.dirty;
}

function isPot(item: ItemState | null): item is PotItem {
  return !!item && item.kind === 'pot';
}

/** Whether `item` may be set down on an empty station of this type. */
function canPlaceOn(s: StationState, item: ItemState): boolean {
  switch (s.type) {
    case 'counter':
    case 'conveyor':
      return true;
    case 'cutting_board':
      return item.kind === 'ingredient';
    case 'mixer':
      return canChop(item);
    case 'stove':
    case 'safety_hob':
      if (item.kind === 'pot') return true;
      return canCook(item) || isCookedStoveItem(item);
    case 'sink':
    case 'dishwasher':
      return isDirtyPlate(item);
    default:
      return false;
  }
}

function isSurface(type: StationType): boolean {
  return (
    type === 'counter' ||
    type === 'cutting_board' ||
    type === 'stove' ||
    type === 'safety_hob' ||
    type === 'mixer' ||
    type === 'dishwasher' ||
    type === 'conveyor' ||
    type === 'sink'
  );
}

function findTargetMess(state: GameState, p: PlayerState): MessState | undefined {
  if (p.carrying || !state.messes || state.messes.length === 0) return undefined;
  const pgx = Math.floor(p.x);
  const pgz = Math.floor(p.z);
  const under = state.messes.find((m) => m.gx === pgx && m.gz === pgz);
  if (under) return under;

  const fx = Math.sin(p.rotY);
  const fz = Math.cos(p.rotY);
  let best: MessState | undefined;
  let bestScore = Infinity;
  for (const m of state.messes) {
    if (Math.abs(m.gx - pgx) > 1 || Math.abs(m.gz - pgz) > 1) continue;
    const vx = m.gx + 0.5 - p.x;
    const vz = m.gz + 0.5 - p.z;
    const dist = Math.hypot(vx, vz);
    if (dist > INTERACT_RANGE || dist < 1e-6) continue;
    const dot = (vx * fx + vz * fz) / dist;
    if (dot < FACING_MIN_DOT) continue;
    const score = dist - 0.6 * dot;
    if (score < bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Action context
// ---------------------------------------------------------------------------
function computeStationActionContext(
  player: PlayerState,
  s: StationState | undefined,
  state?: GameState,
): ActionContext {
  if (!s || isWalkableType(s.type)) return 'NONE';
  const c = player.carrying;
  switch (s.type) {
    case 'table': {
      const customer = state ? getCustomerAtTable(state, s.id) : undefined;
      if (customer && customer.phase === 'seated_ordering') {
        return 'TAKE_ORDER';
      }
      if (!c) {
        // Clear a dirty plate (or any leftover) once the customer is done eating.
        if (s.item && (!customer || customer.phase === 'leaving')) return 'PICK_UP';
        return 'NONE';
      }
      if (customer && customer.phase === 'seated_waiting' && !s.item && isCleanPlate(c) && c.contents.length > 0) {
        return 'SERVE';
      }
      return 'NONE';
    }
    case 'booking_desk': {
      if (!state?.run?.active) return 'NONE';
      if (state.run.customersSpawned >= state.run.customersTotal) return 'NONE';
      return getFreeTables(state).length > 0 ? 'CALL_CUSTOMER' : 'NONE';
    }
    case 'serving_window':
      return isCleanPlate(c) ? 'SERVE' : 'NONE';
    case 'trash':
      if (!c) return 'NONE';
      if (c.kind === 'ingredient') return 'TRASH';
      if (c.kind === 'plate') return c.contents.length > 0 ? 'TRASH' : 'NONE';
      // Pot can be emptied if it contains anything or is burnt/cooked.
      return c.count > 0 || c.prep !== 'raw' ? 'TRASH' : 'NONE';
    case 'crate': {
      if (!s.crateIngredient) return 'NONE';
      if (!c) return 'PICK_UP';
      const fresh: IngredientItem = { kind: 'ingredient', ingredient: s.crateIngredient, prep: 'raw' };
      if (isCleanPlate(c) && canAddIngredientToPlate(c, fresh)) return 'PLATE';
      if (c.kind === 'ingredient' && c.ingredient === s.crateIngredient && c.prep === 'raw') return 'DROP';
      return 'NONE';
    }
    case 'plate_rack':
      if (!c) return s.plateCount > 0 ? 'PICK_UP' : 'NONE';
      if (isCleanPlate(c) && c.contents.length === 0) return 'DROP';
      return 'NONE';
    case 'plate_return':
      return !c && s.plateCount > 0 ? 'PICK_UP' : 'NONE';
    default:
      break;
  }
  if (!isSurface(s.type)) return 'NONE';
  const it = s.item;
  if (!c) {
    if (!it) return 'NONE';
    if (s.type === 'cutting_board' && canChop(it)) return 'CHOP';
    if (s.type === 'sink' && isDirtyPlate(it)) return 'WASH';
    if (s.type === 'dishwasher' && isDirtyPlate(it)) return 'NONE';
    return 'PICK_UP';
  }
  if (!it) {
    if (!canPlaceOn(s, c)) return 'NONE';
    if ((s.type === 'cutting_board' || s.type === 'mixer') && canChop(c)) return 'CHOP';
    if (s.type === 'sink' || s.type === 'dishwasher') return 'WASH';
    if ((s.type === 'stove' || s.type === 'safety_hob') && (canCook(c) || (isPot(c) && canCookPot(c)))) return 'COOK';
    return 'DROP';
  }
  // Both hands and station occupied — check combining / plating / pouring!
  if (s.type !== 'sink' && s.type !== 'dishwasher' && canCombineForPie(c, it)) {
    return s.type === 'stove' || s.type === 'safety_hob' ? 'COOK' : 'PLATE';
  }
  if (isCleanPlate(c) && it.kind === 'ingredient' && canAddIngredientToPlate(c, it)) return 'PLATE';
  if (c.kind === 'ingredient' && isCleanPlate(it) && canAddIngredientToPlate(it, c)) return 'PLATE';
  // Pot <-> chopped tomato
  if (isPot(it) && canAddToPot(it, c)) {
    return (s.type === 'stove' || s.type === 'safety_hob') && it.count + 1 >= it.maxCount ? 'COOK' : 'PLATE';
  }
  if (isPot(c) && canAddToPot(c, it)) return 'PLATE';
  // Cooked pot <-> clean empty plate (either direction)
  if (isPot(c) && isCleanPlate(it) && canPourPotToPlate(c, it)) return 'PLATE';
  if (isCleanPlate(c) && isPot(it) && canPourPotToPlate(it, c)) return 'PLATE';
  return 'NONE';
}

export function computeActionContext(
  player: PlayerState,
  s: StationState | undefined,
  state?: GameState,
): ActionContext {
  const stationCtx = computeStationActionContext(player, s, state);
  if (stationCtx !== 'NONE' && stationCtx !== 'CALL_CUSTOMER') return stationCtx;
  if (!player.carrying && state && findTargetMess(state, player)) {
    return 'CLEAN';
  }
  return stationCtx;
}

function findTargetStation(state: GameState, p: PlayerState): StationState | undefined {
  const fx = Math.sin(p.rotY);
  const fz = Math.cos(p.rotY);
  const pgx = Math.floor(p.x);
  const pgz = Math.floor(p.z);
  let best: StationState | undefined;
  let bestScore = Infinity;
  for (let gz = pgz - 2; gz <= pgz + 2; gz++) {
    for (let gx = pgx - 2; gx <= pgx + 2; gx++) {
      const s = getStation(state, gx, gz);
      if (!s || isWalkableType(s.type)) continue;
      const vx = gx + 0.5 - p.x;
      const vz = gz + 0.5 - p.z;
      const dist = Math.hypot(vx, vz);
      if (dist > INTERACT_RANGE || dist < 1e-6) continue;
      const dot = (vx * fx + vz * fz) / dist;
      if (dot < FACING_MIN_DOT) continue;
      const score = dist - 0.6 * dot;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Interaction
// ---------------------------------------------------------------------------
function servePlate(state: GameState, p: PlayerState, s: StationState): void {
  if (s.type === 'table') {
    serveAtTable(state, p, s);
    return;
  }
  const plate = p.carrying as PlateItem;
  const recipeId = plate.matchedRecipeId;
  // The serving window only fulfils ticket orders that are not tied to a seated customer.
  const orderIdx = recipeId
    ? state.orders.findIndex((o) => !o.customerId && recipeSatisfiesOrder(recipeId, o.recipeId))
    : -1;
  if (!recipeId || orderIdx < 0) {
    pushEvent(state, 'wrong_dish', recipeId ? 'Bu yemeği isteyen yok!' : 'Tabak eksik ya da yanlış!', s);
    pushSfx(state, 'serve_wrong');
    return;
  }
  const order = state.orders[orderIdx];
  state.orders.splice(orderIdx, 1);
  const tip = awardOrder(state, order);
  p.carrying = null;
  state.pendingPlateReturns.push({ id: `ret_${state.ordersCompleted}`, timeLeft: PLATE_RETURN_DELAY });
  pushEvent(state, 'order_served', `+${order.reward + tip} ${RECIPES[order.recipeId].name}`, s);
  pushSfx(state, 'serve_ok');
}

function awardOrder(state: GameState, order: OrderState): number {
  const speedTip = Math.round(order.reward * 0.3 * Math.max(0, order.timeLeft / order.maxTime));
  const comboTip = Math.min(state.combo, 5) * 3;
  let tipMult = 1;
  if (hasRunCard(state, 'rush_hour')) tipMult += 0.25;
  if (hasRunCard(state, 'impatient_guests')) tipMult += 0.3;
  const tip = tipMult > 1 ? Math.round((speedTip + comboTip) * tipMult) : speedTip + comboTip;
  state.combo += 1;
  state.ordersCompleted += 1;
  state.score += order.reward + tip;
  state.tips += tip;
  if (state.run?.active) {
    state.run.runCoins += order.reward + tip;
  }
  state.earnedStars = computeEarnedStars(state.score, state.starThresholds);
  return tip;
}

/** Serves the carried plate to the customer seated at `table`. */
function serveAtTable(state: GameState, p: PlayerState, table: StationState): void {
  const plate = p.carrying;
  const customer = getCustomerAtTable(state, table.id);
  if (!isCleanPlate(plate) || !customer || customer.phase !== 'seated_waiting' || table.item) return;
  if (!recipeSatisfiesOrder(plate.matchedRecipeId, customer.recipeId)) {
    pushEvent(state, 'wrong_dish', plate.matchedRecipeId ? 'Bu yemeği istemedim!' : 'Tabak eksik ya da yanlış!', table);
    pushSfx(state, 'serve_wrong');
    return;
  }
  const orderIdx = state.orders.findIndex((o) => o.customerId === customer.id);
  const recipe = RECIPES[customer.recipeId];
  const order: OrderState =
    orderIdx >= 0
      ? state.orders[orderIdx]
      : {
          id: `order_${customer.id}`,
          recipeId: recipe.id,
          timeLeft: customer.patience,
          maxTime: customer.maxPatience,
          reward: getEffectiveReward(state, recipe.reward),
        };
  if (orderIdx >= 0) state.orders.splice(orderIdx, 1);
  const tip = awardOrder(state, order);
  if (state.run?.active) {
    state.run.customersServed += 1;
  }
  table.item = plate;
  resetStationWork(table);
  p.carrying = null;
  customer.phase = 'eating';
  customer.eatProgress = 0;
  customer.rotY = 0;
  pushEvent(state, 'order_served', `+${order.reward + tip} ${recipe.name}`, table);
  pushSfx(state, 'serve_ok');
}

function performAction(state: GameState, p: PlayerState, s: StationState, ctx: ActionContext): void {
  const c = p.carrying;
  switch (ctx) {
    case 'TAKE_ORDER': {
      if (s.type !== 'table') return;
      const customer = getCustomerAtTable(state, s.id);
      if (!customer || customer.phase !== 'seated_ordering') return;
      customer.phase = 'seated_waiting';
      customer.patience = customer.maxPatience;
      const recipe = RECIPES[customer.recipeId];
      state.orders.push({
        id: `order_${customer.id}`,
        recipeId: customer.recipeId,
        timeLeft: customer.patience,
        maxTime: customer.maxPatience,
        reward: getEffectiveReward(state, recipe.reward),
        customerId: customer.id,
        tableStationId: customer.tableStationId,
      });
      pushSfx(state, 'pickup');
      return;
    }
    case 'CALL_CUSTOMER': {
      if (s.type !== 'booking_desk' || !state.run?.active) return;
      if (state.run.customersSpawned >= state.run.customersTotal) return;
      const free = getFreeTables(state);
      if (free.length === 0) return;
      const idx = state.run.customersSpawned;
      const table = free[hash32(idx * 31 + 7 + state.run.day * 13) % free.length];
      spawnCustomer(state, table, idx);
      state.run.customersSpawned += 1;
      const bonus = hasRunCard(state, 'double_booking') ? BOOKING_DESK_BONUS * 2 : BOOKING_DESK_BONUS;
      state.run.runCoins += bonus;
      state.score += bonus;
      pushEvent(state, 'order_served', `+${bonus} Erken Çağrı!`, s);
      pushSfx(state, 'serve_ok');
      return;
    }
    case 'SERVE':
      servePlate(state, p, s);
      return;
    case 'TRASH':
      if (!c) return;
      if (c.kind === 'ingredient') {
        p.carrying = null;
      } else if (c.kind === 'plate') {
        c.contents = [];
        delete c.matchedRecipeId;
      } else {
        emptyPot(c);
      }
      pushSfx(state, 'drop');
      return;
    case 'PICK_UP':
      if (s.type === 'crate' && s.crateIngredient) {
        p.carrying = { kind: 'ingredient', ingredient: s.crateIngredient, prep: 'raw' };
      } else if (s.type === 'plate_rack') {
        s.plateCount -= 1;
        p.carrying = newPlate(false);
      } else if (s.type === 'plate_return') {
        s.plateCount -= 1;
        p.carrying = newPlate(true);
      } else if (s.type === 'table') {
        const leftover = takeItem(s);
        // Whatever is left on a table after the customer goes is a dirty plate to wash.
        p.carrying = leftover && leftover.kind === 'plate' ? { kind: 'plate', dirty: true, contents: [] } : leftover;
      } else {
        p.carrying = takeItem(s);
      }
      pushSfx(state, 'pickup');
      return;
    case 'PLATE':
      if (c && s.item && s.type !== 'sink' && s.type !== 'dishwasher' && canCombineForPie(c, s.item)) {
        placeItem(s, { kind: 'ingredient', ingredient: 'pie', prep: 'raw' });
        p.carrying = null;
        pushSfx(state, 'drop');
      } else if (s.type === 'crate' && s.crateIngredient && isCleanPlate(c)) {
        if (addIngredientToPlate(c, { kind: 'ingredient', ingredient: s.crateIngredient, prep: 'raw' })) {
          pushSfx(state, 'pickup');
        }
      } else if (isCleanPlate(c) && s.item && s.item.kind === 'ingredient') {
        if (addIngredientToPlate(c, s.item)) {
          takeItem(s);
          pushSfx(state, 'pickup');
        }
      } else if (c && c.kind === 'ingredient' && isCleanPlate(s.item)) {
        if (addIngredientToPlate(s.item, c)) {
          p.carrying = null;
          pushSfx(state, 'drop');
        }
      } else if (isPot(s.item) && c && addToPot(s.item, c)) {
        p.carrying = null;
        pushSfx(state, 'drop');
      } else if (isPot(c) && s.item && addToPot(c, s.item)) {
        takeItem(s);
        pushSfx(state, 'pickup');
      } else if (isPot(c) && isCleanPlate(s.item) && pourPotToPlate(c, s.item)) {
        pushSfx(state, 'drop');
      } else if (isCleanPlate(c) && isPot(s.item) && pourPotToPlate(s.item, c)) {
        resetStationWork(s);
        pushSfx(state, 'pickup');
      }
      return;
    case 'DROP':
    case 'CHOP':
    case 'COOK':
    case 'WASH':
      if (!c) return; // empty-handed CHOP / WASH is driven by actionHeld
      if (s.type === 'crate') {
        p.carrying = null; // put a raw ingredient back
        pushSfx(state, 'drop');
      } else if (s.type === 'plate_rack') {
        s.plateCount += 1;
        p.carrying = null;
        pushSfx(state, 'drop');
      } else if (s.item && s.type !== 'sink' && s.type !== 'dishwasher' && canCombineForPie(c, s.item)) {
        placeItem(s, { kind: 'ingredient', ingredient: 'pie', prep: 'raw' });
        p.carrying = null;
        pushSfx(state, 'drop');
      } else if (isPot(s.item) && addToPot(s.item, c)) {
        // Adding the 3rd chopped tomato to a pot on a stove (actionContext === 'COOK')
        p.carrying = null;
        pushSfx(state, 'drop');
      } else if (!s.item && canPlaceOn(s, c)) {
        placeItem(s, c);
        p.carrying = null;
        pushSfx(state, 'drop');
      }
      return;
    default:
      return;
  }
}

const CHOP_SFX_MARKS = [0.25, 0.55, 0.85];
const BURN_WARN_MARKS = [0.35, 0.7];

function crossedAnyMark(prev: number, next: number, marks: number[]): boolean {
  for (const m of marks) {
    if (prev < m && next >= m) return true;
  }
  return false;
}

function performHeldWork(
  state: GameState,
  p: PlayerState,
  s: StationState | undefined,
  dt: number,
  chopSpeed: number,
  washSpeed: number,
): boolean {
  if (p.carrying) return false;
  if (s && s.item) {
    if (s.type === 'cutting_board' && canChop(s.item)) {
      if (!s.isActive) {
        s.isActive = true;
        const prev = s.progress;
        s.progress += (dt * chopSpeed) / CHOP_TIME;
        if (s.progress >= 1) {
          (s.item as IngredientItem).prep = 'chopped';
          s.progress = 0;
          pushSfx(state, 'chop');
        } else if (crossedAnyMark(prev, s.progress, CHOP_SFX_MARKS)) {
          pushSfx(state, 'chop');
        }
      }
      return true;
    }
    if (s.type === 'sink' && isDirtyPlate(s.item)) {
      if (!s.isActive) {
        s.isActive = true;
        s.progress += (dt * washSpeed) / WASH_TIME;
        if (s.progress >= 1) {
          s.item = null;
          s.progress = 0;
          const rack = state.stations.find((t) => t.type === 'plate_rack');
          if (rack) rack.plateCount += 1;
          pushEvent(state, 'plate_washed', 'Tabak yıkandı!', s);
          pushSfx(state, 'wash_done');
        }
      }
      return true;
    }
  }
  const mess = findTargetMess(state, p);
  if (mess) {
    mess.progress += (dt * washSpeed) / MESS_CLEAN_TIME;
    if (mess.progress >= 1) {
      state.messes = state.messes.filter((m) => m.id !== mess.id);
      pushSfx(state, 'wash_done');
    }
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Movement & collision
// ---------------------------------------------------------------------------
function resolveTileCollisions(state: GameState, p: PlayerState): void {
  const r = PLAYER_RADIUS;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    const minGx = Math.floor(p.x - r);
    const maxGx = Math.floor(p.x + r);
    const minGz = Math.floor(p.z - r);
    const maxGz = Math.floor(p.z + r);
    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        if (!isSolid(state, gx, gz)) continue;
        const cx = Math.min(Math.max(p.x, gx), gx + 1);
        const cz = Math.min(Math.max(p.z, gz), gz + 1);
        const dx = p.x - cx;
        const dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-12) {
          const d = Math.sqrt(d2);
          const push = r - d;
          p.x += (dx / d) * push;
          p.z += (dz / d) * push;
        } else {
          const left = p.x - gx;
          const right = gx + 1 - p.x;
          const top = p.z - gz;
          const bottom = gz + 1 - p.z;
          const m = Math.min(left, right, top, bottom);
          if (m === left) p.x = gx - r;
          else if (m === right) p.x = gx + 1 + r;
          else if (m === top) p.z = gz - r;
          else p.z = gz + 1 + r;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
}

function resolvePlayerCollisions(state: GameState, ids: string[]): void {
  const minDist = PLAYER_RADIUS * 2;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = state.players[ids[i]];
      const b = state.players[ids[j]];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      let d = Math.hypot(dx, dz);
      if (d >= minDist) continue;
      if (d < 1e-6) {
        dx = 1;
        dz = 0;
        d = 1;
      }
      const push = (minDist - Math.min(d, minDist)) / 2;
      const nx = dx / d;
      const nz = dz / d;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      resolveTileCollisions(state, a);
      resolveTileCollisions(state, b);
    }
  }
}

function movePlayer(state: GameState, p: PlayerState, input: PlayerInput, dt: number, speedMult: number): void {
  let cooldown = Math.max(0, (p.dashCooldown ?? 0) - dt);
  let dashTimer = p.dashTimer ?? 0;

  if (input.dashPressed && cooldown <= 0) {
    dashTimer = DASH_DURATION;
    cooldown = DASH_COOLDOWN;
    pushSfx(state, 'dash');
  }
  p.dashCooldown = cooldown;

  let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
  let mz = Number.isFinite(input.moveZ) ? input.moveZ : 0;
  const len = Math.hypot(mx, mz);

  const pgx = Math.floor(p.x);
  const pgz = Math.floor(p.z);
  const onMess = Boolean(state.messes?.some((m) => m.gx === pgx && m.gz === pgz));
  const effectiveSpeedMult = onMess ? speedMult * MESS_SLOW_MULT : speedMult;

  if (dashTimer > 0) {
    let dx: number;
    let dz: number;
    if (len >= 0.1) {
      dx = mx / len;
      dz = mz / len;
      p.rotY = Math.atan2(dx, dz);
    } else {
      dx = Math.sin(p.rotY);
      dz = Math.cos(p.rotY);
    }
    p.isMoving = true;
    const speed = PLAYER_SPEED * effectiveSpeedMult * DASH_SPEED_MULT;
    const dist = speed * dt;
    const steps = Math.max(1, Math.ceil(dist / (PLAYER_RADIUS * 0.5)));
    for (let i = 0; i < steps; i++) {
      p.x += (dx * speed * dt) / steps;
      p.z += (dz * speed * dt) / steps;
      resolveTileCollisions(state, p);
    }
    p.dashTimer = Math.max(0, dashTimer - dt);
    return;
  }

  p.dashTimer = 0;
  if (len < 0.1) {
    p.isMoving = false;
    return;
  }
  if (len > 1) {
    mx /= len;
    mz /= len;
  }
  p.isMoving = true;
  p.rotY = Math.atan2(mx, mz);
  const speed = PLAYER_SPEED * effectiveSpeedMult;
  const dist = speed * dt;
  const steps = Math.max(1, Math.ceil(dist / (PLAYER_RADIUS * 0.5)));
  for (let i = 0; i < steps; i++) {
    p.x += (mx * speed * dt) / steps;
    p.z += (mz * speed * dt) / steps;
    resolveTileCollisions(state, p);
  }
}

// ---------------------------------------------------------------------------
// Stoves & Automation Appliances
// ---------------------------------------------------------------------------
function stepStove(state: GameState, s: StationState, dt: number, stoveSpeed: number): void {
  const it = s.item;
  if (!it) {
    s.isActive = false;
    s.isWarning = false;
    return;
  }
  const isSafety = s.type === 'safety_hob';
  const cookTimeMult = hasRunCard(state, 'generous_tips') ? 1.15 : 1;

  // Case 1: Bare ingredients (burger patty, multi-stage steak, pizza dough, meat pie)
  if (it.kind === 'ingredient') {
    if (canCook(it)) {
      const isSteakStage = getNextSteakStage(it) !== null;
      const duration = (isSteakStage ? STEAK_STAGE_TIME : COOK_TIME) * cookTimeMult;
      s.isActive = true;
      s.isWarning = false;
      s.progress += (dt * stoveSpeed) / duration;
      if (s.progress >= 1) {
        const cooked = cookResult(it);
        it.ingredient = cooked.ingredient;
        it.prep = cooked.prep;
        s.burnProgress = 0;
        pushSfx(state, 'cook_done');
        if (canCook(it)) {
          // Multi-stage steak continues seamlessly to next doneness stage
          s.progress = 0;
          s.isWarning = false;
          s.isActive = true;
        } else {
          s.progress = 1;
          s.isWarning = !isSafety;
          if (isSafety) s.isActive = false;
        }
      }
    } else if (isCookedStoveItem(it)) {
      if (isSafety) {
        s.progress = 1;
        s.burnProgress = 0;
        s.isWarning = false;
        s.isActive = false;
        return;
      }
      s.isActive = true;
      s.isWarning = true;
      s.progress = 1;
      const prevBurn = s.burnProgress;
      s.burnProgress += dt / BURN_TIME;
      if (s.burnProgress >= 1) {
        s.burnProgress = 1;
        it.prep = 'burnt';
        s.isWarning = false;
        s.isActive = false;
        const label =
          it.ingredient === 'steak' ||
          it.ingredient === 'steak_rare' ||
          it.ingredient === 'steak_medium' ||
          it.ingredient === 'steak_well'
            ? 'Biftek'
            : it.ingredient === 'pie'
              ? 'Etli Turta'
              : it.ingredient === 'dough'
                ? 'Pizza hamuru'
                : 'Et';
        pushEvent(state, 'item_burnt', `${label} yandı!`, s);
        pushSfx(state, 'burn');
      } else if (crossedAnyMark(prevBurn, s.burnProgress, BURN_WARN_MARKS)) {
        pushSfx(state, 'burn_warn');
      }
    } else {
      s.isActive = false;
      s.isWarning = false;
    }
    return;
  }

  // Case 2: Soup pot
  if (it.kind === 'pot') {
    if (canCookPot(it)) {
      s.isActive = true;
      s.progress += (dt * stoveSpeed) / (POT_COOK_TIME * cookTimeMult);
      if (s.progress >= 1) {
        s.progress = 1;
        it.prep = 'cooked';
        s.burnProgress = 0;
        s.isWarning = !isSafety;
        if (isSafety) s.isActive = false;
        pushSfx(state, 'cook_done');
      }
    } else if (it.prep === 'cooked') {
      if (isSafety) {
        s.progress = 1;
        s.burnProgress = 0;
        s.isWarning = false;
        s.isActive = false;
        return;
      }
      s.isActive = true;
      s.isWarning = true;
      s.progress = 1;
      const prevBurn = s.burnProgress;
      s.burnProgress += dt / BURN_TIME;
      if (s.burnProgress >= 1) {
        s.burnProgress = 1;
        it.prep = 'burnt';
        s.isWarning = false;
        s.isActive = false;
        pushEvent(state, 'item_burnt', 'Çorba yandı!', s);
        pushSfx(state, 'burn');
      } else if (crossedAnyMark(prevBurn, s.burnProgress, BURN_WARN_MARKS)) {
        pushSfx(state, 'burn_warn');
      }
    } else {
      s.isActive = false;
      s.isWarning = false;
    }
    return;
  }

  s.isActive = false;
  s.isWarning = false;
}

function stepMixer(state: GameState, s: StationState, dt: number, chopSpeed: number): void {
  const it = s.item;
  if (!it || !canChop(it)) {
    s.isActive = false;
    s.progress = 0;
    return;
  }
  s.isActive = true;
  s.progress += (dt * chopSpeed) / MIXER_CHOP_TIME;
  if (s.progress >= 1) {
    (it as IngredientItem).prep = 'chopped';
    s.progress = 0;
    s.isActive = false;
    pushSfx(state, 'chop');
  }
}

function stepDishwasher(state: GameState, s: StationState, dt: number, washSpeed: number): void {
  const it = s.item;
  if (!it || !isDirtyPlate(it)) {
    s.isActive = false;
    s.progress = 0;
    return;
  }
  s.isActive = true;
  s.progress += (dt * washSpeed) / DISHWASHER_WASH_TIME;
  if (s.progress >= 1) {
    s.item = newPlate(false);
    s.progress = 0;
    s.isActive = false;
    pushEvent(state, 'plate_washed', 'Tabak yıkandı!', s);
    pushSfx(state, 'wash_done');
  }
}

const CONVEYOR_DIR_OFFSETS: Record<StationDirection, { dx: number; dz: number }> = {
  0: { dx: 1, dz: 0 }, // +X East (>)
  1: { dx: 0, dz: 1 }, // +Z South (v)
  2: { dx: -1, dz: 0 }, // -X West (<)
  3: { dx: 0, dz: -1 }, // -Z North (^)
};

function canConveyorPushTo(target: StationState, item: ItemState): boolean {
  if (target.type === 'trash') return true;
  if (target.item !== null) return false;
  switch (target.type) {
    case 'counter':
    case 'conveyor':
      return true;
    case 'mixer':
      return canChop(item);
    case 'stove':
    case 'safety_hob':
      return canCook(item) || item.kind === 'pot';
    case 'dishwasher':
      return isDirtyPlate(item);
    default:
      return false;
  }
}

function canConveyorPullFrom(source: StationState): boolean {
  const it = source.item;
  if (!it) return false;
  if (source.type === 'mixer') {
    return it.kind === 'ingredient' && it.prep === 'chopped';
  }
  if (source.type === 'stove' || source.type === 'safety_hob') {
    if (it.kind === 'ingredient') return it.prep === 'cooked';
    if (it.kind === 'pot') return it.prep === 'cooked';
    return false;
  }
  if (source.type === 'dishwasher') {
    return isCleanPlate(it);
  }
  return false;
}

function stepConveyors(state: GameState, dt: number): void {
  const transferredThisTick = new Set<string>();

  // Pass 1: Push items along conveyors
  for (const s of state.stations) {
    if (s.type !== 'conveyor') continue;
    if (transferredThisTick.has(s.id)) continue;
    if (!s.item) {
      s.progress = 0;
      s.isActive = false;
      continue;
    }

    s.isActive = true;
    s.progress = Math.min(1, s.progress + dt / CONVEYOR_TIME);
    if (s.progress < 1) continue;

    const offset = CONVEYOR_DIR_OFFSETS[s.dir ?? 0];
    const target = getStation(state, s.gx + offset.dx, s.gz + offset.dz);
    if (!target || !canConveyorPushTo(target, s.item)) continue;

    if (target.type === 'trash') {
      takeItem(s);
    } else {
      const moved = takeItem(s);
      if (moved) {
        placeItem(target, moved);
        transferredThisTick.add(target.id);
      }
    }
  }

  // Pass 2: Pull finished items from behind (PlateUp! Grabber feel)
  for (const s of state.stations) {
    if (s.type !== 'conveyor') continue;
    if (s.item !== null || transferredThisTick.has(s.id)) continue;

    const offset = CONVEYOR_DIR_OFFSETS[s.dir ?? 0];
    const behind = getStation(state, s.gx - offset.dx, s.gz - offset.dz);
    if (!behind || !canConveyorPullFrom(behind)) continue;

    const pulled = takeItem(behind);
    if (pulled) {
      placeItem(s, pulled);
      transferredThisTick.add(s.id);
    }
  }
}

// ---------------------------------------------------------------------------
// Customers (dining room)
// ---------------------------------------------------------------------------
const CUSTOMER_EPS = 1e-4;

/** Number of customers spawned so far this shift (derived purely from state). */
function customersSpawnedCount(state: GameState): number {
  const active = state.customers.filter(
    (c) => c.phase === 'entering' || c.phase === 'seated_ordering' || c.phase === 'seated_waiting',
  ).length;
  return state.ordersCompleted + state.ordersFailed + active;
}

function getDoor(state: GameState): { x: number; z: number } {
  const door = state.stations.find((s) => s.type === 'door');
  return door ? { x: door.gx + 0.5, z: door.gz + 0.5 } : { x: state.gridWidth / 2, z: 0.5 };
}

export function getCustomerSeat(table: StationState): { x: number; z: number } {
  return { x: table.gx + 0.5, z: table.gz + CUSTOMER_SEAT_OFFSET_Z };
}

/** Tables that are clean (no item), have no customer assigned and have room for a seat. */
export function getFreeTables(state: GameState): StationState[] {
  return state.stations.filter(
    (s) => s.type === 'table' && s.gz >= 1 && s.item === null && !getCustomerAtTable(state, s.id),
  );
}

function spawnCustomer(state: GameState, table: StationState, index: number): CustomerState {
  const door = getDoor(state);
  const recipe = RECIPES[recipeForOrderIndex(index, state.allowedRecipes)];
  let patienceMult = 1;
  if (hasRunCard(state, 'impatient_guests')) patienceMult *= 0.8;
  if (hasRunCard(state, 'fast_eaters')) patienceMult *= 0.85;
  const maxPatience = recipe.timeLimit * patienceMult;
  const customer: CustomerState = {
    id: `cust_${index}`,
    colorIndex: hash32(index * 7 + 3) % CUSTOMER_COLOR_COUNT,
    phase: 'entering',
    tableStationId: table.id,
    x: door.x,
    z: door.z,
    rotY: 0,
    recipeId: recipe.id,
    patience: maxPatience,
    maxPatience,
    eatProgress: 0,
  };
  state.customers.push(customer);
  return customer;
}

/**
 * Walks `c` toward (tx, tz) along the dining aisle (z = aisleZ): first onto the aisle, then
 * along it, then straight to the target. Returns true once the target is reached.
 */
function walkCustomer(c: CustomerState, tx: number, tz: number, aisleZ: number, dt: number): boolean {
  let budget = CUSTOMER_SPEED * dt;
  for (let i = 0; i < 4 && budget > CUSTOMER_EPS; i++) {
    let gx: number;
    let gz: number;
    if (Math.abs(c.x - tx) > CUSTOMER_EPS) {
      if (Math.abs(c.z - aisleZ) > CUSTOMER_EPS) {
        gx = c.x;
        gz = aisleZ;
      } else {
        gx = tx;
        gz = aisleZ;
      }
    } else {
      gx = tx;
      gz = tz;
    }
    const dx = gx - c.x;
    const dz = gz - c.z;
    const d = Math.hypot(dx, dz);
    if (d <= CUSTOMER_EPS) {
      c.x = gx;
      c.z = gz;
      if (gx === tx && gz === tz) break;
      continue;
    }
    const m = Math.min(budget, d);
    c.rotY = Math.atan2(dx, dz);
    c.x += (dx / d) * m;
    c.z += (dz / d) * m;
    budget -= m;
    if (m >= d - CUSTOMER_EPS) {
      c.x = gx;
      c.z = gz;
    }
  }
  return Math.abs(c.x - tx) <= CUSTOMER_EPS && Math.abs(c.z - tz) <= CUSTOMER_EPS;
}

function expireCustomer(state: GameState, c: CustomerState, table: StationState | undefined): void {
  state.orders = state.orders.filter((o) => o.customerId !== c.id);
  state.combo = 0;
  state.ordersFailed += 1;
  c.patience = 0;
  c.phase = 'leaving';
  pushEvent(state, 'order_expired', `${RECIPES[c.recipeId].name} bekleyen müşteri gitti!`, table);
  pushSfx(state, 'order_expired');

  if (state.run?.active) {
    state.run.hearts = Math.max(0, state.run.hearts - 1);
    if (state.run.hearts === 0) {
      state.phase = 'gameover';
      pushSfx(state, 'shift_end');
      for (const p of Object.values(state.players)) {
        p.isMoving = false;
        p.isWorking = false;
        p.dashTimer = 0;
      }
    }
  }
}

function stepCustomers(state: GameState, dt: number): void {
  const door = getDoor(state);
  const aisleZ = door.z;
  const isRoguelite = Boolean(state.run?.active);

  // Spawn: first customer at CUSTOMER_FIRST_SPAWN, then one every CUSTOMER_SPAWN_INTERVAL
  // whenever a clean, unassigned table is free (spawns are never more than the free tables).
  if (state.elapsedTime >= CUSTOMER_FIRST_SPAWN) {
    const spawnInterval = hasRunCard(state, 'rush_hour')
      ? CUSTOMER_SPAWN_INTERVAL * 0.72
      : CUSTOMER_SPAWN_INTERVAL;
    const allowed = 1 + Math.floor((state.elapsedTime - CUSTOMER_FIRST_SPAWN) / spawnInterval);
    const doorBusy = state.customers.some(
      (c) => c.phase === 'entering' && Math.hypot(c.x - door.x, c.z - door.z) < 0.9,
    );
    if (isRoguelite && state.run) {
      const index = state.run.customersSpawned;
      if (index < state.run.customersTotal && index < allowed && !doorBusy) {
        const free = getFreeTables(state);
        if (free.length > 0) {
          spawnCustomer(state, free[hash32(index * 31 + 7 + state.run.day * 13) % free.length], index);
          state.run.customersSpawned += 1;
        }
      }
    } else {
      const index = customersSpawnedCount(state);
      if (index < allowed && !doorBusy) {
        const free = getFreeTables(state);
        if (free.length > 0) spawnCustomer(state, free[hash32(index * 31 + 7) % free.length], index);
      }
    }
  }

  const gone: string[] = [];
  for (const c of state.customers) {
    if (state.phase !== 'playing') break;
    const table = getStationById(state, c.tableStationId);
    switch (c.phase) {
      case 'entering': {
        if (!table) {
          c.phase = 'leaving';
          break;
        }
        const seat = getCustomerSeat(table);
        if (walkCustomer(c, seat.x, seat.z, aisleZ, dt)) {
          c.rotY = 0; // facing south toward the table
          if (isRoguelite) {
            c.phase = 'seated_ordering';
          } else {
            c.phase = 'seated_waiting';
            const recipe = RECIPES[c.recipeId];
            state.orders.push({
              id: `order_${c.id}`,
              recipeId: c.recipeId,
              timeLeft: c.patience,
              maxTime: c.maxPatience,
              reward: getEffectiveReward(state, recipe.reward),
              customerId: c.id,
              tableStationId: c.tableStationId,
            });
          }
        }
        break;
      }
      case 'seated_ordering': {
        c.rotY = 0;
        c.patience = Math.max(0, c.patience - dt);
        if (c.patience <= 0) expireCustomer(state, c, table);
        break;
      }
      case 'seated_waiting': {
        c.rotY = 0;
        c.patience = Math.max(0, c.patience - dt);
        const order = state.orders.find((o) => o.customerId === c.id);
        if (order) order.timeLeft = c.patience;
        if (c.patience <= 0) expireCustomer(state, c, table);
        break;
      }
      case 'eating': {
        c.rotY = 0;
        const eatSpeedMult = hasRunCard(state, 'fast_eaters') ? 2.0 : 1.0;
        c.eatProgress = Math.min(1, c.eatProgress + (dt * eatSpeedMult) / CUSTOMER_EAT_TIME);
        if (c.eatProgress >= 1) {
          if (table) {
            table.item = newPlate(true);
            resetStationWork(table);
            if (
              state.run?.active &&
              (hasRunCard(state, 'messy_eaters') ||
                (state.run.day >= 2 && state.run.customersServed > 0 && state.run.customersServed % 3 === 0))
            ) {
              const mx = table.gx;
              const mz = table.gz + 1;
              const tile = getStation(state, mx, mz);
              const alreadyMess = state.messes.some((m) => m.gx === mx && m.gz === mz);
              if (tile && isWalkableType(tile.type) && !alreadyMess) {
                state.messes.push({
                  id: `mess_${mx}_${mz}_${Math.round(state.elapsedTime * 1000)}`,
                  gx: mx,
                  gz: mz,
                  progress: 0,
                });
              }
            }
          }
          c.phase = 'leaving';
        }
        break;
      }
      case 'leaving': {
        if (walkCustomer(c, door.x, door.z, aisleZ, dt)) gone.push(c.id);
        break;
      }
    }
  }
  if (gone.length > 0) state.customers = state.customers.filter((c) => !gone.includes(c.id));
}

// ---------------------------------------------------------------------------
// Step
// ---------------------------------------------------------------------------
const NO_INPUT: PlayerInput = { moveX: 0, moveZ: 0, actionPressed: false, actionHeld: false };

export function stepSimulation(state: GameState, dt: number, inputs: Record<string, PlayerInput>): void {
  if (state.phase !== 'playing') return;
  if (!(dt > 0)) return;
  dt = Math.min(dt, 0.1);

  const mult = getUpgradeMultipliers(state.upgrades);
  const prevElapsed = state.elapsedTime;
  state.elapsedTime += dt;
  state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  state.events = state.events.filter((e) => state.elapsedTime - e.createdAt < EVENT_LIFETIME);

  for (const s of state.stations) {
    if (s.type === 'cutting_board' || s.type === 'sink') s.isActive = false;
  }

  const ids = Object.keys(state.players).sort();

  // 1) Movement
  for (const id of ids) movePlayer(state, state.players[id], inputs[id] ?? NO_INPUT, dt, mult.moveSpeed);
  resolvePlayerCollisions(state, ids);

  // 2) Interaction
  for (const id of ids) {
    const p = state.players[id];
    const input = inputs[id] ?? NO_INPUT;
    let target = findTargetStation(state, p);
    if (input.actionPressed && target) {
      performAction(state, p, target, computeActionContext(p, target, state));
    }
    p.isWorking = input.actionHeld
      ? performHeldWork(state, p, target, dt, mult.chopSpeed, mult.washSpeed)
      : false;
    target = findTargetStation(state, p);
    p.targetStationId = target ? target.id : null;
    p.actionContext = computeActionContext(p, target, state);
  }

  // 3) Stoves & Automation appliances
  for (const s of state.stations) {
    if (s.type === 'stove' || s.type === 'safety_hob') stepStove(state, s, dt, mult.stoveSpeed);
    else if (s.type === 'mixer') stepMixer(state, s, dt, mult.chopSpeed);
    else if (s.type === 'dishwasher') stepDishwasher(state, s, dt, mult.washSpeed);
  }
  stepConveyors(state, dt);

  // 4) Dirty plate returns (legacy serving window)
  const ret = state.stations.find((t) => t.type === 'plate_return');
  for (const r of state.pendingPlateReturns) r.timeLeft -= dt;
  const arrived = state.pendingPlateReturns.filter((r) => r.timeLeft <= 0).length;
  if (arrived > 0) {
    state.pendingPlateReturns = state.pendingPlateReturns.filter((r) => r.timeLeft > 0);
    if (ret) ret.plateCount += arrived;
  }

  // 5) Customers (dining room) — spawn, walk, wait, eat, leave
  const diningRoom = hasDiningTables(state);
  if (diningRoom) stepCustomers(state, dt);
  if (state.phase !== 'playing') return;

  // 6) Ticket orders not tied to a customer (legacy serving window)
  for (const o of state.orders) if (!o.customerId) o.timeLeft -= dt;
  const expired = state.orders.filter((o) => !o.customerId && o.timeLeft <= 0);
  if (expired.length > 0) {
    state.orders = state.orders.filter((o) => o.customerId || o.timeLeft > 0);
    const win = state.stations.find((t) => t.type === 'serving_window');
    for (const o of expired) {
      state.ordersFailed += 1;
      state.combo = 0;
      pushEvent(state, 'order_expired', `${RECIPES[o.recipeId].name} kaçtı!`, win);
      pushSfx(state, 'order_expired');
    }
  }
  if (!diningRoom) {
    const crossedInterval =
      Math.floor(state.elapsedTime / ORDER_SPAWN_INTERVAL) > Math.floor(prevElapsed / ORDER_SPAWN_INTERVAL);
    if (state.orders.length === 0 || (crossedInterval && state.orders.length < MAX_ORDERS)) {
      spawnOrder(state);
    }
  }

  // 7) Day end (Roguelite customer wave completion vs Classic shift timer)
  if (state.run?.active) {
    if (state.run.customersSpawned >= state.run.customersTotal && state.customers.length === 0) {
      pushSfx(state, 'shift_end');
      for (const id of ids) {
        state.players[id].isMoving = false;
        state.players[id].isWorking = false;
        state.players[id].dashTimer = 0;
      }
      const completedDay = state.run.day;
      if (completedDay >= state.run.maxDays) {
        state.phase = 'franchise';
      } else if (completedDay === 3 || completedDay === 6 || completedDay === 9 || completedDay === 12) {
        state.run.day += 1;
        state.run.rerollCost = RUN_INITIAL_REROLL_COST;
        state.run.pendingPlacement = null;
        state.run.pendingCards = generateCardChoices(state.run, completedDay * 17 + state.ordersCompleted);
        state.phase = 'card_pick';
      } else {
        state.run.day += 1;
        state.run.rerollCost = RUN_INITIAL_REROLL_COST;
        state.run.pendingPlacement = null;
        state.run.pendingCards = [];
        state.run.blueprints = generateBlueprintOffers(state.run.day, 0);
        state.run.customersTotal = getEffectiveDayCustomerCount(state.run);
        state.phase = 'prep';
      }
    }
  } else if (state.timeRemaining <= 0) {
    state.timeRemaining = 0;
    state.phase = 'ended';
    state.earnedStars = computeEarnedStars(state.score, state.starThresholds);
    pushSfx(state, 'shift_end');
    for (const id of ids) {
      state.players[id].isMoving = false;
      state.players[id].isWorking = false;
      state.players[id].dashTimer = 0;
    }
  }
}
