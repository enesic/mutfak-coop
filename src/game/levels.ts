import type { IngredientType, LevelDefinition, RecipeId, StationType } from '../types/game';
import { RECIPES } from './recipes';

/**
 * Compact map legend (7 rows x 10 columns, row index = gz, column index = gx):
 *   .  floor            #  counter         K  cutting board    S  stove
 *   W  sink (wash)      R  plate rack      D  dirty plate return
 *   O  serving window   X  trash
 *   L  lettuce crate    T  tomato crate    M  meat crate       B  bun crate   C  cheese crate
 *   1  P1 spawn (floor) 2  P2 spawn (floor)
 */
export const LAYOUT_LEGEND: Record<string, { type: StationType; crate?: IngredientType }> = {
  '.': { type: 'floor' },
  '1': { type: 'floor' },
  '2': { type: 'floor' },
  '#': { type: 'counter' },
  K: { type: 'cutting_board' },
  S: { type: 'stove' },
  W: { type: 'sink' },
  R: { type: 'plate_rack' },
  D: { type: 'plate_return' },
  O: { type: 'serving_window' },
  X: { type: 'trash' },
  L: { type: 'crate', crate: 'lettuce' },
  T: { type: 'crate', crate: 'tomato' },
  M: { type: 'crate', crate: 'meat' },
  B: { type: 'crate', crate: 'bun' },
  C: { type: 'crate', crate: 'cheese' },
};

export const LEVELS: LevelDefinition[] = [
  {
    id: 1,
    name: 'Küçük Bistro',
    subtitle: 'Salata ve burgerle ilk vardiya',
    theme: 'bistro',
    dayDuration: 120,
    allowedRecipes: ['salad', 'burger'],
    starThresholds: [120, 220, 340],
    layout: [
      '#LT#O#MB##',
      'K........S',
      'K........S',
      '#...##...#',
      'X...12...#',
      '#........#',
      '##WD#R####',
    ],
  },
  {
    id: 2,
    name: 'Çorba Köşesi',
    subtitle: 'Tencereyi kaynat, çorbayı kaçırma',
    theme: 'terracotta',
    dayDuration: 135,
    allowedRecipes: ['salad', 'soup'],
    starThresholds: [150, 260, 390],
    layout: [
      '#LT##O#SS#',
      'K........#',
      'K...#....#',
      '#...#....X',
      '#..1..2..#',
      '#........#',
      '##WD##R###',
    ],
  },
  {
    id: 3,
    name: 'Burger Dükkanı',
    subtitle: 'Peynirli burgerler ızgarada',
    theme: 'diner',
    dayDuration: 145,
    allowedRecipes: ['burger', 'cheeseburger'],
    starThresholds: [180, 310, 460],
    layout: [
      '#BM#O#LCT#',
      'K........#',
      'K..#..#..#',
      '#..#..#..X',
      '#...12...#',
      '#........#',
      '#WD#R##SS#',
    ],
  },
  {
    id: 4,
    name: 'Çifte Tezgâh',
    subtitle: 'Ortadaki geçitli ada ile takım işi',
    theme: 'sage',
    dayDuration: 150,
    allowedRecipes: ['salad', 'burger', 'soup'],
    starThresholds: [220, 370, 540],
    layout: [
      '#LT#O#BM##',
      'K........S',
      'K........S',
      '#.##..##.#',
      '#...12...X',
      '#........#',
      '#WD##R####',
    ],
  },
  {
    id: 5,
    name: 'Şefin Finali',
    subtitle: 'Tüm menü, tek vardiya',
    theme: 'royal',
    dayDuration: 165,
    allowedRecipes: ['salad', 'burger', 'soup', 'cheeseburger'],
    starThresholds: [280, 460, 680],
    layout: [
      '#LTM#O#BC#',
      'K........S',
      'K........S',
      '#..#..#..#',
      'X..#12#..#',
      '#........#',
      '#WD##R####',
    ],
  },
];

