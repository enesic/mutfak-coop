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

const FUNCTIONAL_CODES = new Set(['K', 'S', 'W', 'R', 'D', 'O', 'X', 'L', 'T', 'M', 'B', 'C']);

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

/** Extracts spawn tile centers for P1 ('1') and P2 ('2') from any 7x10 layout array. */
export function getSpawnPointsFromLayout(layout: string[]): [{ x: number; z: number }, { x: number; z: number }] {
  const find = (ch: string, fallback: { x: number; z: number }) => {
    for (let gz = 0; gz < layout.length; gz++) {
      const gx = layout[gz].indexOf(ch);
      if (gx >= 0) return { x: gx + 0.5, z: gz + 0.5 };
    }
    return fallback;
  };
  return [find('1', { x: 4.5, z: 4.5 }), find('2', { x: 5.5, z: 4.5 })];
}

/** Spawn tile centers for P1 / P2 (from the '1' / '2' markers). */
export function getSpawnPoints(level: LevelDefinition): [{ x: number; z: number }, { x: number; z: number }] {
  return getSpawnPointsFromLayout(level.layout);
}

/**
 * Safely swaps two tiles on a 7x10 layout.
 * Spawn tiles ('1' and '2') are locked and cannot be swapped; out-of-bounds or invalid
 * coordinates return a shallow clone of the original layout unchanged.
 */
export function swapLayoutTiles(layout: string[], ax: number, az: number, bx: number, bz: number): string[] {
  const clone = [...layout];
  if (clone.length !== 7 || clone.some((row) => row.length !== 10)) return clone;
  if (!Number.isInteger(ax) || !Number.isInteger(az) || !Number.isInteger(bx) || !Number.isInteger(bz)) {
    return clone;
  }
  if (ax < 0 || ax >= 10 || az < 0 || az >= 7 || bx < 0 || bx >= 10 || bz < 0 || bz >= 7) {
    return clone;
  }
  if (ax === bx && az === bz) return clone;

  const chA = clone[az][ax];
  const chB = clone[bz][bx];
  if (chA === '1' || chA === '2' || chB === '1' || chB === '2') {
    return clone;
  }

  const rows = clone.map((row) => row.split(''));
  rows[az][ax] = chB;
  rows[bz][bx] = chA;
  return rows.map((row) => row.join(''));
}

/**
 * Validates a custom 7x10 layout against a level's recipe requirements using BFS
 * to guarantee that both P1 and P2 can walk to every required station and crate.
 */
export function validateCustomLayout(
  layout: string[],
  level: LevelDefinition,
): { valid: boolean; reason?: string } {
  const width = 10;
  const height = 7;

  if (!Array.isArray(layout) || layout.length !== height) {
    return { valid: false, reason: 'Harita boyutu 7×10 olmalıdır!' };
  }

  let p1Pos: { gx: number; gz: number } | null = null;
  let p2Pos: { gx: number; gz: number } | null = null;

  for (let gz = 0; gz < height; gz++) {
    const row = layout[gz];
    if (typeof row !== 'string' || row.length !== width) {
      return { valid: false, reason: 'Harita boyutu 7×10 olmalıdır!' };
    }
    for (let gx = 0; gx < width; gx++) {
      const ch = row[gx];
      const def = LAYOUT_LEGEND[ch];
      if (!def) {
        return { valid: false, reason: 'Haritada geçersiz karo kodu var!' };
      }
      const isBorder = gx === 0 || gz === 0 || gx === width - 1 || gz === height - 1;
      if (isBorder && def.type === 'floor') {
        return { valid: false, reason: 'Dış duvarlarda boş zemin olamaz!' };
      }
      if (ch === '1') {
        if (p1Pos) return { valid: false, reason: 'Şef başlangıç noktası birden fazla olamaz!' };
        p1Pos = { gx, gz };
      } else if (ch === '2') {
        if (p2Pos) return { valid: false, reason: 'Şef başlangıç noktası birden fazla olamaz!' };
        p2Pos = { gx, gz };
      }
    }
  }

  if (!p1Pos || !p2Pos) {
    return { valid: false, reason: 'Şef başlangıç noktaları eksik!' };
  }

  const isFloor = (gx: number, gz: number): boolean => {
    if (gx < 0 || gz < 0 || gx >= width || gz >= height) return false;
    return LAYOUT_LEGEND[layout[gz][gx]]?.type === 'floor';
  };

  // BFS from P1 across walkable floor tiles
  const reach = new Set<string>();
  const queue: Array<{ gx: number; gz: number }> = [p1Pos];
  reach.add(`${p1Pos.gx},${p1Pos.gz}`);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const neighbors = [
      { gx: cur.gx + 1, gz: cur.gz },
      { gx: cur.gx - 1, gz: cur.gz },
      { gx: cur.gx, gz: cur.gz + 1 },
      { gx: cur.gx, gz: cur.gz - 1 },
    ];
    for (const n of neighbors) {
      const key = `${n.gx},${n.gz}`;
      if (reach.has(key) || !isFloor(n.gx, n.gz)) continue;
      reach.add(key);
      queue.push(n);
    }
  }

  if (!reach.has(`${p2Pos.gx},${p2Pos.gz}`)) {
    return { valid: false, reason: 'Şefler mutfakta birbirine ulaşamıyor!' };
  }

  const isAdjacentToReachableFloor = (gx: number, gz: number): boolean =>
    reach.has(`${gx + 1},${gz}`) ||
    reach.has(`${gx - 1},${gz}`) ||
    reach.has(`${gx},${gz + 1}`) ||
    reach.has(`${gx},${gz - 1}`);

  const allCodes = new Map<string, number>();
  const reachableCodes = new Map<string, number>();

  for (let gz = 0; gz < height; gz++) {
    for (let gx = 0; gx < width; gx++) {
      const ch = layout[gz][gx];
      allCodes.set(ch, (allCodes.get(ch) ?? 0) + 1);
      if (isAdjacentToReachableFloor(gx, gz)) {
        reachableCodes.set(ch, (reachableCodes.get(ch) ?? 0) + 1);
      } else if (FUNCTIONAL_CODES.has(ch)) {
        return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };
      }
    }
  }

  // Verify required stations & crates for this level's recipes
  const requiredExactOne = ['O', 'R', 'D', 'W', 'X'];
  for (const ch of requiredExactOne) {
    if ((allCodes.get(ch) ?? 0) !== 1) {
      return { valid: false, reason: 'Zorunlu mutfak istasyonları eksik!' };
    }
    if ((reachableCodes.get(ch) ?? 0) < 1) {
      return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };
    }
  }

  if ((reachableCodes.get('K') ?? 0) < 1) {
    return { valid: false, reason: 'Kesme tahtasına ulaşılamıyor!' };
  }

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

  if (needsStove && (reachableCodes.get('S') ?? 0) < 1) {
    return { valid: false, reason: 'Ocağa ulaşılamıyor!' };
  }

  const crateCode: Record<IngredientType, string> = {
    lettuce: 'L',
    tomato: 'T',
    meat: 'M',
    bun: 'B',
    cheese: 'C',
  };
  for (const ing of ingredients) {
    const code = crateCode[ing];
    if ((allCodes.get(code) ?? 0) < 1) {
      return { valid: false, reason: 'Seviye tarifleri için gereken malzeme kasası eksik!' };
    }
    if ((reachableCodes.get(code) ?? 0) < 1) {
      return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };
    }
  }

  return { valid: true };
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
