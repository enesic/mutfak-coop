import type {
  ActionContext,
  GameEvent,
  GameState,
  IngredientItem,
  ItemState,
  OrderState,
  PlateItem,
  PlayerInput,
  PlayerState,
  PotItem,
  RecipeId,
  RestaurantCustomization,
  SfxType,
  StationState,
  StationType,
  UpgradeId,
} from '../types/game';
import {
  LAYOUT_LEGEND,
  getLevel,
  getSpawnPoints,
  getSpawnPointsFromLayout,
  validateCustomLayout,
} from './levels';
import {
  RECIPES,
  addIngredientToPlate,
  addToPot,
  canAddIngredientToPlate,
  canAddToPot,
  canChop,
  canCook,
  canCookPot,
  canPourPotToPlate,
  createPot,
  emptyPot,
  pourPotToPlate,
} from './recipes';
import {
  UPGRADES,
  createDefaultUpgrades,
  getUpgradeMultipliers,
  normalizeCustomization,
} from './upgrades';

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------
export const GRID_WIDTH = 10;
export const GRID_HEIGHT = 7;
export const PLAYER_SPEED = 3.8; // tiles / second
export const PLAYER_RADIUS = 0.32;
export const INTERACT_RANGE = 1.15; // max distance player center -> station tile center
export const FACING_MIN_DOT = 0.35;
export const CHOP_TIME = 1.5;
export const WASH_TIME = 1.8;
export const COOK_TIME = 4.5;
export const POT_COOK_TIME = 5.0;
export const BURN_TIME = 6.0;
export const PLATE_RETURN_DELAY = 6.0;
export const ORDER_SPAWN_INTERVAL = 11;
export const MAX_ORDERS = 4;
export const INITIAL_ORDERS = 2;
export const INITIAL_PLATES = 4;
export const EVENT_LIFETIME = 4;
const MAX_SFX_QUEUE = 64;

