import type {
  ActionContext,
  GameEvent,
  GameState,
  IngredientItem,
  IngredientType,
  ItemState,
  OrderState,
  PlateItem,
  PlayerInput,
  PlayerState,
  RecipeId,
  StationState,
  StationType,
} from '../types/game';
import {
  RECIPES,
  addIngredientToPlate,
  canAddIngredientToPlate,
  canChop,
  canCook,
} from './recipes';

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
export const BURN_TIME = 6.0;
export const PLATE_RETURN_DELAY = 6.0;
export const ORDER_SPAWN_INTERVAL = 11;
export const MAX_ORDERS = 4;
export const INITIAL_ORDERS = 2;
export const INITIAL_PLATES = 4;
export const EVENT_LIFETIME = 4;

/** Spawn points by colorIndex (P1 coral, P2 teal). */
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
// Layout
// ---------------------------------------------------------------------------
interface LayoutCell {
  type: StationType;
  crate?: IngredientType;
}

function buildLayout(): Map<string, LayoutCell> {
  const m = new Map<string, LayoutCell>();
  const set = (gx: number, gz: number, cell: LayoutCell) => m.set(`${gx},${gz}`, cell);
  // Top wall (gz = 0)
  set(1, 0, { type: 'crate', crate: 'lettuce' });
  set(2, 0, { type: 'crate', crate: 'tomato' });
  set(4, 0, { type: 'serving_window' });
  set(6, 0, { type: 'crate', crate: 'meat' });
  set(7, 0, { type: 'crate', crate: 'bun' });
  // Left wall (gx = 0)
  set(0, 1, { type: 'cutting_board' });
  set(0, 2, { type: 'cutting_board' });
  set(0, 4, { type: 'trash' });
  // Right wall (gx = 9)
  set(9, 1, { type: 'stove' });
  set(9, 2, { type: 'stove' });
  // Bottom wall (gz = 6)
  set(2, 6, { type: 'sink' });
  set(3, 6, { type: 'plate_return' });
  set(5, 6, { type: 'plate_rack' });
  // Central prep island
  set(4, 3, { type: 'counter' });
  set(5, 3, { type: 'counter' });
  return m;
}

const LAYOUT = buildLayout();

function makeStations(): StationState[] {
  const stations: StationState[] = [];
  for (let gz = 0; gz < GRID_HEIGHT; gz++) {
    for (let gx = 0; gx < GRID_WIDTH; gx++) {
      const border = gx === 0 || gz === 0 || gx === GRID_WIDTH - 1 || gz === GRID_HEIGHT - 1;
      const cell = LAYOUT.get(`${gx},${gz}`) ?? { type: border ? 'counter' : 'floor' };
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
      stations.push(s);
    }
  }
  return stations;
}

export function createPlayer(id: string, name: string, colorIndex: 0 | 1): PlayerState {
  const spawn = SPAWN_POINTS[colorIndex];
  return {
    id,
    name,
    colorIndex,
    x: spawn.x,
    z: spawn.z,
    rotY: Math.PI, // facing the serving window (-z)
    isMoving: false,
    carrying: null,
    targetStationId: null,
    actionContext: 'NONE',
    isWorking: false,
  };
}

/** Adds (or replaces) a player at its color's spawn point. */
export function addPlayer(state: GameState, id: string, name: string, colorIndex: 0 | 1): PlayerState {
  const p = createPlayer(id, name, colorIndex);
  state.players[id] = p;
  return p;
}

export function removePlayer(state: GameState, id: string): void {
  delete state.players[id];
}