export function getLevel(id: number): LevelDefinition {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

/** Spawn tile centers for P1 / P2 (from the '1' / '2' markers). */
export function getSpawnPoints(level: LevelDefinition): [{ x: number; z: number }, { x: number; z: number }] {
  const find = (ch: string, fallback: { x: number; z: number }) => {
    for (let gz = 0; gz < level.layout.length; gz++) {
      const gx = level.layout[gz].indexOf(ch);
      if (gx >= 0) return { x: gx + 0.5, z: gz + 0.5 };
    }
    return fallback;
  };
  return [find('1', { x: 4.5, z: 4.5 }), find('2', { x: 5.5, z: 4.5 })];
}

/** Returns a list of problems with a level (empty = valid). Used by tests and dev tooling. */
export function validateLevel(level: LevelDefinition, width = 10, height = 7): string[] {
  const errors: string[] = [];
  const L = level.layout;
  if (L.length !== height) errors.push(`expected ${height} rows, got ${L.length}`);
  const cell = (gx: number, gz: number) => (gz >= 0 && gz < L.length ? L[gz][gx] : undefined);
  for (let gz = 0; gz < L.length; gz++) {
    if (L[gz].length !== width) errors.push(`row ${gz} has ${L[gz].length} cols`);
    for (let gx = 0; gx < L[gz].length; gx++) {
      const ch = L[gz][gx];
      const def = LAYOUT_LEGEND[ch];
      if (!def) errors.push(`unknown code '${ch}' at ${gx},${gz}`);
      const border = gx === 0 || gz === 0 || gx === width - 1 || gz === height - 1;
      if (border && def?.type === 'floor') errors.push(`border floor at ${gx},${gz}`);
    }
  }
  const isFloor = (gx: number, gz: number) => {
    const ch = cell(gx, gz);
    return !!ch && LAYOUT_LEGEND[ch]?.type === 'floor';
  };
  const spawns = getSpawnPoints(level).map((p) => ({ gx: Math.floor(p.x), gz: Math.floor(p.z) }));
  for (const s of spawns) if (!isFloor(s.gx, s.gz)) errors.push(`spawn ${s.gx},${s.gz} not floor`);

  // Flood fill walkable floor from P1 spawn.
  const reach = new Set<string>();
  const queue = [spawns[0]];
  while (queue.length) {
    const c = queue.pop()!;
    const k = `${c.gx},${c.gz}`;
    if (reach.has(k) || !isFloor(c.gx, c.gz)) continue;
    reach.add(k);
    queue.push({ gx: c.gx + 1, gz: c.gz }, { gx: c.gx - 1, gz: c.gz }, { gx: c.gx, gz: c.gz + 1 }, { gx: c.gx, gz: c.gz - 1 });
  }
  if (!reach.has(`${spawns[1].gx},${spawns[1].gz}`)) errors.push('P2 spawn unreachable');

  const reachableCodes = new Map<string, number>();
  const allCodes = new Map<string, number>();
  for (let gz = 0; gz < L.length; gz++) {
    for (let gx = 0; gx < L[gz].length; gx++) {
      const ch = L[gz][gx];
      allCodes.set(ch, (allCodes.get(ch) ?? 0) + 1);
      const adj = [
        [gx + 1, gz],
        [gx - 1, gz],
        [gx, gz + 1],
        [gx, gz - 1],
      ].some(([x, z]) => reach.has(`${x},${z}`));
      if (adj) reachableCodes.set(ch, (reachableCodes.get(ch) ?? 0) + 1);
    }
  }
  const need = (ch: string, label: string, exact?: number) => {
    if (!reachableCodes.get(ch)) errors.push(`no reachable ${label}`);
    if (exact !== undefined && allCodes.get(ch) !== exact) errors.push(`expected ${exact} ${label}, got ${allCodes.get(ch) ?? 0}`);
  };
  need('O', 'serving window', 1);
  need('R', 'plate rack', 1);
  need('D', 'plate return', 1);
  need('W', 'sink', 1);
  need('X', 'trash', 1);
  need('K', 'cutting board');

  const ingredients = new Set<IngredientType>();
  let needsStove = false;
  for (const id of level.allowedRecipes as RecipeId[]) {
    const r = RECIPES[id];
    if (r.usesPot) needsStove = true;
    for (const i of r.ingredients) {
      ingredients.add(i.ingredient);
      if (i.prep === 'cooked') needsStove = true;
    }
  }
  if (needsStove) need('S', 'stove');
  const crateCode: Record<IngredientType, string> = { lettuce: 'L', tomato: 'T', meat: 'M', bun: 'B', cheese: 'C' };
  for (const ing of ingredients) need(crateCode[ing], `${ing} crate`);
  return errors;
}