/** Fallback spawn points by colorIndex (P1 coral, P2 teal). */
export const SPAWN_POINTS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 4.5, z: 4.5 },
  { x: 5.5, z: 4.5 },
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
      if (includePot && !potPlaced && cell.type === 'stove') {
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

function spawnOrder(state: GameState): OrderState {
  const index = state.ordersCompleted + state.ordersFailed + state.orders.length;
  const recipe = RECIPES[recipeForOrderIndex(index, state.allowedRecipes)];
  const order: OrderState = {
    id: `order_${index}`,
    recipeId: recipe.id,
    timeLeft: recipe.timeLimit,
    maxTime: recipe.timeLimit,
    reward: recipe.reward,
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
    pendingPlateReturns: [],
    events: [],
    sfxQueue: [],
  };
  for (let i = 0; i < INITIAL_ORDERS; i++) spawnOrder(state);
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
  return !s || s.type !== 'floor';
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
  // Cooked meat or cooked pot dropped back on a stove resumes its burn countdown.
  if (s.type === 'stove') {
    if (item.kind === 'ingredient' && item.prep === 'cooked') s.progress = 1;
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
      return true;
    case 'cutting_board':
      return item.kind === 'ingredient';
    case 'stove':
      if (item.kind === 'pot') return true;
      return canCook(item) || (item.kind === 'ingredient' && item.ingredient === 'meat' && item.prep === 'cooked');
    case 'sink':
      return isDirtyPlate(item);
    default:
      return false;
  }
}

function isSurface(type: StationType): boolean {
  return type === 'counter' || type === 'cutting_board' || type === 'stove' || type === 'sink';
}

// ---------------------------------------------------------------------------
// Action context
// ---------------------------------------------------------------------------
export function computeActionContext(player: PlayerState, s: StationState | undefined): ActionContext {
  if (!s || s.type === 'floor') return 'NONE';
  const c = player.carrying;
  switch (s.type) {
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
    return 'PICK_UP';
  }
  if (!it) {
    if (!canPlaceOn(s, c)) return 'NONE';
    if (s.type === 'cutting_board' && canChop(c)) return 'CHOP';
    if (s.type === 'sink') return 'WASH';
    if (s.type === 'stove' && (canCook(c) || (isPot(c) && canCookPot(c)))) return 'COOK';
    return 'DROP';
  }
  // Both hands and station occupied — check combining / plating / pouring!
  if (isCleanPlate(c) && it.kind === 'ingredient' && canAddIngredientToPlate(c, it)) return 'PLATE';
  if (c.kind === 'ingredient' && isCleanPlate(it) && canAddIngredientToPlate(it, c)) return 'PLATE';
  // Pot <-> chopped tomato
  if (isPot(it) && canAddToPot(it, c)) {
    return s.type === 'stove' && it.count + 1 >= it.maxCount ? 'COOK' : 'PLATE';
  }
  if (isPot(c) && canAddToPot(c, it)) return 'PLATE';
  // Cooked pot <-> clean empty plate (either direction)
  if (isPot(c) && isCleanPlate(it) && canPourPotToPlate(c, it)) return 'PLATE';
  if (isCleanPlate(c) && isPot(it) && canPourPotToPlate(it, c)) return 'PLATE';
  return 'NONE';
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
      if (!s || s.type === 'floor') continue;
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
  const plate = p.carrying as PlateItem;
  const recipeId = plate.matchedRecipeId;
  const orderIdx = recipeId ? state.orders.findIndex((o) => o.recipeId === recipeId) : -1;
  if (!recipeId || orderIdx < 0) {
    pushEvent(state, 'wrong_dish', recipeId ? 'Bu yemeği isteyen yok!' : 'Tabak eksik ya da yanlış!', s);
    pushSfx(state, 'serve_wrong');
    return;
  }
  const order = state.orders[orderIdx];
  state.orders.splice(orderIdx, 1);
  const speedTip = Math.round(order.reward * 0.3 * Math.max(0, order.timeLeft / order.maxTime));
  const comboTip = Math.min(state.combo, 5) * 3;
  const tip = speedTip + comboTip;
  state.combo += 1;
  state.ordersCompleted += 1;
  state.score += order.reward + tip;
  state.tips += tip;
  state.earnedStars = computeEarnedStars(state.score, state.starThresholds);
  p.carrying = null;
  state.pendingPlateReturns.push({ id: `ret_${state.ordersCompleted}`, timeLeft: PLATE_RETURN_DELAY });
  pushEvent(state, 'order_served', `+${order.reward + tip} ${RECIPES[order.recipeId].name}`, s);
  pushSfx(state, 'serve_ok');
}

function performAction(state: GameState, p: PlayerState, s: StationState, ctx: ActionContext): void {
  const c = p.carrying;
  switch (ctx) {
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
      } else {
        p.carrying = takeItem(s);
      }
      pushSfx(state, 'pickup');
      return;
    case 'PLATE':
      if (s.type === 'crate' && s.crateIngredient && isCleanPlate(c)) {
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
  if (!s || p.carrying || !s.item) return false;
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
  let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
  let mz = Number.isFinite(input.moveZ) ? input.moveZ : 0;
  const len = Math.hypot(mx, mz);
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
  const speed = PLAYER_SPEED * speedMult;
  const dist = speed * dt;
  const steps = Math.max(1, Math.ceil(dist / (PLAYER_RADIUS * 0.5)));
  for (let i = 0; i < steps; i++) {
    p.x += (mx * speed * dt) / steps;
    p.z += (mz * speed * dt) / steps;
    resolveTileCollisions(state, p);
  }
}

// ---------------------------------------------------------------------------
// Stoves (meat + soup pot)
// ---------------------------------------------------------------------------
function stepStove(state: GameState, s: StationState, dt: number, stoveSpeed: number): void {
  const it = s.item;
  if (!it) {
    s.isActive = false;
    s.isWarning = false;
    return;
  }

  // Case 1: Meat
  if (it.kind === 'ingredient' && it.ingredient === 'meat') {
    if (it.prep === 'chopped') {
      s.isActive = true;
      s.progress += (dt * stoveSpeed) / COOK_TIME;
      if (s.progress >= 1) {
        s.progress = 1;
        it.prep = 'cooked';
        s.burnProgress = 0;
        s.isWarning = true;
        pushSfx(state, 'cook_done');
      }
    } else if (it.prep === 'cooked') {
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
        pushEvent(state, 'item_burnt', 'Et yandı!', s);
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
      s.progress += (dt * stoveSpeed) / POT_COOK_TIME;
      if (s.progress >= 1) {
        s.progress = 1;
        it.prep = 'cooked';
        s.burnProgress = 0;
        s.isWarning = true;
        pushSfx(state, 'cook_done');
      }
    } else if (it.prep === 'cooked') {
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
      performAction(state, p, target, computeActionContext(p, target));
    }
    p.isWorking = input.actionHeld
      ? performHeldWork(state, p, target, dt, mult.chopSpeed, mult.washSpeed)
      : false;
    target = findTargetStation(state, p);
    p.targetStationId = target ? target.id : null;
    p.actionContext = computeActionContext(p, target);
  }

  // 3) Stoves
  for (const s of state.stations) {
    if (s.type === 'stove') stepStove(state, s, dt, mult.stoveSpeed);
  }

  // 4) Dirty plate returns
  const ret = state.stations.find((t) => t.type === 'plate_return');
  for (const r of state.pendingPlateReturns) r.timeLeft -= dt;
  const arrived = state.pendingPlateReturns.filter((r) => r.timeLeft <= 0).length;
  if (arrived > 0) {
    state.pendingPlateReturns = state.pendingPlateReturns.filter((r) => r.timeLeft > 0);
    if (ret) ret.plateCount += arrived;
  }

  // 5) Orders
  for (const o of state.orders) o.timeLeft -= dt;
  const expired = state.orders.filter((o) => o.timeLeft <= 0);
  if (expired.length > 0) {
    state.orders = state.orders.filter((o) => o.timeLeft > 0);
    const win = state.stations.find((t) => t.type === 'serving_window');
    for (const o of expired) {
      state.ordersFailed += 1;
      state.combo = 0;
      pushEvent(state, 'order_expired', `${RECIPES[o.recipeId].name} kaçtı!`, win);
      pushSfx(state, 'order_expired');
    }
  }
  const crossedInterval =
    Math.floor(state.elapsedTime / ORDER_SPAWN_INTERVAL) > Math.floor(prevElapsed / ORDER_SPAWN_INTERVAL);
  if (state.orders.length === 0 || (crossedInterval && state.orders.length < MAX_ORDERS)) {
    spawnOrder(state);
  }

  // 6) Day timer
  if (state.timeRemaining <= 0) {
    state.timeRemaining = 0;
    state.phase = 'ended';
    state.earnedStars = computeEarnedStars(state.score, state.starThresholds);
    pushSfx(state, 'shift_end');
    for (const id of ids) {
      state.players[id].isMoving = false;
      state.players[id].isWorking = false;
    }
  }
}
