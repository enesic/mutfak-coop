import { beforeEach, describe, expect, it } from 'vitest';
import type {
  CustomerState,
  GameState,
  IngredientItem,
  PlateItem,
  PlayerInput,
  PotItem,
  StationState,
} from '../types/game';
import {
  APPLIANCE_CHAR_MAP,
  LEVELS,
  getApplianceIdFromChar,
  getLevel,
  placeApplianceOnLayout,
  removeApplianceFromLayout,
  rotateConveyorOnLayout,
  swapLayoutTiles,
  validateCustomLayout,
  validateLevel,
} from './levels';
import {
  RECIPES,
  RECIPE_IDS,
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
  getNextSteakStage,
  ingredientsForRecipe,
  matchRecipe,
  pourPotToPlate,
} from './recipes';
import {
  RUN_CARDS,
  RUN_MAIN_DISHES,
  applyRunCard,
  beginRunDay,
  buyBlueprint,
  buyCabinetBlueprint,
  createRunLayout,
  generateBlueprintOffers,
  generateCardChoices,
  getDayCustomerCount,
  getEffectiveDayCustomerCount,
  getRunCard,
  placeRunBlueprintAt,
  rerollRunBlueprints,
  startRogueliteRun,
  storeBlueprintInCabinet,
} from './roguelite';
import {
  BOOKING_DESK_BONUS,
  BURN_TIME,
  CHOP_TIME,
  CONVEYOR_TIME,
  COOK_TIME,
  CUSTOMER_EAT_TIME,
  CUSTOMER_SPAWN_INTERVAL,
  DASH_COOLDOWN,
  DASH_DURATION,
  DISHWASHER_WASH_TIME,
  GRID_HEIGHT,
  GRID_WIDTH,
  MESS_CLEAN_TIME,
  MESS_SLOW_MULT,
  MIXER_CHOP_TIME,
  POT_COOK_TIME,
  STEAK_STAGE_TIME,
  WASH_TIME,
  applyCustomizationPreview,
  computeEarnedStars,
  createInitialState,
  drainSfxQueue,
  startGame,
  stepSimulation,
} from './simulation';
import {
  APPLIANCES,
  UPGRADES,
  buyAppliance,
  buyUpgrade,
  createDefaultCustomization,
  createDefaultProgress,
  getUpgradeMultipliers,
  loadProgress,
  normalizeProgress,
  recordShiftResult,
  saveProgress,
} from './upgrades';
import { RoomManager, createMemoryBus, hydrateGameState, sanitizeForFirebase } from '../net/roomManager';

const DT = 1 / 60;
const IDLE: PlayerInput = { moveX: 0, moveZ: 0, actionPressed: false, actionHeld: false };

function ing(ingredient: IngredientItem['ingredient'], prep: IngredientItem['prep']): IngredientItem {
  return { kind: 'ingredient', ingredient, prep };
}
function plate(contents: PlateItem['contents'] = [], dirty = false): PlateItem {
  return { kind: 'plate', dirty, contents };
}
function dish(recipeId: keyof typeof RECIPES): PlateItem {
  return { kind: 'plate', dirty: false, contents: RECIPES[recipeId].ingredients.map((i) => ({ ...i })), matchedRecipeId: recipeId };
}
function stationOf(state: GameState, type: StationState['type'], n = 0): StationState {
  const s = state.stations.filter((t) => t.type === type)[n];
  if (!s) throw new Error(`no station ${type}`);
  return s;
}
function at(state: GameState, gx: number, gz: number): StationState {
  const s = state.stations.find((t) => t.gx === gx && t.gz === gz);
  if (!s) throw new Error(`no station at ${gx},${gz}`);
  return s;
}
const p1 = (s: GameState) => s.players.p1;

/** Teleports p1 onto a walkable tile adjacent to `st`, facing it. */
function faceStation(state: GameState, st: StationState): void {
  const dirs = [
    { dx: 0, dz: 1 },
    { dx: 0, dz: -1 },
    { dx: 1, dz: 0 },
    { dx: -1, dz: 0 },
  ];
  for (const d of dirs) {
    const f = state.stations.find((t) => t.gx === st.gx + d.dx && t.gz === st.gz + d.dz);
    if (f && (f.type === 'floor' || f.type === 'dining_floor')) {
      const p = p1(state);
      p.x = f.gx + 0.5;
      p.z = f.gz + 0.5;
      p.rotY = Math.atan2(-d.dx, -d.dz);
      return;
    }
  }
  throw new Error(`station ${st.id} not reachable`);
}
function step(state: GameState, input: Partial<PlayerInput> = {}, dt = DT): void {
  stepSimulation(state, dt, { p1: { ...IDLE, ...input } });
}
function press(state: GameState, st: StationState): void {
  faceStation(state, st);
  step(state, { actionPressed: true });
}
function contextAt(state: GameState, st: StationState): string {
  faceStation(state, st);
  step(state);
  return p1(state).actionContext;
}
function hold(state: GameState, st: StationState, seconds: number): void {
  faceStation(state, st);
  const n = Math.ceil(seconds / DT);
  for (let i = 0; i < n; i++) step(state, { actionHeld: true });
}
function idle(state: GameState, seconds: number, dt = 0.05): void {
  const n = Math.ceil(seconds / dt);
  for (let i = 0; i < n; i++) step(state, {}, dt);
}
function idleUntil(state: GameState, cond: () => boolean, maxSeconds = 30, dt = 0.05): void {
  const n = Math.ceil(maxSeconds / dt);
  for (let i = 0; i < n && !cond(); i++) step(state, {}, dt);
  if (!cond()) throw new Error('condition not reached');
}
function crate(state: GameState, ingredient: IngredientItem['ingredient']): StationState {
  const c = state.stations.find((t) => t.type === 'crate' && t.crateIngredient === ingredient);
  if (!c) throw new Error(`no crate for ${ingredient}`);
  return c;
}
function tableOf(state: GameState, c: CustomerState): StationState {
  return state.stations.find((t) => t.id === c.tableStationId)!;
}
/** Waits for the first customer to sit down and returns it. */
function firstSeatedCustomer(state: GameState): CustomerState {
  idleUntil(state, () => state.customers.some((c) => c.phase === 'seated_waiting'));
  return state.customers.find((c) => c.phase === 'seated_waiting')!;
}