// ---------------------------------------------------------------------------
// Orders (deterministic, derived purely from state)
// ---------------------------------------------------------------------------
function hash32(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Recipe for the n-th order spawned this shift. First order is always a salad (onboarding). */
export function recipeForOrderIndex(index: number): RecipeId {
  if (index === 0) return 'salad';
  if (index === 1) return 'burger';
  return hash32(index) % 2 === 0 ? 'salad' : 'burger';
}

function spawnOrder(state: GameState): OrderState {
  // Orders only leave the list by being completed or failed, so this is the total spawned count.
  const index = state.ordersCompleted + state.ordersFailed + state.orders.length;
  const recipe = RECIPES[recipeForOrderIndex(index)];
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

// ---------------------------------------------------------------------------
// State creation
// ---------------------------------------------------------------------------
export function createInitialState(dayDuration = 150): GameState {
  const state: GameState = {
    gridWidth: GRID_WIDTH,
    gridHeight: GRID_HEIGHT,
    phase: 'menu',
    elapsedTime: 0,
    timeRemaining: dayDuration,
    dayDuration,
    score: 0,
    tips: 0,
    combo: 0,
    ordersCompleted: 0,
    ordersFailed: 0,
    players: { p1: createPlayer('p1', 'Şef 1', 0) },
    stations: makeStations(),
    orders: [],
    pendingPlateReturns: [],
    events: [],
  };
  for (let i = 0; i < INITIAL_ORDERS; i++) spawnOrder(state);
  return state;
}

/** Resets the shift (keeps the connected players, respawns them) and enters `playing`. */
export function startGame(state: GameState): void {
  const fresh = createInitialState(state.dayDuration);
  const players: Record<string, PlayerState> = {};
  for (const id of Object.keys(state.players).sort()) {
    const old = state.players[id];
    players[id] = createPlayer(old.id, old.name, old.colorIndex);
  }
  Object.assign(state, fresh, { players, phase: 'playing' as const });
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
  // Cooked meat dropped back on a stove resumes its burn countdown.
  if (s.type === 'stove' && item.kind === 'ingredient' && item.prep === 'cooked') s.progress = 1;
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

/** Whether `item` may be set down on an empty station of this type. */
function canPlaceOn(s: StationState, item: ItemState): boolean {
  switch (s.type) {
    case 'counter':
      return true;
    case 'cutting_board':
      return item.kind === 'ingredient';
    case 'stove':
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
      return c.contents.length > 0 ? 'TRASH' : 'NONE';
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
    if (s.type === 'stove' && canCook(c)) return 'COOK';
    return 'DROP';
  }
  if (isCleanPlate(c) && it.kind === 'ingredient' && canAddIngredientToPlate(c, it)) return 'PLATE';
  if (c.kind === 'ingredient' && isCleanPlate(it) && canAddIngredientToPlate(it, c)) return 'PLATE';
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
  p.carrying = null;
  state.pendingPlateReturns.push({ id: `ret_${state.ordersCompleted}`, timeLeft: PLATE_RETURN_DELAY });
  pushEvent(state, 'order_served', `+${order.reward + tip} ${RECIPES[order.recipeId].name}`, s);
}

function performAction(state: GameState, p: PlayerState, s: StationState, ctx: ActionContext): void {
  const c = p.carrying;
  switch (ctx) {
    case 'SERVE':
      servePlate(state, p, s);
      return;
    case 'TRASH':
      if (!c) return;
      if (c.kind === 'ingredient') p.carrying = null;
      else {
        c.contents = [];
        delete c.matchedRecipeId;
      }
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
      return;
    case 'PLATE':
      if (s.type === 'crate' && s.crateIngredient && isCleanPlate(c)) {
        addIngredientToPlate(c, { kind: 'ingredient', ingredient: s.crateIngredient, prep: 'raw' });
      } else if (isCleanPlate(c) && s.item && s.item.kind === 'ingredient') {
        if (addIngredientToPlate(c, s.item)) takeItem(s);
      } else if (c && c.kind === 'ingredient' && isCleanPlate(s.item)) {
        if (addIngredientToPlate(s.item, c)) p.carrying = null;
      }
      return;
    case 'DROP':
    case 'CHOP':
    case 'COOK':
    case 'WASH':
      if (!c) return; // empty-handed CHOP / WASH is driven by actionHeld
      if (s.type === 'crate') {
        p.carrying = null; // put a raw ingredient back
      } else if (s.type === 'plate_rack') {
        s.plateCount += 1;
        p.carrying = null;
      } else if (!s.item && canPlaceOn(s, c)) {
        placeItem(s, c);
        p.carrying = null;
      }
      return;
    default:
      return;
  }
}

function performHeldWork(state: GameState, p: PlayerState, s: StationState | undefined, dt: number): boolean {
  if (!s || p.carrying || !s.item) return false;
  if (s.type === 'cutting_board' && canChop(s.item)) {
    if (!s.isActive) {
      s.isActive = true;
      s.progress += dt / CHOP_TIME;
      if (s.progress >= 1) {
        (s.item as IngredientItem).prep = 'chopped';
        s.progress = 0;
      }
    }
    return true;
  }
  if (s.type === 'sink' && isDirtyPlate(s.item)) {
    if (!s.isActive) {
      s.isActive = true;
      s.progress += dt / WASH_TIME;
      if (s.progress >= 1) {
        s.item = null;
        s.progress = 0;
        const rack = state.stations.find((t) => t.type === 'plate_rack');
        if (rack) rack.plateCount += 1;
        pushEvent(state, 'plate_washed', 'Tabak yıkandı!', s);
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
          // Center inside the tile: push out along the shallowest axis.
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

function movePlayer(state: GameState, p: PlayerState, input: PlayerInput, dt: number): void {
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
  // Sub-step so large dt never tunnels through a tile.
  const dist = PLAYER_SPEED * dt;
  const steps = Math.max(1, Math.ceil(dist / (PLAYER_RADIUS * 0.5)));
  for (let i = 0; i < steps; i++) {
    p.x += (mx * PLAYER_SPEED * dt) / steps;
    p.z += (mz * PLAYER_SPEED * dt) / steps;
    resolveTileCollisions(state, p);
  }
}

// ---------------------------------------------------------------------------
// Step
// ---------------------------------------------------------------------------
const NO_INPUT: PlayerInput = { moveX: 0, moveZ: 0, actionPressed: false, actionHeld: false };

export function stepSimulation(state: GameState, dt: number, inputs: Record<string, PlayerInput>): void {
  if (state.phase !== 'playing') return;
  if (!(dt > 0)) return;
  dt = Math.min(dt, 0.1);

  const prevElapsed = state.elapsedTime;
  state.elapsedTime += dt;
  state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  state.events = state.events.filter((e) => state.elapsedTime - e.createdAt < EVENT_LIFETIME);

  for (const s of state.stations) {
    if (s.type === 'cutting_board' || s.type === 'sink') s.isActive = false;
  }

  const ids = Object.keys(state.players).sort();

  // 1) Movement
  for (const id of ids) movePlayer(state, state.players[id], inputs[id] ?? NO_INPUT, dt);
  resolvePlayerCollisions(state, ids);

  // 2) Interaction
  for (const id of ids) {
    const p = state.players[id];
    const input = inputs[id] ?? NO_INPUT;
    let target = findTargetStation(state, p);
    if (input.actionPressed && target) {
      performAction(state, p, target, computeActionContext(p, target));
    }
    p.isWorking = input.actionHeld ? performHeldWork(state, p, target, dt) : false;
    target = findTargetStation(state, p);
    p.targetStationId = target ? target.id : null;
    p.actionContext = computeActionContext(p, target);
  }

  // 3) Stoves
  for (const s of state.stations) {
    if (s.type !== 'stove') continue;
    const it = s.item;
    if (!it || it.kind !== 'ingredient' || it.ingredient !== 'meat') {
      s.isActive = false;
      s.isWarning = false;
      continue;
    }
    if (it.prep === 'chopped') {
      s.isActive = true;
      s.progress += dt / COOK_TIME;
      if (s.progress >= 1) {
        s.progress = 1;
        it.prep = 'cooked';
        s.burnProgress = 0;
        s.isWarning = true;
      }
    } else if (it.prep === 'cooked') {
      s.isActive = true;
      s.isWarning = true;
      s.progress = 1;
      s.burnProgress += dt / BURN_TIME;
      if (s.burnProgress >= 1) {
        s.burnProgress = 1;
        it.prep = 'burnt';
        s.isWarning = false;
        s.isActive = false;
        pushEvent(state, 'item_burnt', 'Et yandı!', s);
      }
    } else {
      s.isActive = false;
      s.isWarning = false;
    }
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
    for (const id of ids) {
      state.players[id].isMoving = false;
      state.players[id].isWorking = false;
    }
  }
}
