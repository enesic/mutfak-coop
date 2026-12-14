import { describe, expect, it, beforeEach } from 'vitest';
import type { GameState, IngredientItem, PlateItem, PlayerInput, StationState } from '../types/game';
import {
  RECIPES,
  canAddIngredientToPlate,
  canChop,
  canCook,
  matchRecipe,
} from './recipes';
import {
  BURN_TIME,
  COOK_TIME,
  PLATE_RETURN_DELAY,
  createInitialState,
  startGame,
  stepSimulation,
} from './simulation';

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

/** Teleports p1 onto the floor tile adjacent to `st`, facing it. */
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
  return state.stations.find((t) => t.type === 'crate' && t.crateIngredient === ingredient)!;
}

// ---------------------------------------------------------------------------
describe('recipes', () => {
  it('defines salad and burger', () => {
    expect(RECIPES.salad).toMatchObject({ name: 'Taze Salata', reward: 40, timeLimit: 55 });
    expect(RECIPES.burger).toMatchObject({ name: 'Klasik Burger', reward: 65, timeLimit: 70 });
  });

  it('matches salad regardless of order', () => {
    expect(matchRecipe([{ ingredient: 'tomato', prep: 'chopped' }, { ingredient: 'lettuce', prep: 'chopped' }])).toBe('salad');
    expect(matchRecipe([{ ingredient: 'lettuce', prep: 'chopped' }])).toBeUndefined();
    expect(matchRecipe([{ ingredient: 'lettuce', prep: 'raw' }, { ingredient: 'tomato', prep: 'chopped' }])).toBeUndefined();
  });

  it('matches burger only with raw bun + cooked meat + chopped lettuce', () => {
    expect(
      matchRecipe([
        { ingredient: 'meat', prep: 'cooked' },
        { ingredient: 'bun', prep: 'raw' },
        { ingredient: 'lettuce', prep: 'chopped' },
      ]),
    ).toBe('burger');
    expect(
      matchRecipe([
        { ingredient: 'meat', prep: 'burnt' },
        { ingredient: 'bun', prep: 'raw' },
        { ingredient: 'lettuce', prep: 'chopped' },
      ]),
    ).toBeUndefined();
    expect(
      matchRecipe([
        { ingredient: 'meat', prep: 'cooked' },
        { ingredient: 'bun', prep: 'raw' },
        { ingredient: 'lettuce', prep: 'chopped' },
        { ingredient: 'tomato', prep: 'chopped' },
      ]),
    ).toBeUndefined();
  });

  it('validates plate additions', () => {
    expect(canAddIngredientToPlate(plate(), ing('bun', 'raw'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('lettuce', 'chopped'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'cooked'))).toBe(true);
    expect(canAddIngredientToPlate(plate(), ing('lettuce', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'chopped'))).toBe(false);
    expect(canAddIngredientToPlate(plate(), ing('meat', 'burnt'))).toBe(false);
    expect(canAddIngredientToPlate(plate([], true), ing('bun', 'raw'))).toBe(false);
    expect(canAddIngredientToPlate(plate([{ ingredient: 'bun', prep: 'raw' }]), ing('bun', 'raw'))).toBe(false);
  });

  it('canChop / canCook', () => {
    expect(canChop(ing('lettuce', 'raw'))).toBe(true);
    expect(canChop(ing('tomato', 'raw'))).toBe(true);
    expect(canChop(ing('meat', 'raw'))).toBe(true);
    expect(canChop(ing('bun', 'raw'))).toBe(false);
    expect(canChop(ing('lettuce', 'chopped'))).toBe(false);
    expect(canChop(plate())).toBe(false);
    expect(canCook(ing('meat', 'chopped'))).toBe(true);
    expect(canCook(ing('meat', 'raw'))).toBe(false);
    expect(canCook(ing('meat', 'cooked'))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe('initial state', () => {
  it('builds a 10x7 kitchen with all stations', () => {
    const s = createInitialState();
    expect(s.gridWidth).toBe(10);
    expect(s.gridHeight).toBe(7);
    expect(s.stations).toHaveLength(70);
    expect(s.phase).toBe('menu');
    expect(s.orders).toHaveLength(2);
    const count = (t: StationState['type']) => s.stations.filter((x) => x.type === t).length;
    expect(count('crate')).toBe(4);
    expect(count('cutting_board')).toBe(2);
    expect(count('stove')).toBe(2);
    expect(count('sink')).toBe(1);
    expect(count('plate_rack')).toBe(1);
    expect(count('plate_return')).toBe(1);
    expect(count('serving_window')).toBe(1);
    expect(count('trash')).toBe(1);
    expect(count('floor')).toBe(38);
    expect(stationOf(s, 'plate_rack').plateCount).toBe(4);
    expect(stationOf(s, 'plate_return').plateCount).toBe(0);
    const win = stationOf(s, 'serving_window');
    expect(win.gz).toBe(0);
    expect(s.stations.find((t) => t.gx === 4 && t.gz === 3)!.type).toBe('counter');
    expect(s.stations.find((t) => t.gx === 5 && t.gz === 3)!.type).toBe('counter');
    expect(p1(s)).toMatchObject({ id: 'p1', name: 'Şef 1', colorIndex: 0, x: 4.5, z: 4.5 });
    // every non-floor non-counter station touches a floor tile
    for (const st of s.stations.filter((t) => t.type !== 'floor' && t.type !== 'counter')) {
      expect(() => faceStation(s, st)).not.toThrow();
    }
  });

  it('does not simulate outside of playing', () => {
    const s = createInitialState();
    step(s, { moveX: 1 });
    expect(p1(s).x).toBe(4.5);
    startGame(s);
    expect(s.phase).toBe('playing');
    step(s, { moveX: 1 });
    expect(p1(s).x).toBeGreaterThan(4.5);
  });
});

// ---------------------------------------------------------------------------
describe('movement', () => {
  let s: GameState;
  beforeEach(() => {
    s = createInitialState();
    startGame(s);
  });

  it('moves at ~3.8 tiles/s and faces movement direction', () => {
    step(s, { moveX: 1 }, 0.1);
    expect(p1(s).x).toBeCloseTo(4.88, 2);
    expect(p1(s).rotY).toBeCloseTo(Math.PI / 2);
    expect(p1(s).isMoving).toBe(true);
  });

  it('collides with walls and slides along them', () => {
    for (let i = 0; i < 120; i++) step(s, { moveX: -1, moveZ: 0.3 });
    expect(p1(s).x).toBeGreaterThanOrEqual(1 + 0.32 - 1e-6);
    expect(p1(s).z).toBeGreaterThan(4.5); // slid
    expect(p1(s).z).toBeLessThanOrEqual(6 - 0.32 + 1e-6);
  });

  it('cannot walk through the central island', () => {
    for (let i = 0; i < 120; i++) step(s, { moveZ: -1 });
    expect(p1(s).z).toBeGreaterThanOrEqual(4 + 0.32 - 1e-6);
  });
});

// ---------------------------------------------------------------------------
describe('kitchen gameplay', () => {
  let s: GameState;
  beforeEach(() => {
    s = createInitialState();
    startGame(s);
  });

  it('reports PICK_UP in front of a crate and picks up raw ingredient', () => {
    faceStation(s, crate(s, 'lettuce'));
    step(s);
    expect(p1(s).actionContext).toBe('PICK_UP');
    expect(p1(s).targetStationId).toBe(crate(s, 'lettuce').id);
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toEqual(ing('lettuce', 'raw'));
  });

  it('chops on a cutting board with held action (~1.5s)', () => {
    const board = stationOf(s, 'cutting_board');
    press(s, crate(s, 'tomato'));
    faceStation(s, board);
    step(s);
    expect(p1(s).actionContext).toBe('CHOP');
    step(s, { actionPressed: true, actionHeld: true });
    expect(board.item).toEqual(ing('tomato', 'raw'));
    expect(p1(s).carrying).toBeNull();
    hold(s, board, 0.7);
    expect((board.item as IngredientItem).prep).toBe('raw');
    expect(board.progress).toBeGreaterThan(0.4);
    expect(p1(s).isWorking).toBe(true);
    hold(s, board, 0.85);
    expect((board.item as IngredientItem).prep).toBe('chopped');
    expect(p1(s).actionContext).toBe('PICK_UP');
    press(s, board);
    expect(p1(s).carrying).toEqual(ing('tomato', 'chopped'));
  });

  it('cooks chopped meat, warns, then burns', () => {
    const stove = stationOf(s, 'stove');
    p1(s).carrying = ing('meat', 'chopped');
    faceStation(s, stove);
    step(s);
    expect(p1(s).actionContext).toBe('COOK');
    step(s, { actionPressed: true });
    expect(stove.item).toEqual(ing('meat', 'chopped'));
    idle(s, COOK_TIME - 0.3);
    expect((stove.item as IngredientItem).prep).toBe('chopped');
    expect(stove.isActive).toBe(true);
    idle(s, 0.4);
    expect((stove.item as IngredientItem).prep).toBe('cooked');
    expect(stove.isWarning).toBe(true);
    idle(s, BURN_TIME / 2);
    expect(stove.burnProgress).toBeGreaterThan(0.4);
    expect(stove.burnProgress).toBeLessThan(0.65);
    idle(s, BURN_TIME / 2 + 0.2);
    expect((stove.item as IngredientItem).prep).toBe('burnt');
    expect(stove.isWarning).toBe(false);
    expect(s.events.some((e) => e.type === 'item_burnt')).toBe(true);
  });

  it('rejects raw meat on the stove', () => {
    const stove = stationOf(s, 'stove');
    p1(s).carrying = ing('meat', 'raw');
    faceStation(s, stove);
    step(s);
    expect(p1(s).actionContext).toBe('NONE');
    step(s, { actionPressed: true });
    expect(stove.item).toBeNull();
  });

  it('plates cooked meat from the stove onto a carried plate', () => {
    const stove = stationOf(s, 'stove');
    stove.item = ing('meat', 'cooked');
    stove.progress = 1;
    p1(s).carrying = plate();
    faceStation(s, stove);
    step(s);
    expect(p1(s).actionContext).toBe('PLATE');
    step(s, { actionPressed: true });
    expect(stove.item).toBeNull();
    expect((p1(s).carrying as PlateItem).contents).toEqual([{ ingredient: 'meat', prep: 'cooked' }]);
  });

  it('trash removes ingredients and clears plate contents', () => {
    const trash = stationOf(s, 'trash');
    p1(s).carrying = ing('meat', 'burnt');
    faceStation(s, trash);
    step(s);
    expect(p1(s).actionContext).toBe('TRASH');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toBeNull();
    expect(p1(s).actionContext).toBe('NONE');

    p1(s).carrying = plate([{ ingredient: 'bun', prep: 'raw' }]);
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toEqual(plate());
  });

  it('full salad loop: prep, plate, serve, dirty return, wash', () => {
    const board = stationOf(s, 'cutting_board');
    const counter = s.stations.find((t) => t.gx === 4 && t.gz === 3)!;
    const rack = stationOf(s, 'plate_rack');
    const ret = stationOf(s, 'plate_return');
    const sink = stationOf(s, 'sink');
    const win = stationOf(s, 'serving_window');

    // plate on island
    press(s, rack);
    expect(rack.plateCount).toBe(3);
    press(s, counter);
    expect(counter.item).toEqual(plate());

    for (const veg of ['lettuce', 'tomato'] as const) {
      press(s, crate(s, veg));
      press(s, board);
      hold(s, board, 1.6);
      press(s, board);
      expect(p1(s).carrying).toEqual(ing(veg, 'chopped'));
      faceStation(s, counter);
      step(s);
      expect(p1(s).actionContext).toBe('PLATE');
      step(s, { actionPressed: true });
    }
    expect((counter.item as PlateItem).matchedRecipeId).toBe('salad');
    press(s, counter);

    // serve the finished salad
    const ordersBefore = s.orders.length;
    const saladOrder = s.orders.find((o) => o.recipeId === 'salad')!;
    expect(saladOrder).toBeDefined();
    faceStation(s, win);
    step(s);
    expect(p1(s).actionContext).toBe('SERVE');
    step(s, { actionPressed: true });
    expect(p1(s).carrying).toBeNull();
    expect(s.orders.length).toBe(ordersBefore - 1);
    expect(s.orders.find((o) => o.id === saladOrder.id)).toBeUndefined();
    expect(s.ordersCompleted).toBe(1);
    expect(s.score).toBeGreaterThanOrEqual(40);
    expect(s.tips).toBeGreaterThan(0);
    expect(s.combo).toBe(1);
    expect(s.events.some((e) => e.type === 'order_served')).toBe(true);
    expect(s.pendingPlateReturns).toHaveLength(1);

    idle(s, PLATE_RETURN_DELAY + 0.1);
    expect(s.pendingPlateReturns).toHaveLength(0);
    expect(ret.plateCount).toBe(1);

    press(s, ret);
    expect(p1(s).carrying).toEqual(plate([], true));
    faceStation(s, sink);
    step(s);
    expect(p1(s).actionContext).toBe('WASH');
    step(s, { actionPressed: true, actionHeld: true });
    expect(sink.item).toEqual(plate([], true));
    hold(s, sink, 1.9);
    expect(sink.item).toBeNull();
    expect(rack.plateCount).toBe(4);
    expect(s.events.some((e) => e.type === 'plate_washed')).toBe(true);
  });

  it('wrong or incomplete dish emits wrong_dish and keeps the plate', () => {
    const win = stationOf(s, 'serving_window');
    p1(s).carrying = plate([{ ingredient: 'lettuce', prep: 'chopped' }]);
    press(s, win);
    expect(p1(s).carrying).not.toBeNull();
    expect(s.events.some((e) => e.type === 'wrong_dish')).toBe(true);
    expect(s.ordersCompleted).toBe(0);
  });

  it('burger can be served with bun added straight from the crate', () => {
    s.orders = [];
    s.orders.push({ id: 'x', recipeId: 'burger', timeLeft: 70, maxTime: 70, reward: 65 });
    p1(s).carrying = plate([
      { ingredient: 'meat', prep: 'cooked' },
      { ingredient: 'lettuce', prep: 'chopped' },
    ]);
    faceStation(s, crate(s, 'bun'));
    step(s);
    expect(p1(s).actionContext).toBe('PLATE');
    step(s, { actionPressed: true });
    expect((p1(s).carrying as PlateItem).matchedRecipeId).toBe('burger');
    press(s, stationOf(s, 'serving_window'));
    expect(s.ordersCompleted).toBe(1);
    expect(s.score).toBeGreaterThanOrEqual(65);
  });
});

// ---------------------------------------------------------------------------
describe('orders and day timer', () => {
  it('spawns orders over time up to 4', () => {
    const s = createInitialState(400);
    startGame(s);
    s.orders.forEach((o) => (o.timeLeft = o.maxTime = 1000));
    idle(s, 11.05);
    expect(s.orders).toHaveLength(3);
    s.orders.forEach((o) => (o.timeLeft = 1000));
    idle(s, 11);
    expect(s.orders).toHaveLength(4);
    s.orders.forEach((o) => (o.timeLeft = 1000));
    idle(s, 22);
    expect(s.orders).toHaveLength(4);
  });

  it('expired orders reset combo, count failures, and empty list respawns', () => {
    const s = createInitialState();
    startGame(s);
    s.combo = 3;
    s.orders.forEach((o) => (o.timeLeft = 0.01));
    step(s);
    expect(s.ordersFailed).toBe(2);
    expect(s.combo).toBe(0);
    expect(s.events.some((e) => e.type === 'order_expired')).toBe(true);
    expect(s.orders.length).toBe(1);
  });

  it('ends the shift when the timer reaches 0', () => {
    const s = createInitialState(1);
    startGame(s);
    idle(s, 1.1);
    expect(s.phase).toBe('ended');
    expect(s.timeRemaining).toBe(0);
  });

  it('is deterministic', () => {
    const a = createInitialState();
    const b = createInitialState();
    startGame(a);
    startGame(b);
    for (let i = 0; i < 600; i++) {
      const input = { p1: { moveX: Math.sin(i / 30), moveZ: Math.cos(i / 17), actionPressed: i % 50 === 0, actionHeld: i % 3 === 0 } };
      stepSimulation(a, DT, input);
      stepSimulation(b, DT, input);
    }
    expect(a).toEqual(b);
  });
});
