import { beforeEach, describe, expect, it } from 'vitest';
import type {
  GameState,
  IngredientItem,
  PlateItem,
  PlayerInput,
  PotItem,
  StationState,
} from '../types/game';
import { LEVELS, getLevel, swapLayoutTiles, validateCustomLayout, validateLevel } from './levels';
import {
  RECIPES,
  addToPot,
  canAddIngredientToPlate,
  canAddToPot,
  canChop,
  canCook,
  canCookPot,
  canPourPotToPlate,
  createPot,
  matchRecipe,
  pourPotToPlate,
} from './recipes';
import {
  BURN_TIME,
  CHOP_TIME,
  COOK_TIME,
  PLATE_RETURN_DELAY,
  POT_COOK_TIME,
  WASH_TIME,
  applyCustomizationPreview,
  computeEarnedStars,
  createInitialState,
  drainSfxQueue,
  startGame,
  stepSimulation,
} from './simulation';
import {
  UPGRADES,
  buyUpgrade,
  createDefaultCustomization,
  createDefaultProgress,
  getUpgradeMultipliers,
  loadProgress,
  normalizeProgress,
  recordShiftResult,
  saveProgress,
} from './upgrades';

const DT = 1 / 60;
const IDLE: PlayerInput = { moveX: 0, moveZ: 0, actionPressed: false, actionHeld: false };

function ing(ingredient: IngredientItem['ingredient'], prep: IngredientItem['prep']): IngredientItem {
  return { kind: 'ingredient', ingredient, prep };
}
function plate(contents: PlateItem['contents'] = [], dirty = false): PlateItem {
  return { kind: 'plate', dirty, contents };
}
function stationOf(state: GameState, type: StationState['type'], n = 0): StationState {
  const s = state.stations.filter((t) => t.type === type)[n];
  if (!s) throw new Error(`no station ${type}`);
  return s;
}
const p1 = (s: GameState) => s.players.p1;