// ---------------------------------------------------------------------------
describe('recipes & pot helpers', () => {
  it('defines all 10 recipes including multi-stage steaks and meat pie', () => {
    expect(RECIPE_IDS).toEqual([
      'salad',
      'burger',
      'soup',
      'cheeseburger',
      'steak',
      'steak_rare',
      'steak_medium',
      'steak_well',
      'pizza',
      'pie',
    ]);
    expect(RECIPES.salad).toMatchObject({ name: 'Taze Salata', reward: 40, timeLimit: 55 });
    expect(RECIPES.burger).toMatchObject({ name: 'Klasik Burger', reward: 65, timeLimit: 70 });
    expect(RECIPES.soup).toMatchObject({ name: 'Domates Çorbası', reward: 60, timeLimit: 68, usesPot: true });
    expect(RECIPES.cheeseburger).toMatchObject({ name: 'Peynirli Burger', reward: 85, timeLimit: 80 });
    expect(RECIPES.steak).toMatchObject({ name: 'Izgara Biftek', reward: 55, timeLimit: 60 });
    expect(RECIPES.steak_rare).toMatchObject({ name: 'Az Pişmiş Biftek', reward: 55, timeLimit: 60 });
    expect(RECIPES.steak_medium).toMatchObject({ name: 'Orta Pişmiş Biftek', reward: 60, timeLimit: 65 });
    expect(RECIPES.steak_well).toMatchObject({ name: 'İyi Pişmiş Biftek', reward: 65, timeLimit: 70 });
    expect(RECIPES.pizza).toMatchObject({ name: 'Odun Ateşi Pizza', reward: 80, timeLimit: 75 });
    expect(RECIPES.pie).toMatchObject({ name: 'Etli Turta', reward: 75, timeLimit: 72 });
    expect(ingredientsForRecipe('steak')).toEqual(['meat']);
    expect(ingredientsForRecipe('steak_rare')).toEqual(['meat']);
    expect(ingredientsForRecipe('pizza')).toEqual(['dough', 'tomato', 'cheese']);
    expect(ingredientsForRecipe('pie')).toEqual(['dough', 'meat']);
  });

  it('matches all recipes including steak and pizza', () => {
    expect(matchRecipe([{ ingredient: 'tomato', prep: 'chopped' }, { ingredient: 'lettuce', prep: 'chopped' }])).toBe(
      'salad',
    );
    expect(
      matchRecipe([
        { ingredient: 'meat', prep: 'cooked' },
        { ingredient: 'bun', prep: 'raw' },
        { ingredient: 'lettuce', prep: 'chopped' },
      ]),
    ).toBe('burger');
    expect(matchRecipe([{ ingredient: 'tomato', prep: 'cooked' }])).toBe('soup');
    expect(
      matchRecipe([
        { ingredient: 'cheese', prep: 'chopped' },
        { ingredient: 'tomato', prep: 'chopped' },
        { ingredient: 'meat', prep: 'cooked' },
        { ingredient: 'bun', prep: 'raw' },
      ]),
    ).toBe('cheeseburger');
    expect(matchRecipe([{ ingredient: 'steak', prep: 'cooked' }])).toBe('steak');
    expect(
      matchRecipe([
        { ingredient: 'cheese', prep: 'chopped' },
        { ingredient: 'dough', prep: 'cooked' },
        { ingredient: 'tomato', prep: 'chopped' },
      ]),
    ).toBe('pizza');
    expect(matchRecipe([{ ingredient: 'lettuce', prep: 'chopped' }])).toBeUndefined();
    expect(matchRecipe([{ ingredient: 'meat', prep: 'cooked' }])).toBeUndefined();
  });

  it('validates plate additions including cheese, steak, dough and preventing incompatible mixes', () => {
    expect(canAddIngredientToPlate(plate(), ing('bun', 'raw'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('lettuce', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('tomato', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('cheese', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'cooked'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('steak', 'cooked'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('dough', 'cooked'))).toBe(true);

    expect(canAddIngredientToPlate(plate(), ing('cheese', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('lettuce', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'chopped'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'burnt'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('steak', 'burnt'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('dough', 'chopped'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('dough', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate([], true), ing('bun', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate([{ ingredient: 'bun', prep: 'raw' }]), ing('bun', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate([{ ingredient: 'lettuce', prep: 'chopped' }]), ing('cheese', 'chopped'))).toBe(
      false,
    );
    // Steak is served alone; dough only goes with tomato + cheese.
    expect(canAddIngredientToPlate(plate([{ ingredient: 'steak', prep: 'cooked' }]), ing('tomato', 'chopped'))).toBe(
      false,
    );
    expect(canAddIngredientToPlate(plate([{ ingredient: 'dough', prep: 'cooked' }]), ing('cheese', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate([{ ingredient: 'dough', prep: 'cooked' }]), ing('bun', 'raw'))).toBe(false);
  });

  it('canChop / canCook / cookResult handle steak, dough, patty', () => {
    expect(canChop(ing('lettuce', 'raw'))).toBe(true);
    expect(canChop(ing('tomato', 'raw'))).toBe(true);
    expect(canChop(ing('meat', 'raw'))).toBe(true);
    expect(canChop(ing('cheese', 'raw'))).toBe(true);
    expect(canChop(ing('dough', 'raw'))).toBe(true);
    expect(canChop(ing('dough', 'chopped'))).toBe(false);
    expect(canChop(ing('cheese', 'chopped'))).toBe(false);
    expect(canChop(ing('bun', 'raw'))).toBe(false);
    expect(canChop(plate())).toBe(false);

    expect(canCook(ing('meat', 'chopped'))).toBe(true);
    expect(canCook(ing('meat', 'raw'))).toBe(true);
    expect(canCook(ing('steak_rare', 'cooked'))).toBe(true);
    expect(canCook(ing('steak_medium', 'cooked'))).toBe(true);
    expect(canCook(ing('steak_well', 'cooked'))).toBe(false);
    expect(canCook(ing('dough', 'chopped'))).toBe(true);
    expect(canCook(ing('dough', 'raw'))).toBe(false);
    expect(canCook(ing('pie', 'raw'))).toBe(true);
    expect(canCook(ing('pie', 'cooked'))).toBe(false);
    expect(canCook(ing('cheese', 'chopped'))).toBe(false);
    expect(canCook(ing('steak', 'cooked'))).toBe(false);

    expect(cookResult(ing('meat', 'raw'))).toEqual(ing('steak_rare', 'cooked'));
    expect(cookResult(ing('steak_rare', 'cooked'))).toEqual(ing('steak_medium', 'cooked'));
    expect(cookResult(ing('steak_medium', 'cooked'))).toEqual(ing('steak_well', 'cooked'));
    expect(cookResult(ing('meat', 'chopped'))).toEqual(ing('meat', 'cooked'));
    expect(cookResult(ing('dough', 'chopped'))).toEqual(ing('dough', 'cooked'));
    expect(cookResult(ing('pie', 'raw'))).toEqual(ing('pie', 'cooked'));
  });

  it('pot helpers manage tomato filling, cooking readiness, and pouring', () => {
    const pot = createPot();
    expect(pot).toEqual({ kind: 'pot', ingredient: 'tomato', count: 0, maxCount: 3, prep: 'raw' });
    expect(canAddToPot(pot, ing('tomato', 'raw'))).toBe(false);
    expect(canAddToPot(pot, ing('lettuce', 'chopped'))).toBe(false);
    expect(canAddToPot(pot, ing('tomato', 'chopped'))).toBe(true);

    expect(addToPot(pot, ing('tomato', 'chopped'))).toBe(true);
    expect(addToPot(pot, ing('tomato', 'chopped'))).toBe(true);
    expect(canCookPot(pot)).toBe(false);
    expect(addToPot(pot, ing('tomato', 'chopped'))).toBe(true);
    expect(canCookPot(pot)).toBe(true);
    expect(addToPot(pot, ing('tomato', 'chopped'))).toBe(false);

    const p = plate();
    expect(canPourPotToPlate(pot, p)).toBe(false);
    pot.prep = 'cooked';
    expect(canPourPotToPlate(pot, plate([], true))).toBe(false);
    expect(canPourPotToPlate(pot, plate([{ ingredient: 'bun', prep: 'raw' }]))).toBe(false);
    expect(canPourPotToPlate(pot, p)).toBe(true);
    expect(pourPotToPlate(pot, p)).toBe(true);
    expect(p.matchedRecipeId).toBe('soup');
    expect(p.contents).toEqual([{ ingredient: 'tomato', prep: 'cooked' }]);
    expect(pot.count).toBe(0);
    expect(pot.prep).toBe('raw');
  });
});

// ---------------------------------------------------------------------------
describe('12 x 9 restaurant levels', () => {
  it('defines 5 valid restaurant levels with the requested metadata', () => {
    expect(LEVELS).toHaveLength(5);
    expect(LEVELS.map((l) => l.name)).toEqual([
      'Küçük Bistro',
      'Çorba Köşesi',
      'Burger Dükkanı',
      'İtalyan Pizzacısı',
      'Şefin Büyük Salonu',
    ]);
    expect(LEVELS.map((l) => l.theme)).toEqual(['bistro', 'terracotta', 'diner', 'sage', 'royal']);
    expect(LEVELS.map((l) => l.dayDuration)).toEqual([125, 140, 145, 155, 170]);
    expect(LEVELS.map((l) => l.allowedRecipes)).toEqual([
      ['salad', 'steak'],
      ['salad', 'soup'],
      ['burger', 'cheeseburger'],
      ['pizza', 'steak'],
      ['salad', 'burger', 'soup', 'cheeseburger', 'steak', 'pizza'],
    ]);
    expect(LEVELS.map((l) => l.starThresholds)).toEqual([
      [120, 220, 340],
      [150, 260, 390],
      [180, 310, 460],
      [220, 370, 540],
      [280, 460, 680],
    ]);
    const tableCounts = LEVELS.map((l) => l.layout.join('').split('').filter((c) => c === 'U').length);
    expect(tableCounts).toEqual([2, 3, 3, 3, 4]);
    for (const lvl of LEVELS) {
      expect(validateLevel(lvl)).toEqual([]);
      expect(validateCustomLayout(lvl.layout, lvl)).toEqual({ valid: true });
    }
    expect(getLevel(3).name).toBe('Burger Dükkanı');
    expect(getLevel(999).id).toBe(1);
  });

  it('follows the dining room / divider / kitchen structure', () => {
    for (const lvl of LEVELS) {
      const L = lvl.layout;
      expect(L).toHaveLength(9);
      for (const row of L) expect(row).toHaveLength(12);
      // gz = 0: plants at corners, door at (5, 0)
      expect(L[0][0]).toBe('P');
      expect(L[0][11]).toBe('P');
      expect(L[0][5]).toBe('E');
      // gz = 1: tables with open dining floor north and south
      for (let gx = 0; gx < 12; gx++) {
        if (L[1][gx] === 'U') {
          expect(L[0][gx]).toBe(',');
          expect(L[2][gx]).toBe(',');
        } else {
          expect(L[1][gx]).toBe(',');
        }
      }
      expect(L[2]).toBe(',,,,,,,,,,,,');
      // gz = 3: divider with a 2-wide walk-through gap
      expect(L[3]).toBe('#####..#####');
      // kitchen has exactly 2 boards and 2 stoves
      const kitchen = L.slice(4).join('');
      expect(kitchen.split('').filter((c) => c === 'K')).toHaveLength(2);
      expect(kitchen.split('').filter((c) => c === 'S')).toHaveLength(2);
      expect(kitchen).toContain('1');
      expect(kitchen).toContain('2');
    }
  });

  it('creates 12x9 states with a soup pot only where allowed, 6 plates, and no initial tickets', () => {
    for (const lvl of LEVELS) {
      const s = createInitialState(lvl.id);
      expect(s.gridWidth).toBe(GRID_WIDTH);
      expect(s.gridHeight).toBe(GRID_HEIGHT);
      expect(s.gridWidth).toBe(12);
      expect(s.gridHeight).toBe(9);
      expect(s.stations).toHaveLength(12 * 9);
      const pots = s.stations.filter((st) => st.item?.kind === 'pot');
      if (lvl.allowedRecipes.includes('soup')) {
        expect(pots).toHaveLength(1);
        expect(pots[0].type).toBe('stove');
      } else {
        expect(pots).toHaveLength(0);
      }
      expect(stationOf(s, 'plate_rack').plateCount).toBe(6);
      expect(s.orders).toEqual([]);
      expect(s.customers).toEqual([]);
      expect(stationOf(s, 'door')).toMatchObject({ gx: 5, gz: 0 });
    }
    const pizza = createInitialState(4);
    expect(crate(pizza, 'dough').crateIngredient).toBe('dough');
  });
});

// ---------------------------------------------------------------------------
describe('upgrades & persistence', () => {
  it('defines 5 upgrades with 3 levels each', () => {
    expect(UPGRADES).toHaveLength(5);
    for (const u of UPGRADES) {
      expect(u.maxLevel).toBe(3);
      expect(u.costs).toHaveLength(3);
      expect(u.effectLabels).toHaveLength(3);
    }
  });

  it('computes multipliers correctly', () => {
    const base = getUpgradeMultipliers();
    expect(base).toEqual({ stoveSpeed: 1, chopSpeed: 1, washSpeed: 1, moveSpeed: 1, extraTime: 0 });
    const maxed = getUpgradeMultipliers({
      fast_stove: 3,
      sharp_knife: 3,
      turbo_sink: 3,
      extra_time: 3,
      non_slip_shoes: 3,
    });
    expect(maxed.stoveSpeed).toBeCloseTo(1.45);
    expect(maxed.chopSpeed).toBeCloseTo(1.6);
    expect(maxed.washSpeed).toBeCloseTo(1.75);
    expect(maxed.moveSpeed).toBeCloseTo(1.24);
    expect(maxed.extraTime).toBe(30);
  });

  it('buys upgrades, tracks coins, and unlocks levels on shift completion', () => {
    const p = createDefaultProgress();
    expect(buyUpgrade(p, 'fast_stove')).toBe(false);
    recordShiftResult(p, 1, 200, 0);
    expect(p.coins).toBe(200);
    expect(p.unlockedLevel).toBe(1);
    expect(p.levelStars[1]).toBe(0);

    recordShiftResult(p, 1, 150, 2);
    expect(p.coins).toBe(350);
    expect(p.unlockedLevel).toBe(2);
    expect(p.levelStars[1]).toBe(2);

    recordShiftResult(p, 1, 50, 1);
    expect(p.levelStars[1]).toBe(2);

    expect(buyUpgrade(p, 'fast_stove')).toBe(true);
    expect(p.upgrades.fast_stove).toBe(1);
    expect(p.coins).toBe(320);
    expect(buyUpgrade(p, 'fast_stove')).toBe(true);
    expect(p.upgrades.fast_stove).toBe(2);
    expect(p.coins).toBe(140);
    expect(buyUpgrade(p, 'fast_stove')).toBe(false);
  });

  it('loadProgress / saveProgress work safely in Node without throwing', () => {
    const p = loadProgress();
    expect(p.unlockedLevel).toBe(1);
    expect(() => saveProgress(p)).not.toThrow();

    const store = new Map<string, string>();
    const prev = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    };
    try {
      const saved = createDefaultProgress();
      saved.coins = 420;
      saved.unlockedLevel = 3;
      saved.upgrades.sharp_knife = 2;
      saved.soundEnabled = false;
      expect(saveProgress(saved)).toBe(true);
      expect(loadProgress()).toEqual(saved);
    } finally {
      (globalThis as { localStorage?: Storage }).localStorage = prev;
    }
  });
});

// ---------------------------------------------------------------------------
describe('movement & collision', () => {
  let s: GameState;
  beforeEach(() => {
    s = createInitialState(1);
    startGame(s);
  });

  it('spawns chefs in the kitchen and moves at ~3.8 tiles/s scaled by non_slip_shoes', () => {
    expect(p1(s)).toMatchObject({ x: 4.5, z: 6.5 });
    step(s, { moveX: 1 }, 0.1);
    expect(p1(s).x).toBeCloseTo(4.88, 2);

    const fast = createInitialState(1, { non_slip_shoes: 3 });
    startGame(fast);
    step(fast, { moveX: 1 }, 0.1);
    expect(p1(fast).x).toBeGreaterThan(p1(s).x + 0.08);
  });

  it('collides with island counters and kitchen walls', () => {
    for (let i = 0; i < 60; i++) step(s, { moveX: -1 });
    expect(p1(s).x).toBeGreaterThanOrEqual(4 + 0.32 - 1e-6); // island counter at (3, 6)
    for (let i = 0; i < 120; i++) step(s, { moveZ: 1 });
    expect(p1(s).z).toBeLessThanOrEqual(8 - 0.32 + 1e-6); // bottom wall row
  });

  it('walks through the 2-tile divider gap into the dining room and is blocked by tables', () => {
    p1(s).x = 6;
    p1(s).z = 5.5;
    for (let i = 0; i < 60; i++) step(s, { moveZ: -1 });
    expect(p1(s).z).toBeLessThan(2.5); // reached the dining service aisle
    // The divider counter row blocks chefs outside the gap.
    const q = createInitialState(1);
    startGame(q);
    q.players.p1.x = 2.5;
    q.players.p1.z = 4.5;
    for (let i = 0; i < 60; i++) stepSimulation(q, DT, { p1: { ...IDLE, moveZ: -1 } });
    expect(q.players.p1.z).toBeGreaterThanOrEqual(4 + 0.32 - 1e-6);
    // Tables are solid: walking north from (3.5, 2.5) stops at the table (3, 1).
    p1(s).x = 3.5;
    p1(s).z = 2.5;
    for (let i = 0; i < 60; i++) step(s, { moveZ: -1 });
    expect(p1(s).z).toBeGreaterThanOrEqual(2 + 0.32 - 1e-6);
  });
});

// ---------------------------------------------------------------------------
describe('steak & pizza', () => {
  it('grills raw meat through rare -> medium -> well-done steak, plates it, and burns after well-done', () => {
    const s = createInitialState(1);
    startGame(s);
    const stove = stationOf(s, 'stove');
    press(s, crate(s, 'meat'));
    expect(p1(s).carrying).toEqual(ing('meat', 'raw'));
    expect(contextAt(s, stove)).toBe('COOK');
    step(s, { actionPressed: true });
    expect(stove.item).toEqual(ing('meat', 'raw'));
    drainSfxQueue(s);
    idle(s, STEAK_STAGE_TIME - 0.3);
    expect(stove.isActive).toBe(true);
    expect((stove.item as IngredientItem).ingredient).toBe('meat');
    idle(s, 0.4);
    expect(stove.item).toEqual(ing('steak_rare', 'cooked'));
    expect(stove.isWarning).toBe(false);
    expect(drainSfxQueue(s)).toContain('cook_done');

    // Plate rare steak straight from the stove
    press(s, stationOf(s, 'plate_rack'));
    expect(contextAt(s, stove)).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((p1(s).carrying as PlateItem).matchedRecipeId).toBe('steak_rare');
    expect(stove.item).toBeNull();

    // A second steak left on the stove progresses rare -> medium -> well -> burnt
    stove.item = ing('meat', 'raw');
    idle(s, STEAK_STAGE_TIME * 3 + BURN_TIME + 0.6);
    expect(stove.item).toEqual(ing('steak_well', 'burnt'));
    expect(s.events.some((e) => e.type === 'item_burnt')).toBe(true);
  });

  it('chopped meat still cooks into a burger patty', () => {
    const s = createInitialState(3);
    startGame(s);
    const stove = stationOf(s, 'stove');
    stove.item = ing('meat', 'chopped');
    idle(s, COOK_TIME + 0.1);
    expect(stove.item).toEqual(ing('meat', 'cooked'));
  });

  it('assembles a pizza: dough -> board -> stove + chopped tomato + chopped cheese', () => {
    const s = createInitialState(4);
    startGame(s);
    const board = stationOf(s, 'cutting_board');
    const stove = stationOf(s, 'stove');
    const counter = at(s, 4, 5);
    expect(counter.type).toBe('counter');

    press(s, stationOf(s, 'plate_rack'));
    press(s, counter);
    expect(counter.item?.kind).toBe('plate');

    // Dough: raw -> chopped (rolled) -> cooked
    press(s, crate(s, 'dough'));
    expect(contextAt(s, board)).toBe('CHOP');
    step(s, { actionPressed: true });
    hold(s, board, CHOP_TIME + 0.1);
    expect(board.item).toEqual(ing('dough', 'chopped'));
    press(s, board);
    expect(contextAt(s, stove)).toBe('COOK');
    step(s, { actionPressed: true });
    idle(s, COOK_TIME + 0.1);
    expect(stove.item).toEqual(ing('dough', 'cooked'));
    press(s, stove);
    press(s, counter);

    for (const item of ['tomato', 'cheese'] as const) {
      press(s, crate(s, item));
      press(s, board);
      hold(s, board, CHOP_TIME + 0.1);
      press(s, board);
      press(s, counter);
    }
    expect((counter.item as PlateItem).matchedRecipeId).toBe('pizza');
  });
});

// ---------------------------------------------------------------------------
describe('customers & table service', () => {
  let s: GameState;
  beforeEach(() => {
    s = createInitialState(1);
    startGame(s);
  });

  it('spawns the first customer at the door at t = 0.5s and walks them to a table seat', () => {
    idle(s, 0.45, DT);
    expect(s.customers).toHaveLength(0);
    idleUntil(s, () => s.customers.length === 1, 0.2, DT);
    expect(s.elapsedTime).toBeCloseTo(0.5, 1);
    const c = s.customers[0];
    expect(c).toMatchObject({ id: 'cust_0', phase: 'entering', recipeId: 'salad', patience: 55, maxPatience: 55 });
    expect(c.x).toBeCloseTo(5.5, 1);
    expect(c.z).toBeCloseTo(0.5, 1);
    expect(c.colorIndex).toBeGreaterThanOrEqual(0);
    expect(c.colorIndex).toBeLessThan(6);
    const table = tableOf(s, c);
    expect(table.type).toBe('table');
    expect(s.orders).toHaveLength(0);

    // Walks at 2.4 tiles/s
    const x0 = c.x;
    idle(s, 0.25, DT);
    expect(Math.abs(c.x - x0)).toBeCloseTo(0.6, 1);

    idleUntil(s, () => c.phase === 'seated_waiting');
    expect(c.x).toBeCloseTo(table.gx + 0.5, 5);
    expect(c.z).toBeCloseTo(table.gz - 0.32, 5);
    expect(c.rotY).toBe(0);
    expect(s.orders).toHaveLength(1);
    expect(s.orders[0]).toMatchObject({
      recipeId: 'salad',
      customerId: c.id,
      tableStationId: table.id,
      maxTime: 55,
      reward: 40,
    });
    // Linked order timer mirrors customer patience
    idle(s, 1);
    expect(s.orders[0].timeLeft).toBeCloseTo(c.patience, 5);
    expect(c.patience).toBeLessThan(55);
  });

  it('full lifecycle: serve at table -> eat -> dirty plate on table -> pick up & wash -> leave', () => {
    const c = firstSeatedCustomer(s);
    const table = tableOf(s, c);
    const rack = stationOf(s, 'plate_rack');
    const sink = stationOf(s, 'sink');

    // Empty-handed at an occupied table: nothing to do
    expect(contextAt(s, table)).toBe('NONE');

    // Wrong dish
    p1(s).carrying = dish('steak');
    drainSfxQueue(s);
    expect(contextAt(s, table)).toBe('SERVE');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).not.toBeNull();
    expect(c.phase).toBe('seated_waiting');
    expect(s.events.some((e) => e.type === 'wrong_dish')).toBe(true);
    expect(drainSfxQueue(s)).toContain('serve_wrong');

    // Correct dish
    p1(s).carrying = dish('salad');
    expect(contextAt(s, table)).toBe('SERVE');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toBeNull();
    expect(table.item).toMatchObject({ kind: 'plate', dirty: false, matchedRecipeId: 'salad' });
    expect(s.ordersCompleted).toBe(1);
    expect(s.combo).toBe(1);
    expect(s.score).toBeGreaterThan(40);
    expect(s.tips).toBe(s.score - 40);
    expect(s.orders).toHaveLength(0);
    expect(c.phase).toBe('eating');
    expect(c.eatProgress).toBeGreaterThanOrEqual(0);
    expect(c.eatProgress).toBeLessThan(0.05);
    expect(s.events.some((e) => e.type === 'order_served')).toBe(true);
    expect(drainSfxQueue(s)).toContain('serve_ok');

    // Cannot grab the meal while the customer eats
    expect(contextAt(s, table)).toBe('NONE');
    idle(s, CUSTOMER_EAT_TIME / 2);
    expect(c.eatProgress).toBeGreaterThan(0.4);
    expect(c.eatProgress).toBeLessThan(1);
    idle(s, CUSTOMER_EAT_TIME / 2 + 0.2);
    expect(table.item).toEqual({ kind: 'plate', dirty: true, contents: [] });
    expect(c.phase).toBe('leaving');

    // Dirty plate blocks the table for new customers until cleared
    idleUntil(s, () => !s.customers.includes(c));
    expect(s.customers.every((x) => x.tableStationId !== table.id)).toBe(true);

    expect(contextAt(s, table)).toBe('PICK_UP');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toEqual({ kind: 'plate', dirty: true, contents: [] });
    expect(table.item).toBeNull();

    // Wash it at the sink
    const before = rack.plateCount;
    expect(contextAt(s, sink)).toBe('WASH');
    step(s, { actionPressed: true });
    hold(s, sink, WASH_TIME + 0.1);
    expect(sink.item).toBeNull();
    expect(rack.plateCount).toBe(before + 1);
  });

  it('customer walks back to the door and despawns', () => {
    const c = firstSeatedCustomer(s);
    p1(s).carrying = dish(c.recipeId);
    press(s, tableOf(s, c));
    expect(c.phase).toBe('eating');
    idleUntil(s, () => c.phase === 'leaving');
    idle(s, 0.2, DT);
    expect(c.z).toBeCloseTo(0.5, 5); // back on the aisle
    idleUntil(s, () => !s.customers.some((x) => x.id === c.id));
  });

  it('patience expiry removes the order, resets combo, and the customer leaves', () => {
    const c = firstSeatedCustomer(s);
    s.combo = 3;
    c.patience = 0.01;
    drainSfxQueue(s);
    step(s);
    expect(c.phase).toBe('leaving');
    expect(s.ordersFailed).toBe(1);
    expect(s.combo).toBe(0);
    expect(s.orders.some((o) => o.customerId === c.id)).toBe(false);
    expect(s.events.some((e) => e.type === 'order_expired')).toBe(true);
    expect(drainSfxQueue(s)).toContain('order_expired');
    // Table stays clean (no plate), so it is free again once they walk out.
    expect(tableOf(s, c).item).toBeNull();
    idleUntil(s, () => !s.customers.includes(c));
  });

  it('spawns the next customer every ~7.5s, never more than the free tables', () => {
    idle(s, 0.6, DT);
    expect(s.customers).toHaveLength(1);
    idle(s, CUSTOMER_SPAWN_INTERVAL - 0.3);
    expect(s.customers).toHaveLength(1);
    idle(s, 0.5);
    expect(s.customers).toHaveLength(2);
    expect(s.customers[1].recipeId).toBe('steak');
    expect(new Set(s.customers.map((c) => c.tableStationId)).size).toBe(2);
    // Both tables taken: no third customer
    idle(s, CUSTOMER_SPAWN_INTERVAL + 1);
    const seatedOrWalking = s.customers.filter((c) => c.phase !== 'leaving');
    expect(seatedOrWalking.length).toBeLessThanOrEqual(2);
    expect(s.customers).toHaveLength(2);
  });

  it('a table with an item cannot receive a new customer', () => {
    const tables = s.stations.filter((t) => t.type === 'table');
    for (const t of tables) t.item = plate([], true);
    idle(s, 10);
    expect(s.customers).toHaveLength(0);
    tables[1].item = null;
    idle(s, 0.2);
    expect(s.customers).toHaveLength(1);
    expect(s.customers[0].tableStationId).toBe(tables[1].id);
  });

  it('runs a long shift without exceeding the table count', () => {
    for (let i = 0; i < 1200; i++) {
      step(s, {}, 0.1);
      if (s.phase !== 'playing') break;
      const active = s.customers.filter((c) => c.phase !== 'leaving');
      expect(active.length).toBeLessThanOrEqual(2);
    }
    expect(s.ordersFailed).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
describe('tomato soup pot lifecycle (Level 2)', () => {
  let s: GameState;
  beforeEach(() => {
    s = createInitialState(2);
    startGame(s);
  });

  it('fills pot with 3 chopped tomatoes, auto-cooks, pours both ways, and serves at a table', () => {
    const stove = stationOf(s, 'stove', 0);
    expect(stove.item?.kind).toBe('pot');
    const board = stationOf(s, 'cutting_board');
    const rack = stationOf(s, 'plate_rack');

    for (let i = 0; i < 3; i++) {
      press(s, crate(s, 'tomato'));
      press(s, board);
      hold(s, board, CHOP_TIME + 0.1);
      press(s, board);
      expect(contextAt(s, stove)).toBe(i === 2 ? 'COOK' : 'PLATE');
      step(s, { actionPressed: true });
    }
    expect((stove.item as PotItem).count).toBe(3);

    drainSfxQueue(s);
    idle(s, POT_COOK_TIME - 0.3);
    expect(stove.isActive).toBe(true);
    expect((stove.item as PotItem).prep).toBe('raw');
    idle(s, 0.4);
    expect((stove.item as PotItem).prep).toBe('cooked');
    expect(stove.isWarning).toBe(true);
    expect(drainSfxQueue(s)).toContain('cook_done');

    press(s, rack);
    expect(contextAt(s, stove)).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((p1(s).carrying as PlateItem).matchedRecipeId).toBe('soup');
    expect((stove.item as PotItem).count).toBe(0);
    expect(stove.isWarning).toBe(false);

    // Serve it to a seated customer who wants soup
    const c = firstSeatedCustomer(s);
    c.recipeId = 'soup';
    const order = s.orders.find((o) => o.customerId === c.id)!;
    order.recipeId = 'soup';
    order.reward = RECIPES.soup.reward;
    press(s, tableOf(s, c));
    expect(s.ordersCompleted).toBe(1);
    expect(s.score).toBeGreaterThanOrEqual(60);

    // Pour while carrying the cooked pot onto a plate on a counter
    const counter = at(s, 5, 5);
    expect(counter.type).toBe('counter');
    counter.item = plate();
    p1(s).carrying = { kind: 'pot', ingredient: 'tomato', count: 3, maxCount: 3, prep: 'cooked' };
    expect(contextAt(s, counter)).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((counter.item as PlateItem).matchedRecipeId).toBe('soup');
    expect((p1(s).carrying as PotItem).count).toBe(0);
  });

  it('burns soup if left on stove too long and trash resets pot without losing it', () => {
    const stove = stationOf(s, 'stove', 0);
    stove.item = { kind: 'pot', ingredient: 'tomato', count: 3, maxCount: 3, prep: 'cooked' };
    stove.progress = 1;
    drainSfxQueue(s);
    idle(s, BURN_TIME / 2);
    expect(drainSfxQueue(s)).toContain('burn_warn');
    idle(s, BURN_TIME / 2 + 0.3);
    expect((stove.item as PotItem).prep).toBe('burnt');
    expect(drainSfxQueue(s)).toContain('burn');

    press(s, stove);
    expect(p1(s).carrying?.kind).toBe('pot');
    expect(contextAt(s, stationOf(s, 'trash'))).toBe('TRASH');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toEqual(createPot());
  });
});

// ---------------------------------------------------------------------------
describe('cheeseburger, upgrades, legacy window & determinism', () => {
  it('assembles a cheeseburger on Level 3', () => {
    const s = createInitialState(3);
    startGame(s);
    const board = stationOf(s, 'cutting_board');
    const stove = stationOf(s, 'stove');
    const counter = at(s, 3, 5);
    expect(counter.type).toBe('counter');

    press(s, stationOf(s, 'plate_rack'));
    press(s, counter);

    press(s, crate(s, 'meat'));
    press(s, board);
    hold(s, board, CHOP_TIME + 0.1);
    press(s, board);
    press(s, stove);
    idle(s, COOK_TIME + 0.1);
    expect(stove.item).toEqual(ing('meat', 'cooked'));
    press(s, stove);
    press(s, counter);

    for (const item of ['cheese', 'tomato'] as const) {
      press(s, crate(s, item));
      press(s, board);
      hold(s, board, CHOP_TIME + 0.1);
      press(s, board);
      press(s, counter);
    }
    press(s, crate(s, 'bun'));
    press(s, counter);
    expect((counter.item as PlateItem).matchedRecipeId).toBe('cheeseburger');
  });

  it('upgrade speedups for chop, cook, wash and extra time', () => {
    const s = createInitialState(1, { fast_stove: 3, sharp_knife: 3, turbo_sink: 3, extra_time: 2 });
    startGame(s);
    expect(s.dayDuration).toBe(getLevel(1).dayDuration + 20);
    expect(s.timeRemaining).toBe(getLevel(1).dayDuration + 20);

    const board = stationOf(s, 'cutting_board');
    press(s, crate(s, 'lettuce'));
    press(s, board);
    drainSfxQueue(s);
    hold(s, board, CHOP_TIME / 1.6 + 0.05);
    expect((board.item as IngredientItem).prep).toBe('chopped');
    expect(drainSfxQueue(s)).toContain('chop');

    const stove = stationOf(s, 'stove');
    stove.item = ing('meat', 'chopped');
    idle(s, COOK_TIME / 1.45 + 0.1);
    expect(stove.item).toEqual(ing('meat', 'cooked'));

    const sink = stationOf(s, 'sink');
    const rack = stationOf(s, 'plate_rack');
    const beforePlates = rack.plateCount;
    sink.item = plate([], true);
    drainSfxQueue(s);
    hold(s, sink, WASH_TIME / 1.75 + 0.05);
    expect(sink.item).toBeNull();
    expect(rack.plateCount).toBe(beforePlates + 1);
    expect(drainSfxQueue(s)).toContain('wash_done');
  });

  it('legacy serving window still serves non-customer ticket orders; stars & shift end', () => {
    const s = createInitialState(1);
    startGame(s);
    const win = at(s, 4, 3); // divider counter turned into a pass-through window
    win.type = 'serving_window';
    win.id = 'serving_window_4_3';

    drainSfxQueue(s);
    p1(s).carrying = plate([{ ingredient: 'lettuce', prep: 'chopped' }]);
    press(s, win);
    expect(p1(s).carrying).not.toBeNull();
    expect(drainSfxQueue(s)).toContain('serve_wrong');

    s.orders.push({ id: 't1', recipeId: 'salad', timeLeft: 55, maxTime: 55, reward: 40 });
    p1(s).carrying = dish('salad');
    press(s, win);
    expect(s.ordersCompleted).toBe(1);
    expect(p1(s).carrying).toBeNull();
    expect(drainSfxQueue(s)).toContain('serve_ok');

    s.orders.push({ id: 'exp', recipeId: 'salad', timeLeft: 0.01, maxTime: 55, reward: 40 });
    step(s);
    expect(s.orders.some((o) => o.id === 'exp')).toBe(false);
    expect(s.ordersFailed).toBe(1);

    s.score = s.starThresholds[1];
    expect(computeEarnedStars(s.score, s.starThresholds)).toBe(2);

    s.timeRemaining = 0.02;
    drainSfxQueue(s);
    idle(s, 0.05);
    expect(s.phase).toBe('ended');
    expect(drainSfxQueue(s)).toContain('shift_end');
  });

  it('is deterministic across identical runs (with customers)', () => {
    const a = createInitialState(5, { sharp_knife: 1 });
    const b = createInitialState(5, { sharp_knife: 1 });
    startGame(a);
    startGame(b);
    for (let i = 0; i < 1500; i++) {
      const input = {
        p1: {
          moveX: Math.sin(i / 25),
          moveZ: Math.cos(i / 19),
          actionPressed: i % 40 === 0,
          actionHeld: i % 3 === 0,
        },
      };
      stepSimulation(a, DT, input);
      stepSimulation(b, DT, input);
    }
    expect(a.customers.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });
});

// ---------------------------------------------------------------------------
describe('custom layouts, customization & preview', () => {
  it('swapLayoutTiles swaps tiles on 12x9 and locks spawns, door & bounds', () => {
    const orig = [...getLevel(1).layout];
    const swapped = swapLayoutTiles(orig, 1, 8, 2, 8); // L <-> T
    expect(swapped[8][1]).toBe('T');
    expect(swapped[8][2]).toBe('L');
    expect(orig[8][1]).toBe('L');

    expect(swapLayoutTiles(orig, 4, 6, 1, 8)).toEqual(orig); // '1'
    expect(swapLayoutTiles(orig, 1, 8, 7, 6)).toEqual(orig); // '2'
    expect(swapLayoutTiles(orig, 5, 0, 6, 0)).toEqual(orig); // door
    expect(swapLayoutTiles(orig, -1, 0, 1, 0)).toEqual(orig);
    expect(swapLayoutTiles(orig, 1, 0, 12, 0)).toEqual(orig);
    expect(swapLayoutTiles(orig, 1, 0, 1, 9)).toEqual(orig);
    expect(swapLayoutTiles(orig, 1, 0, 1, 0)).toEqual(orig);
    // Old 10x7 layouts are not touched
    const old = ['#LT#O#MB##', 'K........S', 'K........S', '#...##...#', 'X...12...#', '#........#', '##WD#R####'];
    expect(swapLayoutTiles(old, 1, 0, 2, 0)).toEqual(old);
  });

  it('validateCustomLayout accepts valid swaps and rejects broken restaurants', () => {
    const lvl1 = getLevel(1);
    expect(validateCustomLayout(swapLayoutTiles(lvl1.layout, 1, 8, 4, 8), lvl1)).toEqual({ valid: true });
    // Move a table along the table row
    expect(validateCustomLayout(swapLayoutTiles(lvl1.layout, 3, 1, 2, 1), lvl1)).toEqual({ valid: true });

    // Old 10x7 maps are rejected
    const old = ['#LT#O#MB##', 'K........S', 'K........S', '#...##...#', 'X...12...#', '#........#', '##WD#R####'];
    expect(validateCustomLayout(old, lvl1)).toMatchObject({ valid: false });

    // Stove into an unreachable kitchen wall corner
    const corner = swapLayoutTiles(lvl1.layout, 11, 4, 0, 8);
    expect(validateCustomLayout(corner, lvl1).valid).toBe(false);

    // Closing the divider gap splits chefs from the dining room tables
    const closed = lvl1.layout.map((r, gz) => (gz === 3 ? '############' : r));
    expect(validateCustomLayout(closed, lvl1)).toMatchObject({ valid: false });

    // Wall between the two spawns
    const split = lvl1.layout.map((r) => r);
    split[3] = '############';
    split[4] = 'K.....#....S';
    split[5] = 'K.....#....S';
    split[6] = '#..#1.#2#..X';
    split[7] = '#.....#....#';
    expect(validateCustomLayout(split, lvl1).valid).toBe(false);

    // Kitchen floor on the outer wall
    const openWall = swapLayoutTiles(lvl1.layout, 1, 7, 0, 7);
    expect(validateCustomLayout(openWall, lvl1).valid).toBe(false);

    // Missing meat crate (steak needs meat)
    const noMeat = lvl1.layout.map((r) => r.replace('M', '#'));
    expect(validateCustomLayout(noMeat, lvl1).valid).toBe(false);

    // Pizza level without a dough crate
    const lvl4 = getLevel(4);
    expect(validateCustomLayout(lvl4.layout.map((r) => r.replace('A', '#')), lvl4).valid).toBe(false);

    // No tables at all
    const noTables = lvl1.layout.map((r) => r.replace(/U/g, ','));
    expect(validateCustomLayout(noTables, lvl1)).toMatchObject({ valid: false });

    // Table moved into the kitchen (no seat on its north side)
    const kitchenTable = swapLayoutTiles(lvl1.layout, 3, 1, 4, 5);
    expect(validateCustomLayout(kitchenTable, lvl1).valid).toBe(false);
  });

  it('normalizeProgress drops old 10x7 layouts and keeps valid 12x9 ones', () => {
    const legacySave = {
      coins: 250,
      unlockedLevel: 3,
      levelStars: { 1: 3, 2: 2 },
      upgrades: { fast_stove: 2 },
      soundEnabled: false,
    };
    const migrated = normalizeProgress(legacySave);
    expect(migrated.coins).toBe(250);
    expect(migrated.customization).toEqual(createDefaultCustomization());

    const lvl1 = getLevel(1);
    const validCustom = swapLayoutTiles(lvl1.layout, 1, 8, 2, 8);
    const invalidCustom = swapLayoutTiles(lvl1.layout, 11, 4, 0, 8);
    const old = ['#LT#O#MB##', 'K........S', 'K........S', '#...##...#', 'X...12...#', '#........#', '##WD#R####'];

    const parsed = normalizeProgress({
      ...legacySave,
      customization: {
        restaurantName: '  Altın Kaşık Lokantası Çok Uzun İsim  ',
        themeOverride: 'royal',
        counterStyle: 'marble',
        chefs: [
          { color: 'lavender', hat: 'crown' },
          { color: 'invalid_color', hat: 'bandana' },
        ],
        customLayouts: { 1: validCustom, 2: invalidCustom, 3: old },
      },
    });
    expect(parsed.customization.restaurantName).toBe('Altın Kaşık Lokantası');
    expect(parsed.customization.themeOverride).toBe('royal');
    expect(parsed.customization.counterStyle).toBe('marble');
    expect(parsed.customization.chefs).toEqual([
      { color: 'lavender', hat: 'crown' },
      { color: 'teal', hat: 'bandana' },
    ]);
    expect(parsed.customization.customLayouts[1]).toEqual(validCustom);
    expect(parsed.customization.customLayouts[2]).toBeUndefined();
    expect(parsed.customization.customLayouts[3]).toBeUndefined();
  });

  it('applyCustomizationPreview and createInitialState apply theme, counterStyle, chefs, and custom layout', () => {
    const lvl1 = getLevel(1);
    const swapped = swapLayoutTiles(lvl1.layout, 1, 8, 2, 8); // T at (1,8), L at (2,8)
    const custom = {
      ...createDefaultCustomization(),
      restaurantName: 'Lezzet Köşesi',
      themeOverride: 'sage' as const,
      counterStyle: 'mint' as const,
      chefs: [
        { color: 'gold' as const, hat: 'crown' as const },
        { color: 'rose' as const, hat: 'bandana' as const },
      ] as [{ color: 'gold'; hat: 'crown' }, { color: 'rose'; hat: 'bandana' }],
      customLayouts: { 1: swapped },
    };

    const s = createInitialState(1);
    expect(s.phase).toBe('menu');
    expect(s.theme).toBe('bistro');

    applyCustomizationPreview(s, 1, custom);
    expect(s.phase).toBe('menu');
    expect(s.restaurantName).toBe('Lezzet Köşesi');
    expect(s.theme).toBe('sage');
    expect(s.counterStyle).toBe('mint');
    expect(s.chefCustomizations).toEqual([
      { color: 'gold', hat: 'crown' },
      { color: 'rose', hat: 'bandana' },
    ]);
    expect(at(s, 1, 8).crateIngredient).toBe('tomato');
    expect(at(s, 2, 8).crateIngredient).toBe('lettuce');

    applyCustomizationPreview(s, 2, { ...custom, themeOverride: 'level' });
    expect(s.levelId).toBe(2);
    expect(s.theme).toBe('terracotta');

    startGame(s, 1, undefined, custom);
    expect(s.phase).toBe('playing');
    expect(s.theme).toBe('sage');
    expect(at(s, 1, 8).crateIngredient).toBe('tomato');
    expect(s.customers).toEqual([]);
  });

  it('hydrateGameState restores customers from empty, array, and Firebase object map snapshots', () => {
    const s = createInitialState(1);
    startGame(s);
    const c = firstSeatedCustomer(s);

    // Round-trip populated customers
    const hydrated = hydrateGameState(sanitizeForFirebase(s));
    expect(hydrated.gridWidth).toBe(12);
    expect(hydrated.gridHeight).toBe(9);
    expect(hydrated.customers).toHaveLength(1);
    expect(hydrated.customers[0]).toEqual(c);

    // Omitted customers (Firebase drops empty arrays)
    const stripped = sanitizeForFirebase(s) as unknown as Record<string, unknown>;
    delete stripped.customers;
    expect(hydrateGameState(stripped).customers).toEqual([]);

    // Firebase object map representation
    stripped.customers = { '0': c };
    expect(hydrateGameState(stripped).customers).toEqual([c]);
  });
});

// ---------------------------------------------------------------------------
describe('Phase 5B: dash, automation appliances & blueprint shop', () => {
  it('starter automation appliances exist on Levels 4 and 5', () => {
    const lvl4 = createInitialState(4);
    expect(lvl4.stations.filter((st) => st.type === 'mixer')).toHaveLength(1);
    const lvl5 = createInitialState(5);
    expect(lvl5.stations.filter((st) => st.type === 'safety_hob')).toHaveLength(1);
    expect(lvl5.stations.filter((st) => st.type === 'dishwasher')).toHaveLength(1);
  });

  it('dash bursts at 2.4x speed (with input or facing dir), emits dash SFX, and enforces cooldown', () => {
    const s = createInitialState(1);
    startGame(s);
    const p = p1(s);
    p.x = 5.5;
    p.z = 5.5;
    p.rotY = Math.PI / 2; // facing +X

    // Dash with neutral joystick -> moves along facing direction (+X) at 2.4x speed
    drainSfxQueue(s);
    step(s, { dashPressed: true }, 0.05);
    expect(drainSfxQueue(s)).toContain('dash');
    expect(p.x).toBeCloseTo(5.5 + 3.8 * 2.4 * 0.05, 2);
    expect(p.dashTimer).toBeCloseTo(DASH_DURATION - 0.05, 5);
    expect(p.dashCooldown).toBeCloseTo(DASH_COOLDOWN, 5);

    // Pressing dash during cooldown does nothing & does not emit SFX
    drainSfxQueue(s);
    const prevTimer = p.dashTimer!;
    step(s, { dashPressed: true }, 0.05);
    expect(drainSfxQueue(s)).not.toContain('dash');
    expect(p.dashTimer).toBeLessThan(prevTimer);

    // Finish dash burst -> back to normal speed
    idle(s, DASH_DURATION, 0.05);
    expect(p.dashTimer).toBe(0);
    const xAfterDash = p.x;
    step(s, { moveX: 1 }, 0.05);
    expect(p.x - xAfterDash).toBeCloseTo(3.8 * 0.05, 2);

    // Wait out full cooldown -> dash works again in explicit move direction
    idle(s, DASH_COOLDOWN + 0.05, 0.05);
    expect(p.dashCooldown).toBe(0);
    const zBefore = p.z;
    drainSfxQueue(s);
    step(s, { moveZ: -1, dashPressed: true }, 0.05);
    expect(drainSfxQueue(s)).toContain('dash');
    expect(zBefore - p.z).toBeCloseTo(3.8 * 2.4 * 0.05, 2);
  });

  it('syncs guest dashPressed via dashSeq as a single-frame rising edge in RoomManager', async () => {
    const bus = createMemoryBus();
    let clock = 2000;
    const host = new RoomManager({ transport: 'local', channelFactory: bus, now: () => clock });
    const guest = new RoomManager({ transport: 'local', channelFactory: bus, now: () => clock });

    const code = await host.createRoom(1);
    expect(await guest.joinRoom(code)).toBe(true);

    guest.sendGuestInput({ moveX: 1, moveZ: 0, actionPressed: false, actionHeld: false, dashPressed: true });
    const t1 = host.consumeGuestInput();
    expect(t1.dashPressed).toBe(true);
    expect(t1.moveX).toBe(1);

    // Next tick before another dash tap: dashPressed must not re-fire
    const t2 = host.consumeGuestInput();
    expect(t2.dashPressed).toBeFalsy();

    // Another dash tap fires immediately even inside throttle window
    clock += 10;
    guest.sendGuestInput({ moveX: 1, moveZ: 0, actionPressed: false, actionHeld: false, dashPressed: true });
    expect(host.consumeGuestInput().dashPressed).toBe(true);
    expect(host.consumeGuestInput().dashPressed).toBeFalsy();
  });

  it('safety_hob cooks ingredients and soup pots like stove but NEVER warns or burns', () => {
    const s = createInitialState(5);
    startGame(s);
    const hob = stationOf(s, 'safety_hob');

    // 1) Raw meat -> steak_rare -> steak_medium -> steak_well:cooked, stops safely & never burns
    p1(s).carrying = ing('meat', 'raw');
    expect(contextAt(s, hob)).toBe('COOK');
    step(s, { actionPressed: true });
    expect(hob.item).toEqual(ing('meat', 'raw'));

    drainSfxQueue(s);
    idle(s, STEAK_STAGE_TIME * 3 + 0.3);
    expect(hob.item).toEqual(ing('steak_well', 'cooked'));
    expect(hob.isWarning).toBe(false);
    expect(hob.burnProgress).toBe(0);
    expect(drainSfxQueue(s)).toContain('cook_done');

    // Wait 3x BURN_TIME -> still well-done cooked, never warning, never burnt!
    drainSfxQueue(s);
    idle(s, BURN_TIME * 3);
    expect(hob.item).toEqual(ing('steak_well', 'cooked'));
    expect(hob.isWarning).toBe(false);
    expect(hob.burnProgress).toBe(0);
    expect(drainSfxQueue(s)).not.toContain('burn');

    // 2) Soup pot on safety_hob -> cooks and never burns
    hob.item = { kind: 'pot', ingredient: 'tomato', count: 3, maxCount: 3, prep: 'raw' };
    hob.progress = 0;
    drainSfxQueue(s);
    idle(s, POT_COOK_TIME + 0.1);
    expect((hob.item as PotItem).prep).toBe('cooked');
    expect(hob.isWarning).toBe(false);
    expect(drainSfxQueue(s)).toContain('cook_done');

    idle(s, BURN_TIME * 2);
    expect((hob.item as PotItem).prep).toBe('cooked');
    expect(hob.isWarning).toBe(false);
    expect(hob.burnProgress).toBe(0);
  });

  it('auto-mixer automatically chops raw ingredients without a chef and allows direct plating', () => {
    const s = createInitialState(4);
    startGame(s);
    const mixer = stationOf(s, 'mixer');

    p1(s).carrying = ing('tomato', 'raw');
    expect(contextAt(s, mixer)).toBe('CHOP');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toBeNull();
    expect(mixer.item).toEqual(ing('tomato', 'raw'));

    // Walk away / idle — mixer works automatically without chef holding action
    p1(s).x = 5.5;
    p1(s).z = 5.5;
    drainSfxQueue(s);
    idle(s, MIXER_CHOP_TIME - 0.3);
    expect(mixer.isActive).toBe(true);
    expect((mixer.item as IngredientItem).prep).toBe('raw');
    idle(s, 0.4);
    expect(mixer.item).toEqual(ing('tomato', 'chopped'));
    expect(mixer.isActive).toBe(false);
    expect(mixer.progress).toBe(0);
    expect(drainSfxQueue(s)).toContain('chop');

    // Plate directly from mixer
    p1(s).carrying = plate();
    expect(contextAt(s, mixer)).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((p1(s).carrying as PlateItem).contents).toEqual([{ ingredient: 'tomato', prep: 'chopped' }]);
    expect(mixer.item).toBeNull();
  });

  it('dishwasher automatically washes dirty plates into clean plates ready to grab', () => {
    const s = createInitialState(5);
    startGame(s);
    const dw = stationOf(s, 'dishwasher');

    p1(s).carrying = plate([], true);
    expect(contextAt(s, dw)).toBe('WASH');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toBeNull();
    expect(dw.item).toEqual(plate([], true));

    // Walk away / idle — dishwasher washes automatically
    p1(s).x = 5.5;
    p1(s).z = 5.5;
    drainSfxQueue(s);
    idle(s, DISHWASHER_WASH_TIME - 0.3);
    expect(dw.isActive).toBe(true);
    expect((dw.item as PlateItem).dirty).toBe(true);
    idle(s, 0.4);
    expect(dw.item).toEqual(plate([], false));
    expect(dw.isActive).toBe(false);
    expect(dw.progress).toBe(0);
    expect(drainSfxQueue(s)).toContain('wash_done');
    expect(s.events.some((e) => e.type === 'plate_washed')).toBe(true);

    // Chef picks up the clean plate
    expect(contextAt(s, dw)).toBe('PICK_UP');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toEqual(plate([], false));
    expect(dw.item).toBeNull();
  });

  it('conveyor pushes items, holds when blocked, trashes into trash, and chains mixer -> conveyor -> safety_hob -> conveyor -> counter', () => {
    // Build a custom Level 3 layout with a full automation line on row 3 (divider):
    // (0,3)=Z (mixer), (1,3)=> (conv1), (2,3)=F (safety_hob), (3,3)=> (conv2), (4,3)=# (counter)
    // and on row 5: (9,5)=H (dishwasher), (10,5)=> (conv3), (11,5)=# (counter) -> wait, let's place on row 3 right side too:
    // (7,3)=H (dishwasher), (8,3)=> (conv3), (9,3)=# (counter)
    const lvl3 = getLevel(3);
    const custom = [...lvl3.layout];
    custom[3] = 'Z>F>#..H>###';
    expect(validateCustomLayout(custom, lvl3)).toEqual({ valid: true });

    const customCust = { customLayouts: { 3: custom } };
    const s = createInitialState(3, undefined, customCust);
    startGame(s, 3, undefined, customCust);

    const mixer = at(s, 0, 3);
    const conv1 = at(s, 1, 3);
    const hob = at(s, 2, 3);
    const conv2 = at(s, 3, 3);
    const outCounter = at(s, 4, 3);
    const dw = at(s, 7, 3);
    const conv3 = at(s, 8, 3);
    const plateCounter = at(s, 9, 3);

    expect(mixer.type).toBe('mixer');
    expect(conv1.type).toBe('conveyor');
    expect(conv1.dir).toBe(0);
    expect(hob.type).toBe('safety_hob');
    expect(conv2.type).toBe('conveyor');
    expect(outCounter.type).toBe('counter');

    // Drop raw meat onto mixer — should auto-chop -> pull onto conv1 -> push onto safety_hob -> cook -> pull onto conv2 -> push onto outCounter!
    mixer.item = ing('meat', 'raw');

    // After mixer finishes, conv1 pulls chopped meat
    idle(s, MIXER_CHOP_TIME + 0.1);
    expect(mixer.item).toBeNull();
    expect(conv1.item).toEqual(ing('meat', 'chopped'));

    // After conv1 transit, safety_hob receives chopped meat
    idle(s, CONVEYOR_TIME + 0.1);
    expect(conv1.item).toBeNull();
    expect(hob.item).toEqual(ing('meat', 'chopped'));

    // After safety_hob cooks, conv2 pulls cooked patty
    idle(s, COOK_TIME + 0.1);
    expect(hob.item).toBeNull();
    expect(conv2.item).toEqual(ing('meat', 'cooked'));

    // After conv2 transit, outCounter receives cooked patty!
    idle(s, CONVEYOR_TIME + 0.1);
    expect(conv2.item).toBeNull();
    expect(outCounter.item).toEqual(ing('meat', 'cooked'));

    // Blocked target: put another item on conv2 while outCounter is full -> holds at progress === 1 until cleared
    conv2.item = ing('bun', 'raw');
    idle(s, CONVEYOR_TIME + 0.2);
    expect(conv2.item).toEqual(ing('bun', 'raw'));
    expect(conv2.progress).toBe(1);
    outCounter.item = null;
    step(s, {}, 0.05);
    expect(conv2.item).toBeNull();
    expect(outCounter.item).toEqual(ing('bun', 'raw'));

    // Dishwasher -> Conveyor -> Counter chain
    dw.item = plate([], true);
    idle(s, DISHWASHER_WASH_TIME + 0.1);
    expect(dw.item).toBeNull();
    expect(conv3.item).toEqual(plate([], false));
    idle(s, CONVEYOR_TIME + 0.1);
    expect(conv3.item).toBeNull();
    expect(plateCounter.item).toEqual(plate([], false));

    // Conveyor pointing into trash trashes the item
    const trash = stationOf(s, 'trash');
    const aboveTrash = at(s, trash.gx, trash.gz - 1);
    aboveTrash.type = 'conveyor';
    aboveTrash.dir = 1; // +Z South toward trash
    aboveTrash.item = ing('lettuce', 'raw');
    aboveTrash.progress = 0;
    idle(s, CONVEYOR_TIME + 0.1);
    expect(aboveTrash.item).toBeNull();
  });

  it('blueprint shop inventory, buyAppliance, layout edit helpers & validateCustomLayout automation checks', () => {
    expect(APPLIANCES.map((a) => [a.id, a.cost])).toEqual([
      ['conveyor', 60],
      ['safety_hob', 110],
      ['mixer', 120],
      ['dishwasher', 130],
    ]);

    const p = createDefaultProgress();
    expect(p.ownedAppliances).toEqual({ conveyor: 2, mixer: 1, dishwasher: 0, safety_hob: 0 });
    expect(buyAppliance(p, 'conveyor')).toBe(false);

    p.coins = 200;
    expect(buyAppliance(p, 'conveyor')).toBe(true);
    expect(p.coins).toBe(140);
    expect(p.ownedAppliances.conveyor).toBe(3);

    expect(buyAppliance(p, 'dishwasher')).toBe(true);
    expect(p.coins).toBe(10);
    expect(p.ownedAppliances.dishwasher).toBe(1);
    expect(buyAppliance(p, 'safety_hob')).toBe(false);

    // Legacy save migration gets default starter inventory
    const migrated = normalizeProgress({ coins: 50, unlockedLevel: 2 });
    expect(migrated.ownedAppliances).toEqual({ conveyor: 2, mixer: 1, dishwasher: 0, safety_hob: 0 });

    // Layout helpers: place, rotate, remove
    expect(APPLIANCE_CHAR_MAP).toEqual({ conveyor: '>', mixer: 'Z', dishwasher: 'H', safety_hob: 'F' });
    expect(getApplianceIdFromChar('>')).toBe('conveyor');
    expect(getApplianceIdFromChar('v')).toBe('conveyor');
    expect(getApplianceIdFromChar('<')).toBe('conveyor');
    expect(getApplianceIdFromChar('^')).toBe('conveyor');
    expect(getApplianceIdFromChar('Z')).toBe('mixer');
    expect(getApplianceIdFromChar('H')).toBe('dishwasher');
    expect(getApplianceIdFromChar('F')).toBe('safety_hob');
    expect(getApplianceIdFromChar('#')).toBeNull();

    const lvl1 = getLevel(1);
    // Cannot place on non-counter tile (floor at 4,4)
    expect(placeApplianceOnLayout(lvl1.layout, 4, 4, 'conveyor')).toBeNull();
    // Place conveyor on counter at (0, 3)
    const placed = placeApplianceOnLayout(lvl1.layout, 0, 3, 'conveyor');
    expect(placed).not.toBeNull();
    expect(placed![3][0]).toBe('>');

    // Rotate '>' -> 'v' -> '<' -> '^' -> '>'
    const r1 = rotateConveyorOnLayout(placed!, 0, 3)!;
    const r2 = rotateConveyorOnLayout(r1, 0, 3)!;
    const r3 = rotateConveyorOnLayout(r2, 0, 3)!;
    const r4 = rotateConveyorOnLayout(r3, 0, 3)!;
    expect([r1[3][0], r2[3][0], r3[3][0], r4[3][0]]).toEqual(['v', '<', '^', '>']);
    expect(rotateConveyorOnLayout(lvl1.layout, 0, 3)).toBeNull();

    // Remove restores '#' and reports removed appliance
    const removed = removeApplianceFromLayout(r2, 0, 3);
    expect(removed).not.toBeNull();
    expect(removed!.removed).toBe('conveyor');
    expect(removed!.layout[3][0]).toBe('#');
    expect(removeApplianceFromLayout(lvl1.layout, 0, 3)).toBeNull();

    // validateCustomLayout recognizes safety_hob (F), mixer (Z), and dishwasher (H) as satisfying S, K, W
    const automatedLvl1 = lvl1.layout.map((row) =>
      row.replace(/K/g, 'Z').replace(/S/g, 'F').replace(/W/g, 'H'),
    );
    expect(validateCustomLayout(automatedLvl1, lvl1)).toEqual({ valid: true });
  });
});

// ---------------------------------------------------------------------------
describe('Phase 6A: PlateUp! multi-stage steaks, meat pie & 15-day roguelite loop', () => {
  it('progresses steak continuously meat:raw -> steak_rare -> steak_medium -> steak_well -> burnt (and safety_hob stops at well-done)', () => {
    expect(getNextSteakStage(ing('meat', 'raw'))).toEqual(ing('steak_rare', 'cooked'));
    expect(getNextSteakStage(ing('steak_rare', 'cooked'))).toEqual(ing('steak_medium', 'cooked'));
    expect(getNextSteakStage(ing('steak_medium', 'cooked'))).toEqual(ing('steak_well', 'cooked'));
    expect(getNextSteakStage(ing('steak_well', 'cooked'))).toBeNull();
    expect(getNextSteakStage(ing('meat', 'chopped'))).toBeNull();

    const s = createInitialState(5);
    startGame(s);
    const stove = stationOf(s, 'stove');
    const hob = stationOf(s, 'safety_hob');

    // Regular stove: step through all 3 stages
    stove.item = ing('meat', 'raw');
    drainSfxQueue(s);
    idle(s, STEAK_STAGE_TIME + 0.05);
    expect(stove.item).toEqual(ing('steak_rare', 'cooked'));
    expect(stove.isWarning).toBe(false);
    expect(drainSfxQueue(s)).toContain('cook_done');

    idle(s, STEAK_STAGE_TIME + 0.05);
    expect(stove.item).toEqual(ing('steak_medium', 'cooked'));
    expect(stove.isWarning).toBe(false);
    expect(drainSfxQueue(s)).toContain('cook_done');

    idle(s, STEAK_STAGE_TIME + 0.05);
    expect(stove.item).toEqual(ing('steak_well', 'cooked'));
    expect(stove.isWarning).toBe(true);
    expect(drainSfxQueue(s)).toContain('cook_done');

    idle(s, BURN_TIME + 0.2);
    expect(stove.item).toEqual(ing('steak_well', 'burnt'));
    expect(drainSfxQueue(s)).toContain('burn');

    // Dropping steak_rare back onto stove continues cleanly for 2.6s (does not jump instantly)
    p1(s).carrying = ing('steak_rare', 'cooked');
    stove.item = null;
    expect(contextAt(s, stove)).toBe('COOK');
    step(s, { actionPressed: true });
    expect(stove.item).toEqual(ing('steak_rare', 'cooked'));
    expect(stove.progress).toBeLessThan(0.05);
    idle(s, STEAK_STAGE_TIME / 2);
    expect(stove.item).toEqual(ing('steak_rare', 'cooked'));
    idle(s, STEAK_STAGE_TIME / 2 + 0.15);
    expect(stove.item).toEqual(ing('steak_medium', 'cooked'));

    // Safety Hob: cooks rare -> medium -> well-done, then stops safely forever
    hob.item = ing('meat', 'raw');
    idle(s, STEAK_STAGE_TIME + 0.05);
    expect(hob.item).toEqual(ing('steak_rare', 'cooked'));
    idle(s, STEAK_STAGE_TIME + 0.05);
    expect(hob.item).toEqual(ing('steak_medium', 'cooked'));
    idle(s, STEAK_STAGE_TIME + 0.05);
    expect(hob.item).toEqual(ing('steak_well', 'cooked'));
    expect(hob.isWarning).toBe(false);
    expect(hob.isActive).toBe(false);
    idle(s, BURN_TIME * 3);
    expect(hob.item).toEqual(ing('steak_well', 'cooked'));
    expect(hob.isWarning).toBe(false);
    expect(hob.burnProgress).toBe(0);
  });

  it('combines dough:chopped + meat:chopped into pie:raw on counter or stove, cooks -> pie:cooked, and plates as pie', () => {
    expect(canCombineForPie(ing('dough', 'chopped'), ing('meat', 'chopped'))).toBe(true);
    expect(canCombineForPie(ing('meat', 'chopped'), ing('dough', 'chopped'))).toBe(true);
    expect(canCombineForPie(ing('dough', 'raw'), ing('meat', 'chopped'))).toBe(false);
    expect(canCombineForPie(ing('dough', 'chopped'), ing('meat', 'cooked'))).toBe(false);
    expect(canCombineForPie(plate(), ing('meat', 'chopped'))).toBe(false);

    const s = createInitialState(1);
    startRogueliteRun(s, 'pie', 3);
    beginRunDay(s);

    const board = stationOf(s, 'cutting_board');
    const stove = stationOf(s, 'stove');
    const counter = at(s, 0, 5);
    expect(counter.type).toBe('counter');

    // Chop dough & place on counter
    press(s, crate(s, 'dough'));
    press(s, board);
    hold(s, board, CHOP_TIME + 0.1);
    press(s, board);
    press(s, counter);
    expect(counter.item).toEqual(ing('dough', 'chopped'));

    // Chop meat & combine onto dough on counter -> pie:raw!
    press(s, crate(s, 'meat'));
    press(s, board);
    hold(s, board, CHOP_TIME + 0.1);
    press(s, board);
    expect(contextAt(s, counter)).toBe('PLATE');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toBeNull();
    expect(counter.item).toEqual(ing('pie', 'raw'));

    // Move pie:raw to stove & bake (4.5s) -> pie:cooked
    press(s, counter);
    expect(contextAt(s, stove)).toBe('COOK');
    step(s, { actionPressed: true });
    idle(s, COOK_TIME + 0.15);
    expect(stove.item).toEqual(ing('pie', 'cooked'));
    expect(stove.isWarning).toBe(true);

    // Plate it straight from the stove -> matchedRecipeId === 'pie'
    press(s, stationOf(s, 'plate_rack'));
    expect(contextAt(s, stove)).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((p1(s).carrying as PlateItem).matchedRecipeId).toBe('pie');
    expect(stove.item).toBeNull();

    // Direct combine on stove (meat:chopped on stove + dough:chopped in hand) -> COOK context -> pie:raw!
    stove.item = ing('meat', 'chopped');
    stove.progress = 0.5;
    p1(s).carrying = ing('dough', 'chopped');
    expect(contextAt(s, stove)).toBe('COOK');
    step(s, { actionPressed: true });
    expect(stove.item).toEqual(ing('pie', 'raw'));
    expect(stove.progress).toBeLessThan(0.05);
    expect(p1(s).carrying).toBeNull();
  });

  it('defines all 6 main dishes, valid 12x9 starter layouts with booking desk, and scales Day 1..15 customer counts', () => {
    expect(RUN_MAIN_DISHES.map((d) => d.id)).toEqual(['steak', 'pie', 'burger', 'pizza', 'salad', 'soup']);
    expect(getDayCustomerCount(1)).toBe(4);
    expect(getDayCustomerCount(15)).toBe(18);
    for (let d = 1; d < 15; d++) {
      expect(getDayCustomerCount(d + 1)).toBeGreaterThanOrEqual(getDayCustomerCount(d));
    }

    for (const dishDef of RUN_MAIN_DISHES) {
      const layout = createRunLayout(dishDef.id);
      expect(layout).toHaveLength(9);
      for (const row of layout) expect(row).toHaveLength(12);
      const joined = layout.join('');
      expect(joined).toContain('J'); // booking_desk
      expect(joined.split('').filter((c) => c === 'U')).toHaveLength(2);
      expect(joined).toContain('E');
      expect(joined).toContain('1');
      expect(joined).toContain('2');

      const st = createInitialState(1);
      startRogueliteRun(st, dishDef.id, 3);
      expect(st.phase).toBe('prep');
      expect(st.allowedRecipes).toEqual(dishDef.recipes);
      expect(stationOf(st, 'booking_desk').type).toBe('booking_desk');
      const pots = st.stations.filter((x) => x.item?.kind === 'pot');
      expect(pots).toHaveLength(dishDef.id === 'soup' ? 1 : 0);
    }
  });

  it('runs Roguelite Take Order (?), Booking Desk (+15 coins), exact steak serving, day end -> prep, and Day 15 -> franchise', () => {
    const s = createInitialState(1);
    startRogueliteRun(s, 'steak', 3);
    expect(s.phase).toBe('prep');
    expect(s.run).toMatchObject({
      active: true,
      day: 1,
      maxDays: 15,
      mainDish: 'steak',
      hearts: 3,
      maxHearts: 3,
      customersTotal: 4,
      customersSpawned: 0,
      customersServed: 0,
      runCoins: 0,
      rerollCost: 20,
      pendingPlacement: null,
    });
    expect(s.run!.blueprints).toHaveLength(3);

    beginRunDay(s);
    expect(s.phase).toBe('playing');

    // Booking Desk calls customer immediately & awards +15 coins and score
    const desk = stationOf(s, 'booking_desk');
    drainSfxQueue(s);
    expect(contextAt(s, desk)).toBe('CALL_CUSTOMER');
    step(s, { actionPressed: true });
    expect(s.run!.customersSpawned).toBe(1);
    expect(s.customers).toHaveLength(1);
    expect(s.run!.runCoins).toBe(BOOKING_DESK_BONUS);
    expect(s.score).toBe(BOOKING_DESK_BONUS);
    expect(s.events.some((e) => e.type === 'order_served' && e.text.includes('+15'))).toBe(true);
    expect(drainSfxQueue(s)).toContain('serve_ok');

    // Customer walks to table and sits in seated_ordering (`?`), no OrderState yet!
    const c0 = s.customers[0];
    idleUntil(s, () => c0.phase === 'seated_ordering');
    expect(s.orders).toHaveLength(0);
    idle(s, 1.0);
    expect(c0.patience).toBeLessThan(c0.maxPatience);

    // Chef faces table -> TAKE_ORDER -> transitions to seated_waiting, resets patience, creates OrderState, plays pickup SFX
    const table0 = tableOf(s, c0);
    drainSfxQueue(s);
    expect(contextAt(s, table0)).toBe('TAKE_ORDER');
    step(s, { actionPressed: true });
    expect(c0.phase).toBe('seated_waiting');
    expect(c0.patience).toBeCloseTo(c0.maxPatience, 1);
    expect(s.orders).toHaveLength(1);
    expect(s.orders[0].customerId).toBe(c0.id);
    expect(drainSfxQueue(s)).toContain('pickup');

    // Wrong steak doneness rejected in Roguelite steak mode!
    const wrongSteak = c0.recipeId === 'steak_rare' ? 'steak_well' : 'steak_rare';
    p1(s).carrying = dish(wrongSteak);
    drainSfxQueue(s);
    press(s, table0);
    expect(c0.phase).toBe('seated_waiting');
    expect(drainSfxQueue(s)).toContain('serve_wrong');

    // Correct steak doneness accepted -> adds reward + tip to runCoins & increments customersServed
    const coinsBefore = s.run!.runCoins;
    p1(s).carrying = dish(c0.recipeId);
    press(s, table0);
    expect(c0.phase).toBe('eating');
    expect(s.run!.customersServed).toBe(1);
    expect(s.run!.runCoins).toBeGreaterThan(coinsBefore + RECIPES[c0.recipeId].reward - 1);

    // Save a blueprint in cabinet before finishing Day 1? Let's test cabinet persistence after Day 1 -> Day 2!
    // Finish remaining 3 customers of Day 1 quickly
    s.run!.customersTotal = 1; // already spawned 1 & served 1
    idleUntil(s, () => s.phase === 'prep', 25);
    expect(s.run!.day).toBe(2);
    expect(s.run!.rerollCost).toBe(20);
    expect(s.run!.blueprints).toHaveLength(3);

    // Store a blueprint in cabinet on Day 2, advance through Day 15 -> 'franchise'
    const storedId = s.run!.blueprints[0].id;
    expect(storeBlueprintInCabinet(s, storedId)).toBe(true);
    expect(s.run!.cabinetBlueprint?.id).toBe(storedId);

    s.run!.day = 15;
    beginRunDay(s);
    expect(s.run!.customersTotal).toBe(18);
    // Simulate all 18 spawned & served/left
    s.run!.customersSpawned = 18;
    s.customers = [];
    step(s);
    expect(s.phase).toBe('franchise');
    expect(s.run!.cabinetBlueprint?.id).toBe(storedId);
  });

  it('deducts hearts on patience expiry (seated_ordering & seated_waiting) and triggers gameover at 0 hearts', () => {
    const s = createInitialState(1);
    startRogueliteRun(s, 'salad', 1); // Classic PlateUp! 1 heart
    beginRunDay(s);

    // Spawn customer and let them expire during seated_ordering
    press(s, stationOf(s, 'booking_desk'));
    const c = s.customers[0];
    idleUntil(s, () => c.phase === 'seated_ordering');
    c.patience = 0.01;
    drainSfxQueue(s);
    step(s);
    expect(s.run!.hearts).toBe(0);
    expect(s.phase).toBe('gameover');
    expect(drainSfxQueue(s)).toContain('shift_end');

    // Cozy 3-heart mode loses 1 heart during seated_waiting without gameover
    startRogueliteRun(s, 'salad', 3);
    beginRunDay(s);
    press(s, stationOf(s, 'booking_desk'));
    const c2 = s.customers[0];
    idleUntil(s, () => c2.phase === 'seated_ordering');
    press(s, tableOf(s, c2));
    expect(c2.phase).toBe('seated_waiting');
    c2.patience = 0.01;
    step(s);
    expect(s.run!.hearts).toBe(2);
    expect(s.phase).toBe('playing');
  });

  it('supports Blueprint buy, extra_plates, reroll, cabinet persistence, and BFS-validated placement', () => {
    // Deterministic blueprint offers
    expect(generateBlueprintOffers(3, 0)).toEqual(generateBlueprintOffers(3, 0));
    expect(generateBlueprintOffers(3, 0).map((b) => b.kind)).not.toEqual(
      generateBlueprintOffers(3, 1).map((b) => b.kind),
    );

    const s = createInitialState(1);
    startRogueliteRun(s, 'burger', 3);
    s.run!.runCoins = 500;

    // 1) Reroll deducts 20 -> 30 -> 40 and refreshes offers
    const initialIds = s.run!.blueprints.map((b) => b.id);
    expect(rerollRunBlueprints(s)).toBe(true);
    expect(s.run!.runCoins).toBe(480);
    expect(s.run!.rerollCost).toBe(30);
    expect(s.run!.blueprints.map((b) => b.id)).not.toEqual(initialIds);

    // 2) Inject controlled offers for exact tests: extra_plates, extra_table, safety_hob
    s.run!.blueprints = [
      { id: 'bp_plates', kind: 'extra_plates', name: 'Ekstra Tabak (+4)', description: '', cost: 70, purchased: false },
      { id: 'bp_table', kind: 'extra_table', name: 'Ekstra Masa', description: '', cost: 80, purchased: false },
      { id: 'bp_hob', kind: 'safety_hob', name: 'Güvenli Ocak', description: '', cost: 110, purchased: false },
    ];

    // Extra plates immediately adds +4 to plate_rack without pendingPlacement
    const rack = stationOf(s, 'plate_rack');
    const platesBefore = rack.plateCount;
    expect(buyBlueprint(s, 'bp_plates')).toBe(true);
    expect(rack.plateCount).toBe(platesBefore + 4);
    expect(s.run!.pendingPlacement).toBeNull();
    expect(s.run!.runCoins).toBe(410);

    // Store safety_hob in cabinet
    expect(storeBlueprintInCabinet(s, 'bp_hob')).toBe(true);
    expect(s.run!.cabinetBlueprint).toMatchObject({ id: 'bp_hob', kind: 'safety_hob', purchased: false });

    // Buy extra_table -> pendingPlacement === 'extra_table'
    expect(buyBlueprint(s, 'bp_table')).toBe(true);
    expect(s.run!.pendingPlacement).toBe('extra_table');

    // Invalid table placements: kitchen floor (5,5), row 0 (2,0), north seat of existing table (3,0)
    expect(placeRunBlueprintAt(s, 5, 5).ok).toBe(false);
    expect(placeRunBlueprintAt(s, 2, 0).ok).toBe(false);
    expect(placeRunBlueprintAt(s, 3, 0).ok).toBe(false);

    // Valid table placement: dining_floor at (6, 1) with open north dining_floor (6, 0)
    expect(placeRunBlueprintAt(s, 6, 1)).toEqual({ ok: true });
    expect(at(s, 6, 1).type).toBe('table');
    expect(s.run!.pendingPlacement).toBeNull();

    // Buy safety_hob from cabinet!
    expect(buyCabinetBlueprint(s)).toBe(true);
    expect(s.run!.cabinetBlueprint).toBeNull();
    expect(s.run!.pendingPlacement).toBe('safety_hob');

    // Unreachable corner counter (0, 8) rejected by BFS! Non-counter floor (5, 5) rejected!
    expect(placeRunBlueprintAt(s, 0, 8).ok).toBe(false);
    expect(placeRunBlueprintAt(s, 5, 5).ok).toBe(false);

    // Reachable plain counter (0, 5) succeeds!
    expect(placeRunBlueprintAt(s, 0, 5)).toEqual({ ok: true });
    expect(at(s, 0, 5).type).toBe('safety_hob');
    expect(s.run!.pendingPlacement).toBeNull();

    // Starting the day keeps our extra_plates (+4 = 10 total) and placed stations!
    beginRunDay(s);
    expect(stationOf(s, 'plate_rack').plateCount).toBe(platesBefore + 4);
    expect(at(s, 6, 1).type).toBe('table');
    expect(at(s, 0, 5).type).toBe('safety_hob');
  });

  it('hydrates state.run, blueprints, cabinetBlueprint, activeCards, and seated_ordering cleanly across Firebase snapshots', () => {
    const s = createInitialState(1);
    startRogueliteRun(s, 'steak', 3);
    s.run!.runCoins = 125;
    s.run!.activeCards = ['rush_hour'];
    storeBlueprintInCabinet(s, s.run!.blueprints[0].id);
    beginRunDay(s);
    press(s, stationOf(s, 'booking_desk'));
    idleUntil(s, () => s.customers[0].phase === 'seated_ordering');

    const roundTrip = hydrateGameState(sanitizeForFirebase(s));
    expect(roundTrip.run).toEqual(s.run);
    expect(roundTrip.customers[0].phase).toBe('seated_ordering');

    // Simulate Firebase dropping empty arrays & turning blueprints into object maps
    const stripped = sanitizeForFirebase(s) as unknown as { run: Record<string, unknown> };
    delete stripped.run.activeCards;
    stripped.run.blueprints = { '0': s.run!.blueprints[0], '1': s.run!.blueprints[1] };
    const hydrated = hydrateGameState(stripped);
    expect(hydrated.run?.activeCards).toEqual([]);
    expect(hydrated.run?.blueprints).toHaveLength(2);
    expect(hydrated.run?.cabinetBlueprint).toEqual(s.run!.cabinetBlueprint);
  });
});

// ---------------------------------------------------------------------------
describe('Phase 6B: PlateUp! cards, floor messes & mop, and Co-op 15-day config', () => {
  it('defines all 8 cards, excludes duplicate/matching main-dish side cards, and triggers card_pick on Day 3/6/9/12', () => {
    expect(RUN_CARDS).toHaveLength(8);
    expect(RUN_CARDS.map((c) => c.id)).toEqual([
      'rush_hour',
      'impatient_guests',
      'messy_eaters',
      'generous_tips',
      'side_salad',
      'side_soup',
      'fast_eaters',
      'double_booking',
    ]);
    expect(getRunCard('side_salad')).toMatchObject({ title: 'Ek Menü: Salata', category: 'menu' });
    expect(getRunCard('double_booking')).toMatchObject({ title: 'Telefon Hattı', category: 'rule' });

    // Exclude side_salad when mainDish === 'salad', and side_soup when mainDish === 'soup'
    const saladRun = createInitialState(1);
    startRogueliteRun(saladRun, 'salad', 3);
    for (let seed = 0; seed < 30; seed++) {
      const picks = generateCardChoices(saladRun.run!, seed);
      expect(picks).toHaveLength(2);
      expect(picks[0]).not.toBe(picks[1]);
      expect(picks).not.toContain('side_salad');
    }

    const soupRun = createInitialState(1);
    startRogueliteRun(soupRun, 'soup', 3);
    for (let seed = 0; seed < 30; seed++) {
      const picks = generateCardChoices(soupRun.run!, seed);
      expect(picks).toHaveLength(2);
      expect(picks[0]).not.toBe(picks[1]);
      expect(picks).not.toContain('side_soup');
    }

    // Completing Day 3 transitions to card_pick with 2 valid choices and resets rerollCost
    const s = createInitialState(1);
    startRogueliteRun(s, 'steak', 3);
    s.run!.day = 3;
    s.run!.rerollCost = 50;
    beginRunDay(s);
    expect(s.phase).toBe('playing');
    s.run!.customersSpawned = s.run!.customersTotal;
    s.customers = [];
    step(s);
    expect(s.phase).toBe('card_pick');
    expect(s.run!.day).toBe(4);
    expect(s.run!.rerollCost).toBe(20);
    expect(s.run!.pendingCards).toHaveLength(2);
    expect(s.run!.pendingCards[0]).not.toBe(s.run!.pendingCards[1]);
    for (const cardId of s.run!.pendingCards) {
      expect(getRunCard(cardId)).toBeDefined();
    }
  });

  it('applyRunCard applies side_salad (spawns missing crates + transitions to prep) and side_soup (tomato crate + pot)', () => {
    const s = createInitialState(1);
    startRogueliteRun(s, 'steak', 3);
    s.run!.day = 4;
    s.run!.pendingCards = ['side_salad', 'rush_hour'];
    s.phase = 'card_pick';

    // Steak layout has only meat crate initially
    expect(s.stations.some((st) => st.type === 'crate' && st.crateIngredient === 'lettuce')).toBe(false);
    expect(s.stations.some((st) => st.type === 'crate' && st.crateIngredient === 'tomato')).toBe(false);

    expect(applyRunCard(s, 'side_salad')).toBe(true);
    expect(s.phase).toBe('prep');
    expect(s.run!.activeCards).toContain('side_salad');
    expect(s.run!.pendingCards).toEqual([]);
    expect(s.allowedRecipes).toContain('salad');
    expect(s.run!.blueprints).toHaveLength(3);
    // Missing lettuce and tomato crates were created on reachable kitchen counters
    const lettuceCrate = crate(s, 'lettuce');
    const tomatoCrate = crate(s, 'tomato');
    expect(lettuceCrate.type).toBe('crate');
    expect(tomatoCrate.type).toBe('crate');
    expect(() => faceStation(s, lettuceCrate)).not.toThrow();
    expect(() => faceStation(s, tomatoCrate)).not.toThrow();

    // Duplicate card rejected
    expect(applyRunCard(s, 'side_salad')).toBe(false);

    // Now test side_soup on a steak run (no tomato crate, no pot)
    const s2 = createInitialState(1);
    startRogueliteRun(s2, 'steak', 3);
    s2.run!.day = 7;
    s2.run!.pendingCards = ['side_soup', 'fast_eaters'];
    s2.phase = 'card_pick';

    expect(s2.stations.some((st) => st.item?.kind === 'pot')).toBe(false);
    expect(applyRunCard(s2, 'side_soup')).toBe(true);
    expect(s2.phase).toBe('prep');
    expect(s2.allowedRecipes).toContain('soup');
    expect(() => crate(s2, 'tomato')).not.toThrow();
    const stoveWithPot = s2.stations.find((st) => (st.type === 'stove' || st.type === 'safety_hob') && st.item?.kind === 'pot');
    expect(stoveWithPot).toBeDefined();
  });

  it('applies card modifiers: double_booking (+30 coins & +2 customers), rush_hour, impatient_guests, generous_tips, fast_eaters', () => {
    // 1) Customer count scaling via getEffectiveDayCustomerCount
    const s = createInitialState(1);
    startRogueliteRun(s, 'steak', 3);
    s.run!.day = 7; // base = 10
    expect(getEffectiveDayCustomerCount(s.run!)).toBe(10);

    s.run!.activeCards = ['messy_eaters']; // -15% -> 9
    expect(getEffectiveDayCustomerCount(s.run!)).toBe(Math.round(10 * 0.85));

    s.run!.activeCards = ['messy_eaters', 'double_booking']; // 9 + 2 = 11
    expect(getEffectiveDayCustomerCount(s.run!)).toBe(Math.round(10 * 0.85) + 2);

    // Min 2 enforced even on Day 1 with 3 reduction cards
    s.run!.day = 1;
    s.run!.activeCards = ['messy_eaters', 'side_salad', 'side_soup'];
    expect(getEffectiveDayCustomerCount(s.run!)).toBeGreaterThanOrEqual(2);

    // 2) double_booking: Booking Desk awards +30 coins & score instead of +15
    startRogueliteRun(s, 'steak', 3);
    applyRunCard(s, 'double_booking');
    beginRunDay(s);
    expect(s.run!.customersTotal).toBe(getDayCustomerCount(1) + 2);

    const desk = stationOf(s, 'booking_desk');
    press(s, desk);
    expect(s.run!.runCoins).toBe(BOOKING_DESK_BONUS * 2);
    expect(s.score).toBe(BOOKING_DESK_BONUS * 2);
    expect(s.events.some((e) => e.text.includes('+30'))).toBe(true);

    // 3) generous_tips: +25% dish reward & 1.15x stove cook time
    const sGen = createInitialState(1);
    startRogueliteRun(sGen, 'pie', 3);
    applyRunCard(sGen, 'generous_tips');
    beginRunDay(sGen);

    const stove = stationOf(sGen, 'stove');
    stove.item = ing('pie', 'raw');
    idle(sGen, COOK_TIME + 0.1);
    expect(stove.item).toEqual(ing('pie', 'raw')); // not done yet at 1.0x COOK_TIME
    idle(sGen, COOK_TIME * 0.15 + 0.15);
    expect(stove.item).toEqual(ing('pie', 'cooked')); // done at 1.15x COOK_TIME

    press(sGen, stationOf(sGen, 'booking_desk'));
    const cGen = sGen.customers[0];
    idleUntil(sGen, () => cGen.phase === 'seated_ordering');
    press(sGen, tableOf(sGen, cGen));
    expect(sGen.orders[0].reward).toBe(Math.round(RECIPES.pie.reward * 1.25));

    // 4) impatient_guests (-20% patience, +30% tip) & fast_eaters (2x eat speed, -15% patience)
    const sFast = createInitialState(1);
    startRogueliteRun(sFast, 'salad', 3);
    applyRunCard(sFast, 'impatient_guests');
    applyRunCard(sFast, 'fast_eaters');
    beginRunDay(sFast);

    press(sFast, stationOf(sFast, 'booking_desk'));
    const cFast = sFast.customers[0];
    expect(cFast.maxPatience).toBeCloseTo(RECIPES.salad.timeLimit * 0.8 * 0.85, 4);
    idleUntil(sFast, () => cFast.phase === 'seated_ordering');
    press(sFast, tableOf(sFast, cFast));
    p1(sFast).carrying = dish('salad');
    press(sFast, tableOf(sFast, cFast));
    expect(cFast.phase).toBe('eating');
    // At 2.0x eat speed, CUSTOMER_EAT_TIME / 2 + 0.15 finishes eating
    idle(sFast, CUSTOMER_EAT_TIME / 2 + 0.15);
    expect(cFast.phase).toBe('leaving');

    // 5) rush_hour: 0.72x spawn interval
    const sRush = createInitialState(1);
    startRogueliteRun(sRush, 'salad', 3);
    applyRunCard(sRush, 'rush_hour');
    beginRunDay(sRush);
    idle(sRush, 0.6, DT);
    expect(sRush.customers).toHaveLength(1);
    idle(sRush, CUSTOMER_SPAWN_INTERVAL * 0.72 + 0.2);
    expect(sRush.customers).toHaveLength(2);
  });

  it('spawns floor messes on messy_eaters / Day>=2 every 3rd served, slows chefs to 0.55x, and cleans with CLEAN hold', () => {
    const s = createInitialState(1);
    startRogueliteRun(s, 'salad', 3);
    applyRunCard(s, 'messy_eaters');
    beginRunDay(s);
    expect(s.messes).toEqual([]);

    // Serve a customer and let them finish eating -> mess spawns at (table.gx, table.gz + 1)
    press(s, stationOf(s, 'booking_desk'));
    const c = s.customers[0];
    const table = tableOf(s, c);
    idleUntil(s, () => c.phase === 'seated_ordering');
    press(s, table);
    p1(s).carrying = dish('salad');
    press(s, table);
    idle(s, CUSTOMER_EAT_TIME + 0.2);
    expect(c.phase).toBe('leaving');
    expect(s.messes).toHaveLength(1);
    const mess = s.messes[0];
    expect(mess).toMatchObject({ gx: table.gx, gz: table.gz + 1, progress: 0 });

    // Clear dirty plate from table so table is empty
    table.item = null;

    // 1) Slowdown check: compare normal tile movement vs mess tile movement (0.55x)
    const p = p1(s);
    p.carrying = null;
    p.x = 5.5;
    p.z = 5.5;
    step(s, { moveX: 1 }, 0.05);
    const normalDelta = p.x - 5.5;

    p.x = mess.gx + 0.3;
    p.z = mess.gz + 0.5;
    step(s, { moveX: 1 }, 0.05);
    const messDelta = p.x - (mess.gx + 0.3);
    expect(messDelta / normalDelta).toBeCloseTo(MESS_SLOW_MULT, 2);

    // 2) Facing adjacent mess tile while empty-handed -> actionContext === 'CLEAN'
    p.x = mess.gx - 0.5;
    p.z = mess.gz + 0.5;
    p.rotY = Math.PI / 2; // facing +X toward mess
    step(s);
    expect(p.actionContext).toBe('CLEAN');

    // Carrying an item prevents CLEAN
    p.carrying = plate();
    step(s);
    expect(p.actionContext).toBe('NONE');
    p.carrying = null;

    // 3) Standing on mess tile -> CLEAN, holding action advances progress at dt*washSpeed/1.1 & emits wash_done
    p.x = mess.gx + 0.5;
    p.z = mess.gz + 0.5;
    p.rotY = 0; // facing south
    step(s);
    expect(p.actionContext).toBe('CLEAN');

    drainSfxQueue(s);
    step(s, { actionHeld: true }, 0.1);
    expect(p.isWorking).toBe(true);
    expect(s.messes[0].progress).toBeCloseTo(0.1 / MESS_CLEAN_TIME, 3);

    const remainingSteps = Math.ceil((MESS_CLEAN_TIME + 0.1) / DT);
    for (let i = 0; i < remainingSteps && s.messes.length > 0; i++) {
      step(s, { actionHeld: true }, DT);
    }
    expect(s.messes).toEqual([]);
    expect(drainSfxQueue(s)).toContain('wash_done');
    expect(p.actionContext).not.toBe('CLEAN');
    p.rotY = Math.PI / 2; // facing empty dining floor
    step(s);
    expect(p.actionContext).toBe('NONE');

    // 4) Without messy_eaters: Day >= 2 spawns a mess on every 3rd served customer
    const sDay2 = createInitialState(1);
    startRogueliteRun(sDay2, 'salad', 3);
    sDay2.run!.day = 2;
    beginRunDay(sDay2);
    sDay2.run!.customersServed = 2; // next served customer will be #3
    press(sDay2, stationOf(sDay2, 'booking_desk'));
    const c2 = sDay2.customers[0];
    const t2 = tableOf(sDay2, c2);
    idleUntil(sDay2, () => c2.phase === 'seated_ordering');
    press(sDay2, t2);
    p1(sDay2).carrying = dish('salad');
    press(sDay2, t2);
    expect(sDay2.run!.customersServed).toBe(3);
    idle(sDay2, CUSTOMER_EAT_TIME + 0.2);
    expect(sDay2.messes).toHaveLength(1);
    expect(sDay2.messes[0]).toMatchObject({ gx: t2.gx, gz: t2.gz + 1, progress: 0 });
  });

  it('syncs Co-op 15-day config via RoomManager and hydrates messes & run.pendingCards across Firebase snapshots', async () => {
    const bus = createMemoryBus();
    const host = new RoomManager({ transport: 'local', channelFactory: bus });
    const guest = new RoomManager({ transport: 'local', channelFactory: bus });

    // Defaults
    expect(host.getState()).toMatchObject({
      gameMode: 'roguelite',
      runMainDish: 'steak',
      runMaxHearts: 3,
    });

    const code = await host.createRoom(1, 'Şef 1');
    expect(await guest.joinRoom(code, 'Şef 2')).toBe(true);
    expect(guest.getState()).toMatchObject({
      gameMode: 'roguelite',
      runMainDish: 'steak',
      runMaxHearts: 3,
    });

    host.setCoopGameConfig({ gameMode: 'roguelite', runMainDish: 'pizza', runMaxHearts: 1 });
    expect(host.getState()).toMatchObject({ gameMode: 'roguelite', runMainDish: 'pizza', runMaxHearts: 1 });
    expect(guest.getState()).toMatchObject({ gameMode: 'roguelite', runMainDish: 'pizza', runMaxHearts: 1 });

    host.setCoopGameConfig({ gameMode: 'classic' });
    expect(guest.getState().gameMode).toBe('classic');

    // Hydrate messes & run.pendingCards cleanly from arrays, stripped undefined, and Firebase object maps
    const s = createInitialState(1);
    startRogueliteRun(s, 'steak', 3);
    s.run!.pendingCards = ['rush_hour', 'side_salad'];
    s.messes = [{ id: 'mess_3_2_1000', gx: 3, gz: 2, progress: 0.45 }];

    const roundTrip = hydrateGameState(sanitizeForFirebase(s));
    expect(roundTrip.messes).toEqual(s.messes);
    expect(roundTrip.run?.pendingCards).toEqual(['rush_hour', 'side_salad']);

    const stripped = sanitizeForFirebase(s) as unknown as { messes?: unknown; run: Record<string, unknown> };
    delete stripped.messes;
    delete stripped.run.pendingCards;
    const fromEmpty = hydrateGameState(stripped);
    expect(fromEmpty.messes).toEqual([]);
    expect(fromEmpty.run?.pendingCards).toEqual([]);

    stripped.messes = { '0': { id: 'mess_8_2_2000', gx: 8, gz: 2, progress: 0.2 } };
    stripped.run.pendingCards = { '0': 'double_booking', '1': 'fast_eaters' };
    const fromMaps = hydrateGameState(stripped);
    expect(fromMaps.messes).toEqual([{ id: 'mess_8_2_2000', gx: 8, gz: 2, progress: 0.2 }]);
    expect(fromMaps.run?.pendingCards).toEqual(['double_booking', 'fast_eaters']);
  });
});