/** Teleports p1 onto a floor tile adjacent to `st`, facing it. */
function faceStation(state: GameState, st: StationState): void {
  const dirs = [
    { dx: 0, dz: 1 },
    { dx: 0, dz: -1 },
    { dx: 1, dz: 0 },
    { dx: -1, dz: 0 },
  ];
  for (const d of dirs) {
    const f = state.stations.find((t) => t.gx === st.gx + d.dx && t.gz === st.gz + d.dz);
    if (f && f.type === 'floor') {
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
function hold(state: GameState, st: StationState, seconds: number): void {
  faceStation(state, st);
  const n = Math.ceil(seconds / DT);
  for (let i = 0; i < n; i++) step(state, { actionHeld: true });
}
function idle(state: GameState, seconds: number, dt = 0.05): void {
  const n = Math.ceil(seconds / dt);
  for (let i = 0; i < n; i++) step(state, {}, dt);
}
function crate(state: GameState, ingredient: IngredientItem['ingredient']): StationState {
  const c = state.stations.find((t) => t.type === 'crate' && t.crateIngredient === ingredient);
  if (!c) throw new Error(`no crate for ${ingredient}`);
  return c;
}

// ---------------------------------------------------------------------------
describe('recipes & pot helpers', () => {
  it('defines all 4 recipes', () => {
    expect(RECIPES.salad).toMatchObject({ name: 'Taze Salata', reward: 40, timeLimit: 55 });
    expect(RECIPES.burger).toMatchObject({ name: 'Klasik Burger', reward: 65, timeLimit: 70 });
    expect(RECIPES.soup).toMatchObject({ name: 'Domates Çorbası', reward: 60, timeLimit: 68, usesPot: true });
    expect(RECIPES.cheeseburger).toMatchObject({ name: 'Peynirli Burger', reward: 85, timeLimit: 80 });
  });

  it('matches salad, burger, soup, and cheeseburger', () => {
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
    expect(matchRecipe([{ ingredient: 'lettuce', prep: 'chopped' }])).toBeUndefined();
  });

  it('validates plate additions including cheese and preventing incompatible mixes', () => {
    expect(canAddIngredientToPlate(plate(), ing('bun', 'raw'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('lettuce', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('tomato', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('cheese', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'cooked'))).toBe(true);

    expect(canAddIngredientToPlate(plate(), ing('cheese', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('lettuce', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'chopped'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'burnt'))).toBe(false);
    expect(canAddIngredientToPlate(plate([], true), ing('bun', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate([{ ingredient: 'bun', prep: 'raw' }]), ing('bun', 'raw'))).toBe(false);
    // Cannot add cheese to a plate that already has lettuce (no recipe has both)
    expect(canAddIngredientToPlate(plate([{ ingredient: 'lettuce', prep: 'chopped' }]), ing('cheese', 'chopped'))).toBe(
      false,
    );
  });

  it('canChop / canCook handle cheese and other ingredients', () => {
    expect(canChop(ing('lettuce', 'raw'))).toBe(true);
    expect(canChop(ing('tomato', 'raw'))).toBe(true);
    expect(canChop(ing('meat', 'raw'))).toBe(true);
    expect(canChop(ing('cheese', 'raw'))).toBe(true);
    expect(canChop(ing('cheese', 'chopped'))).toBe(false);
    expect(canChop(ing('bun', 'raw'))).toBe(false);
    expect(canChop(plate())).toBe(false);
    expect(canCook(ing('meat', 'chopped'))).toBe(true);
    expect(canCook(ing('meat', 'raw'))).toBe(false);
    expect(canCook(ing('cheese', 'chopped'))).toBe(false);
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
    expect(canPourPotToPlate(pot, p)).toBe(false); // still raw
    pot.prep = 'cooked';
    expect(canPourPotToPlate(pot, plate([], true))).toBe(false); // dirty
    expect(canPourPotToPlate(pot, plate([{ ingredient: 'bun', prep: 'raw' }]))).toBe(false); // non-empty
    expect(canPourPotToPlate(pot, p)).toBe(true);
    expect(pourPotToPlate(pot, p)).toBe(true);
    expect(p.matchedRecipeId).toBe('soup');
    expect(p.contents).toEqual([{ ingredient: 'tomato', prep: 'cooked' }]);
    expect(pot.count).toBe(0);
    expect(pot.prep).toBe('raw');
  });
});

// ---------------------------------------------------------------------------
describe('levels', () => {
  it('defines 5 valid levels with reachable spawns, stations, and crates', () => {
    expect(LEVELS).toHaveLength(5);
    expect(LEVELS.map((l) => l.theme)).toEqual(['bistro', 'terracotta', 'diner', 'sage', 'royal']);
    for (const lvl of LEVELS) {
      expect(validateLevel(lvl)).toEqual([]);
      expect(lvl.starThresholds[0]).toBeLessThan(lvl.starThresholds[1]);
      expect(lvl.starThresholds[1]).toBeLessThan(lvl.starThresholds[2]);
    }
    expect(getLevel(3).name).toBe('Burger Dükkanı');
    expect(getLevel(999).id).toBe(1);
  });

  it('spawns a pot on the first stove only in levels allowing soup', () => {
    for (const lvl of LEVELS) {
      const s = createInitialState(lvl.id);
      const pots = s.stations.filter((st) => st.item?.kind === 'pot');
      if (lvl.allowedRecipes.includes('soup')) {
        expect(pots).toHaveLength(1);
        expect(pots[0].type).toBe('stove');
      } else {
        expect(pots).toHaveLength(0);
      }
      expect(s.orders).toHaveLength(2);
      for (const o of s.orders) {
        expect(lvl.allowedRecipes).toContain(o.recipeId);
      }
    }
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
    expect(buyUpgrade(p, 'fast_stove')).toBe(false); // 0 coins
    recordShiftResult(p, 1, 200, 0);
    expect(p.coins).toBe(200);
    expect(p.unlockedLevel).toBe(1); // 0 stars does not unlock level 2
    expect(p.levelStars[1]).toBe(0);

    recordShiftResult(p, 1, 150, 2);
    expect(p.coins).toBe(350);
    expect(p.unlockedLevel).toBe(2);
    expect(p.levelStars[1]).toBe(2);

    // Lower star run does not downgrade stored best stars
    recordShiftResult(p, 1, 50, 1);
    expect(p.levelStars[1]).toBe(2);

    expect(buyUpgrade(p, 'fast_stove')).toBe(true); // costs 80
    expect(p.upgrades.fast_stove).toBe(1);
    expect(p.coins).toBe(320);
    expect(buyUpgrade(p, 'fast_stove')).toBe(true); // costs 180
    expect(p.upgrades.fast_stove).toBe(2);
    expect(p.coins).toBe(140);
    expect(buyUpgrade(p, 'fast_stove')).toBe(false); // costs 320, not enough
  });

  it('loadProgress / saveProgress work safely in Node without throwing', () => {
    const p = loadProgress();
    expect(p.unlockedLevel).toBe(1);
    expect(() => saveProgress(p)).not.toThrow();

    // Test with mocked localStorage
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
      const reloaded = loadProgress();
      expect(reloaded).toEqual(saved);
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

  it('moves at ~3.8 tiles/s and scales with non_slip_shoes', () => {
    step(s, { moveX: 1 }, 0.1);
    expect(p1(s).x).toBeCloseTo(4.88, 2);

    const fast = createInitialState(1, { non_slip_shoes: 3 });
    startGame(fast);
    step(fast, { moveX: 1 }, 0.1);
    expect(p1(fast).x).toBeGreaterThan(p1(s).x + 0.08);
  });

  it('collides with walls and island counters', () => {
    for (let i = 0; i < 120; i++) step(s, { moveX: -1, moveZ: 0.3 });
    expect(p1(s).x).toBeGreaterThanOrEqual(1 + 0.32 - 1e-6);
    expect(p1(s).z).toBeGreaterThan(4.5);
    expect(p1(s).z).toBeLessThanOrEqual(6 - 0.32 + 1e-6);
  });
});

// ---------------------------------------------------------------------------
describe('tomato soup pot lifecycle (Level 2)', () => {
  let s: GameState;
  beforeEach(() => {
    s = createInitialState(2);
    startGame(s);
  });

  it('fills pot with 3 chopped tomatoes, auto-cooks, warns, pours both ways, and serves', () => {
    const stove = stationOf(s, 'stove', 0);
    expect(stove.item?.kind).toBe('pot');
    const board = stationOf(s, 'cutting_board');
    const rack = stationOf(s, 'plate_rack');
    const win = stationOf(s, 'serving_window');

    // Add 3 chopped tomatoes
    for (let i = 0; i < 3; i++) {
      press(s, crate(s, 'tomato'));
      press(s, board);
      hold(s, board, CHOP_TIME + 0.1);
      press(s, board);
      faceStation(s, stove);
      step(s);
      expect(p1(s).actionContext).toBe(i === 2 ? 'COOK' : 'PLATE');
      step(s, { actionPressed: true });
    }
    expect((stove.item as PotItem).count).toBe(3);
    expect((stove.item as PotItem).prep).toBe('raw');

    // Auto-cook on stove
    drainSfxQueue(s);
    idle(s, POT_COOK_TIME - 0.3);
    expect(stove.isActive).toBe(true);
    expect((stove.item as PotItem).prep).toBe('raw');
    idle(s, 0.4);
    expect((stove.item as PotItem).prep).toBe('cooked');
    expect(stove.isWarning).toBe(true);
    expect(drainSfxQueue(s)).toContain('cook_done');

    // Pour from stove pot into carried plate
    press(s, rack);
    faceStation(s, stove);
    step(s);
    expect(p1(s).actionContext).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((p1(s).carrying as PlateItem).matchedRecipeId).toBe('soup');
    expect((stove.item as PotItem).count).toBe(0);
    expect((stove.item as PotItem).prep).toBe('raw');
    expect(stove.isWarning).toBe(false);

    // Serve the soup
    s.orders = [{ id: 'o_soup', recipeId: 'soup', timeLeft: 68, maxTime: 68, reward: 60 }];
    drainSfxQueue(s);
    press(s, win);
    expect(s.ordersCompleted).toBe(1);
    expect(s.score).toBeGreaterThanOrEqual(60);
    expect(drainSfxQueue(s)).toContain('serve_ok');

    // Also test pouring while carrying the cooked pot onto a plate resting on a counter
    const counter = s.stations.find((t) => t.type === 'counter' && t.gx === 4 && t.gz === 2)!;
    counter.item = plate();
    p1(s).carrying = { kind: 'pot', ingredient: 'tomato', count: 3, maxCount: 3, prep: 'cooked' };
    faceStation(s, counter);
    step(s);
    expect(p1(s).actionContext).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((counter.item as PlateItem).matchedRecipeId).toBe('soup');
    expect((p1(s).carrying as PotItem).count).toBe(0);
    expect((p1(s).carrying as PotItem).prep).toBe('raw');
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
    expect(s.events.some((e) => e.type === 'item_burnt')).toBe(true);
    expect(drainSfxQueue(s)).toContain('burn');

    // Pick up burnt pot and empty it in trash — pot stays in hands!
    press(s, stove);
    expect(p1(s).carrying?.kind).toBe('pot');
    const trash = stationOf(s, 'trash');
    faceStation(s, trash);
    step(s);
    expect(p1(s).actionContext).toBe('TRASH');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toEqual(createPot());
  });
});

// ---------------------------------------------------------------------------
describe('cheeseburger & salad & wash & upgrades', () => {
  it('assembles and serves a cheeseburger on Level 3', () => {
    const s = createInitialState(3);
    startGame(s);
    const board = stationOf(s, 'cutting_board');
    const stove = stationOf(s, 'stove');
    const rack = stationOf(s, 'plate_rack');
    const counter = s.stations.find((t) => t.type === 'counter' && t.gx === 3 && t.gz === 2)!;
    const win = stationOf(s, 'serving_window');

    // Plate on counter
    press(s, rack);
    press(s, counter);

    // Chop & cook meat
    press(s, crate(s, 'meat'));
    press(s, board);
    hold(s, board, CHOP_TIME + 0.1);
    press(s, board);
    press(s, stove);
    idle(s, COOK_TIME + 0.1);
    press(s, stove);
    press(s, counter);

    // Chop cheese & tomato
    for (const item of ['cheese', 'tomato'] as const) {
      press(s, crate(s, item));
      press(s, board);
      hold(s, board, CHOP_TIME + 0.1);
      press(s, board);
      press(s, counter);
    }

    // Add raw bun
    press(s, crate(s, 'bun'));
    press(s, counter);
    expect((counter.item as PlateItem).matchedRecipeId).toBe('cheeseburger');

    // Serve
    s.orders = [{ id: 'cb', recipeId: 'cheeseburger', timeLeft: 80, maxTime: 80, reward: 85 }];
    press(s, counter);
    press(s, win);
    expect(s.ordersCompleted).toBe(1);
    expect(s.score).toBeGreaterThanOrEqual(85);
  });

  it('salad loop, dirty return, wash, and upgrade speedups', () => {
    const s = createInitialState(1, { fast_stove: 3, sharp_knife: 3, turbo_sink: 3, extra_time: 2 });
    startGame(s);
    expect(s.dayDuration).toBe(getLevel(1).dayDuration + 20);
    expect(s.timeRemaining).toBe(getLevel(1).dayDuration + 20);

    // sharp_knife lv3 (1.6x): finishes chopping in ~0.94s instead of 1.5s
    const board = stationOf(s, 'cutting_board');
    press(s, crate(s, 'lettuce'));
    press(s, board);
    drainSfxQueue(s);
    hold(s, board, CHOP_TIME / 1.6 + 0.05);
    expect((board.item as IngredientItem).prep).toBe('chopped');
    expect(drainSfxQueue(s)).toContain('chop');

    // fast_stove lv3 (1.45x): meat cooks in ~3.1s instead of 4.5s
    const stove = stationOf(s, 'stove');
    stove.item = ing('meat', 'chopped');
    idle(s, COOK_TIME / 1.45 + 0.1);
    expect((stove.item as IngredientItem).prep).toBe('cooked');

    // turbo_sink lv3 (1.75x): dirty plate washes in ~1.03s instead of 1.8s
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

  it('returns dirty plates after serve, computes stars, handles wrong dish & shift end sfx', () => {
    const s = createInitialState(1);
    startGame(s);
    const win = stationOf(s, 'serving_window');
    const ret = stationOf(s, 'plate_return');

    // Wrong dish
    drainSfxQueue(s);
    p1(s).carrying = plate([{ ingredient: 'lettuce', prep: 'chopped' }]);
    press(s, win);
    expect(p1(s).carrying).not.toBeNull();
    expect(s.events.some((e) => e.type === 'wrong_dish')).toBe(true);
    expect(drainSfxQueue(s)).toContain('serve_wrong');

    // Serve enough to earn stars
    s.score = s.starThresholds[1];
    s.earnedStars = computeEarnedStars(s.score, s.starThresholds);
    expect(s.earnedStars).toBe(2);

    // Dirty plate return after serving
    s.orders = [{ id: 's1', recipeId: 'salad', timeLeft: 55, maxTime: 55, reward: 40 }];
    p1(s).carrying = {
      kind: 'plate',
      dirty: false,
      contents: [
        { ingredient: 'lettuce', prep: 'chopped' },
        { ingredient: 'tomato', prep: 'chopped' },
      ],
      matchedRecipeId: 'salad',
    };
    press(s, win);
    idle(s, PLATE_RETURN_DELAY + 0.1);
    expect(ret.plateCount).toBe(1);

    // Order expiration sfx
    s.orders = [{ id: 'exp', recipeId: 'salad', timeLeft: 0.01, maxTime: 55, reward: 40 }];
    drainSfxQueue(s);
    step(s);
    expect(s.ordersFailed).toBe(1);
    expect(drainSfxQueue(s)).toContain('order_expired');

    // Shift end sfx
    s.timeRemaining = 0.02;
    drainSfxQueue(s);
    idle(s, 0.05);
    expect(s.phase).toBe('ended');
    expect(drainSfxQueue(s)).toContain('shift_end');
  });

  it('is deterministic across identical runs', () => {
    const a = createInitialState(4, { sharp_knife: 1 });
    const b = createInitialState(4, { sharp_knife: 1 });
    startGame(a);
    startGame(b);
    for (let i = 0; i < 400; i++) {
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
    expect(a).toEqual(b);
  });
});

// ---------------------------------------------------------------------------
describe('custom layouts, customization & preview (Phase 3.5)', () => {
  it('swapLayoutTiles swaps non-spawn tiles and protects spawns & bounds', () => {
    const lvl1 = getLevel(1);
    const orig = [...lvl1.layout];

    // Valid swap: lettuce (1,0) <-> tomato (2,0)
    const swapped = swapLayoutTiles(orig, 1, 0, 2, 0);
    expect(swapped[0][1]).toBe('T');
    expect(swapped[0][2]).toBe('L');
    // Original array is untouched
    expect(orig[0][1]).toBe('L');

    // Spawn tile '1' at (4,4) and '2' at (5,4) must remain locked
    expect(swapLayoutTiles(orig, 4, 4, 1, 0)).toEqual(orig);
    expect(swapLayoutTiles(orig, 1, 0, 5, 4)).toEqual(orig);
    // Out-of-bounds or identical coords return unchanged clone
    expect(swapLayoutTiles(orig, -1, 0, 1, 0)).toEqual(orig);
    expect(swapLayoutTiles(orig, 1, 0, 10, 0)).toEqual(orig);
    expect(swapLayoutTiles(orig, 1, 0, 1, 0)).toEqual(orig);
  });

  it('validateCustomLayout accepts valid swaps and rejects unreachable stations or split chefs', () => {
    const lvl1 = getLevel(1);
    for (const lvl of LEVELS) {
      expect(validateCustomLayout(lvl.layout, lvl)).toEqual({ valid: true });
    }

    // Valid swap: move lettuce crate (1,0) to counter (3,0)
    const validSwap = swapLayoutTiles(lvl1.layout, 1, 0, 3, 0);
    expect(validateCustomLayout(validSwap, lvl1)).toEqual({ valid: true });

    // Invalid: move stove S (9,1) into unreachable top-left corner (0,0)
    const cornerStove = swapLayoutTiles(lvl1.layout, 9, 1, 0, 0);
    const cornerResult = validateCustomLayout(cornerStove, lvl1);
    expect(cornerResult.valid).toBe(false);
    expect(cornerResult.reason).toBeTruthy();

    // Invalid: wall off kitchen vertically so P1 (x=4) and P2 (x=5) cannot reach each other
    const splitKitchen = [
      '#LT#O#MB##',
      'K...#....S',
      'K...#....S',
      '#...##...#',
      'X...1#2..#',
      '#....#...#',
      '##WD#R####',
    ];
    // wait: keep P1 at x=4, put wall between x=4 and x=5 -> test with x=4 wall splitting P1(3,4) and P2(5,4)
    const blockedSpawns = [
      '#LT#O#MB##',
      'K...#....S',
      'K...#....S',
      '#...#....#',
      'X..1#2...#',
      '#...#....#',
      '##WD#R####',
    ];
    expect(validateCustomLayout(splitKitchen, lvl1).valid).toBe(false);
    const splitRes = validateCustomLayout(blockedSpawns, lvl1);
    expect(splitRes.valid).toBe(false);
    expect(splitRes.reason).toBeTruthy();

    // Invalid: border floor tile
    const openWall = swapLayoutTiles(lvl1.layout, 1, 1, 0, 0);
    expect(validateCustomLayout(openWall, lvl1).valid).toBe(false);

    // Invalid: missing required crate (remove M meat crate)
    const missingCrate = lvl1.layout.map((r) => r.replace('M', '#'));
    expect(validateCustomLayout(missingCrate, lvl1).valid).toBe(false);
  });

  it('normalizeProgress stays backwards-compatible with legacy saves and sanitizes customization', () => {
    const legacySave = {
      coins: 250,
      unlockedLevel: 3,
      levelStars: { 1: 3, 2: 2 },
      upgrades: { fast_stove: 2 },
      soundEnabled: false,
    };
    const migrated = normalizeProgress(legacySave);
    expect(migrated.coins).toBe(250);
    expect(migrated.unlockedLevel).toBe(3);
    expect(migrated.soundEnabled).toBe(false);
    expect(migrated.customization).toEqual(createDefaultCustomization());

    const lvl1 = getLevel(1);
    const validCustom = swapLayoutTiles(lvl1.layout, 1, 0, 2, 0);
    const invalidCustom = swapLayoutTiles(lvl1.layout, 9, 1, 0, 0);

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
        customLayouts: {
          1: validCustom,
          2: invalidCustom,
        },
      },
    });
    expect(parsed.customization.restaurantName).toBe('Altın Kaşık Lokantası');
    expect(parsed.customization.restaurantName.length).toBeLessThanOrEqual(22);
    expect(parsed.customization.themeOverride).toBe('royal');
    expect(parsed.customization.counterStyle).toBe('marble');
    expect(parsed.customization.chefs).toEqual([
      { color: 'lavender', hat: 'crown' },
      { color: 'teal', hat: 'bandana' },
    ]);
    expect(parsed.customization.customLayouts[1]).toEqual(validCustom);
    expect(parsed.customization.customLayouts[2]).toBeUndefined();
  });

  it('applyCustomizationPreview and createInitialState apply theme, counterStyle, chefs, and custom layout', () => {
    const lvl1 = getLevel(1);
    const swapped = swapLayoutTiles(lvl1.layout, 1, 0, 2, 0); // T at (1,0), L at (2,0)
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
    expect(s.counterStyle).toBe('oak');
    expect(s.restaurantName).toBe('Bizim Mutfak');

    applyCustomizationPreview(s, 1, custom);
    expect(s.phase).toBe('menu');
    expect(s.restaurantName).toBe('Lezzet Köşesi');
    expect(s.theme).toBe('sage');
    expect(s.counterStyle).toBe('mint');
    expect(s.chefCustomizations).toEqual([
      { color: 'gold', hat: 'crown' },
      { color: 'rose', hat: 'bandana' },
    ]);
    const st10 = s.stations.find((t) => t.gx === 1 && t.gz === 0)!;
    const st20 = s.stations.find((t) => t.gx === 2 && t.gz === 0)!;
    expect(st10.crateIngredient).toBe('tomato');
    expect(st20.crateIngredient).toBe('lettuce');

    // themeOverride: 'level' reverts to level's native theme
    applyCustomizationPreview(s, 2, { ...custom, themeOverride: 'level' });
    expect(s.levelId).toBe(2);
    expect(s.theme).toBe('terracotta');

    // startGame with customization preserves all settings and enters playing
    startGame(s, 1, undefined, custom);
    expect(s.phase).toBe('playing');
    expect(s.theme).toBe('sage');
    expect(s.counterStyle).toBe('mint');
    expect(s.stations.find((t) => t.gx === 1 && t.gz === 0)!.crateIngredient).toBe('tomato');
  });
});
