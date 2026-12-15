import type { ApplianceId, IngredientType, LevelDefinition, RecipeId, StationDirection, StationType } from '../types/game';
import { ingredientsForRecipe, recipeNeedsStove } from './recipes';

export const LAYOUT_WIDTH = 12;
export const LAYOUT_HEIGHT = 9;

/**
 * Compact map legend (9 rows x 12 columns, row index = gz, column index = gx):
 *   .  floor (kitchen)  ,  dining floor    #  counter         K  cutting board    S  stove
 *   W  sink (wash)      R  plate rack      D  dirty plate return (legacy)
 *   O  serving window (legacy)            X  trash
 *   U  dining table     E  entrance door   P  plant
 *   L  lettuce crate    T  tomato crate    M  meat crate       B  bun crate   C  cheese crate
 *   A  dough crate
 *   >  conveyor (+X)    v  conveyor (+Z)   <  conveyor (-X)   ^  conveyor (-Z)
 *   Z  auto-mixer       H  dishwasher      F  safety hob
 *   1  P1 spawn (floor) 2  P2 spawn (floor)
 */
export const LAYOUT_LEGEND: Record<string, { type: StationType; crate?: IngredientType; dir?: StationDirection }> = {
  '.': { type: 'floor' },
  '1': { type: 'floor' },
  '2': { type: 'floor' },
  ',': { type: 'dining_floor' },
  '#': { type: 'counter' },
  K: { type: 'cutting_board' },
  S: { type: 'stove' },
  F: { type: 'safety_hob' },
  Z: { type: 'mixer' },
  H: { type: 'dishwasher' },
  '>': { type: 'conveyor', dir: 0 },
  v: { type: 'conveyor', dir: 1 },
  '<': { type: 'conveyor', dir: 2 },
  '^': { type: 'conveyor', dir: 3 },
  W: { type: 'sink' },
  R: { type: 'plate_rack' },
  D: { type: 'plate_return' },
  O: { type: 'serving_window' },
  X: { type: 'trash' },
  U: { type: 'table' },
  E: { type: 'door' },
  P: { type: 'plant' },
  J: { type: 'booking_desk' },
  L: { type: 'crate', crate: 'lettuce' },
  T: { type: 'crate', crate: 'tomato' },
  M: { type: 'crate', crate: 'meat' },
  B: { type: 'crate', crate: 'bun' },
  C: { type: 'crate', crate: 'cheese' },
  A: { type: 'crate', crate: 'dough' },
};

export const APPLIANCE_CHAR_MAP: Record<ApplianceId, string> = {
  conveyor: '>',
  mixer: 'Z',
  dishwasher: 'H',
  safety_hob: 'F',
};

const CONVEYOR_ROTATION: Record<string, string> = {
  '>': 'v',
  v: '<',
  '<': '^',
  '^': '>',
};

export function getApplianceIdFromChar(ch: string): ApplianceId | null {
  switch (ch) {
    case '>':
    case 'v':
    case '<':
    case '^':
      return 'conveyor';
    case 'Z':
      return 'mixer';
    case 'H':
      return 'dishwasher';
    case 'F':
      return 'safety_hob';
    default:
      return null;
  }
}

/** Codes that chefs must be able to reach (adjacent to walkable floor). */
const FUNCTIONAL_CODES = new Set(['K', 'S', 'W', 'R', 'D', 'O', 'X', 'U', 'J', 'L', 'T', 'M', 'B', 'C', 'A']);

/** Codes that can never be moved by the layout editor. */
const LOCKED_CODES = new Set(['1', '2', 'E']);

const CRATE_CODE: Record<IngredientType, string> = {
  lettuce: 'L',
  tomato: 'T',
  meat: 'M',
  bun: 'B',
  cheese: 'C',
  dough: 'A',
  steak: 'M',
  steak_rare: 'M',
  steak_medium: 'M',
  steak_well: 'M',
  pie: 'A',
};

export function isWalkableType(type: StationType | undefined): boolean {
  return type === 'floor' || type === 'dining_floor';
}

export const LEVELS: LevelDefinition[] = [
  {
    id: 1,
    name: 'Küçük Bistro',
    subtitle: 'Salata ve ızgara biftekle ilk servis',
    theme: 'bistro',
    dayDuration: 125,
    allowedRecipes: ['salad', 'steak'],
    starThresholds: [120, 220, 340],
    layout: [
      'P,,,,E,,,,,P',
      ',,,U,,,,U,,,',
      ',,,,,,,,,,,,',
      '#####..#####',
      'K..........S',
      'K..........S',
      '#..#1..2#..X',
      '#..........#',
      '#LTM##WR####',
    ],
  },
  {
    id: 2,
    name: 'Çorba Köşesi',
    subtitle: 'Tencereyi kaynat, masaları bekletme',
    theme: 'terracotta',
    dayDuration: 140,
    allowedRecipes: ['salad', 'soup'],
    starThresholds: [150, 260, 390],
    layout: [
      'P,,,,E,,,,,P',
      ',,U,,,U,,,U,',
      ',,,,,,,,,,,,',
      '#####..#####',
      '#..........S',
      'K....##....S',
      'K..1....2..X',
      '#..........#',
      '#LT##W#R####',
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
      'P,,,,E,,,,,P',
      ',U,,,,U,,,U,',
      ',,,,,,,,,,,,',
      '#####..#####',
      'K..........#',
      'K..#....#..S',
      '#..#1..2#..S',
      '#..........X',
      '#BMLCT#WR###',
    ],
  },
  {
    id: 4,
    name: 'İtalyan Pizzacısı',
    subtitle: 'Odun ateşi pizza ve biftek',
    theme: 'sage',
    dayDuration: 155,
    allowedRecipes: ['pizza', 'steak'],
    starThresholds: [220, 370, 540],
    layout: [
      'P,,,,E,,,,,P',
      ',,U,,,,U,,U,',
      ',,,,,,,,,,,,',
      '#####..#####',
      'K..........S',
      'K...#..#...S',
      'Z...1..2...X',
      '#..........#',
      '#ATCM##WR###',
    ],
  },
  {
    id: 5,
    name: 'Şefin Büyük Salonu',
    subtitle: 'Tüm menü, dolu salon',
    theme: 'royal',
    dayDuration: 170,
    allowedRecipes: ['salad', 'burger', 'soup', 'cheeseburger', 'steak', 'pizza'],
    starThresholds: [280, 460, 680],
    layout: [
      'P,,,,E,,,,,P',
      ',U,,U,,U,,U,',
      ',,,,,,,,,,,,',
      '#####..#####',
      'K..........S',
      'K..#....#..S',
      '#..#1..2#..X',
      '#..........F',
      '#LTMBCA#WRH#',
    ],
  },
];

export function getLevel(id: number): LevelDefinition {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

/** Extracts spawn tile centers for P1 ('1') and P2 ('2') from any layout array. */
export function getSpawnPointsFromLayout(layout: string[]): [{ x: number; z: number }, { x: number; z: number }] {
  const find = (ch: string, fallback: { x: number; z: number }) => {
    for (let gz = 0; gz < layout.length; gz++) {
      const gx = layout[gz].indexOf(ch);
      if (gx >= 0) return { x: gx + 0.5, z: gz + 0.5 };
    }
    return fallback;
  };
  return [find('1', { x: 4.5, z: 6.5 }), find('2', { x: 7.5, z: 6.5 })];
}

/** Spawn tile centers for P1 / P2 (from the '1' / '2' markers). */
export function getSpawnPoints(level: LevelDefinition): [{ x: number; z: number }, { x: number; z: number }] {
  return getSpawnPointsFromLayout(level.layout);
}

function hasLayoutShape(layout: unknown): layout is string[] {
  return (
    Array.isArray(layout) &&
    layout.length === LAYOUT_HEIGHT &&
    layout.every((row) => typeof row === 'string' && row.length === LAYOUT_WIDTH)
  );
}

/**
 * Safely swaps two tiles on a 12x9 layout.
 * Spawn tiles ('1' and '2') and the entrance door ('E') are locked; out-of-bounds or invalid
 * coordinates return a shallow clone of the original layout unchanged.
 */
export function swapLayoutTiles(layout: string[], ax: number, az: number, bx: number, bz: number): string[] {
  const clone = [...layout];
  if (!hasLayoutShape(clone)) return clone;
  if (!Number.isInteger(ax) || !Number.isInteger(az) || !Number.isInteger(bx) || !Number.isInteger(bz)) {
    return clone;
  }
  const inBounds = (x: number, z: number) => x >= 0 && x < LAYOUT_WIDTH && z >= 0 && z < LAYOUT_HEIGHT;
  if (!inBounds(ax, az) || !inBounds(bx, bz)) return clone;
  if (ax === bx && az === bz) return clone;

  const chA = clone[az][ax];
  const chB = clone[bz][bx];
  if (LOCKED_CODES.has(chA) || LOCKED_CODES.has(chB)) return clone;

  const rows = clone.map((row) => row.split(''));
  rows[az][ax] = chB;
  rows[bz][bx] = chA;
  return rows.map((row) => row.join(''));
}

function isValidCoord(gx: number, gz: number): boolean {
  return Number.isInteger(gx) && Number.isInteger(gz) && gx >= 0 && gx < LAYOUT_WIDTH && gz >= 0 && gz < LAYOUT_HEIGHT;
}

/** Places an appliance onto a plain '#' counter tile; returns null if invalid or tile is not '#'. */
export function placeApplianceOnLayout(
  layout: string[],
  gx: number,
  gz: number,
  appliance: ApplianceId,
): string[] | null {
  if (!hasLayoutShape(layout) || !isValidCoord(gx, gz)) return null;
  if (layout[gz][gx] !== '#') return null;
  const rows = layout.map((row) => row.split(''));
  rows[gz][gx] = APPLIANCE_CHAR_MAP[appliance];
  return rows.map((row) => row.join(''));
}

/** Rotates a conveyor tile clockwise ('>' -> 'v' -> '<' -> '^' -> '>'); returns null if tile is not a conveyor. */
export function rotateConveyorOnLayout(layout: string[], gx: number, gz: number): string[] | null {
  if (!hasLayoutShape(layout) || !isValidCoord(gx, gz)) return null;
  const next = CONVEYOR_ROTATION[layout[gz][gx]];
  if (!next) return null;
  const rows = layout.map((row) => row.split(''));
  rows[gz][gx] = next;
  return rows.map((row) => row.join(''));
}

/** Removes an appliance tile ('>', 'v', '<', '^', 'Z', 'H', 'F') back into a '#' counter; returns null otherwise. */
export function removeApplianceFromLayout(
  layout: string[],
  gx: number,
  gz: number,
): { layout: string[]; removed: ApplianceId } | null {
  if (!hasLayoutShape(layout) || !isValidCoord(gx, gz)) return null;
  const removed = getApplianceIdFromChar(layout[gz][gx]);
  if (!removed) return null;
  const rows = layout.map((row) => row.split(''));
  rows[gz][gx] = '#';
  return { layout: rows.map((row) => row.join('')), removed };
}

interface LayoutAnalysis {
  allCodes: Map<string, number>;
  reachableCodes: Map<string, number>;
  unreachableFunctional: boolean;
  p2Reachable: boolean;
}

function analyzeLayout(layout: string[], p1: { gx: number; gz: number }, p2: { gx: number; gz: number }): LayoutAnalysis {
  const h = layout.length;
  const w = layout[0]?.length ?? 0;
  const walkable = (gx: number, gz: number): boolean => {
    if (gx < 0 || gz < 0 || gx >= w || gz >= h) return false;
    return isWalkableType(LAYOUT_LEGEND[layout[gz][gx]]?.type);
  };
  const reach = new Set<string>();
  const queue: Array<{ gx: number; gz: number }> = [];
  if (walkable(p1.gx, p1.gz)) {
    queue.push(p1);
    reach.add(`${p1.gx},${p1.gz}`);
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const n of [
      { gx: cur.gx + 1, gz: cur.gz },
      { gx: cur.gx - 1, gz: cur.gz },
      { gx: cur.gx, gz: cur.gz + 1 },
      { gx: cur.gx, gz: cur.gz - 1 },
    ]) {
      const key = `${n.gx},${n.gz}`;
      if (reach.has(key) || !walkable(n.gx, n.gz)) continue;
      reach.add(key);
      queue.push(n);
    }
  }
  const adj = (gx: number, gz: number) =>
    reach.has(`${gx + 1},${gz}`) || reach.has(`${gx - 1},${gz}`) || reach.has(`${gx},${gz + 1}`) || reach.has(`${gx},${gz - 1}`);

  const allCodes = new Map<string, number>();
  const reachableCodes = new Map<string, number>();
  let unreachableFunctional = false;
  for (let gz = 0; gz < h; gz++) {
    for (let gx = 0; gx < w; gx++) {
      const ch = layout[gz][gx];
      allCodes.set(ch, (allCodes.get(ch) ?? 0) + 1);
      if (adj(gx, gz)) reachableCodes.set(ch, (reachableCodes.get(ch) ?? 0) + 1);
      else if (FUNCTIONAL_CODES.has(ch)) unreachableFunctional = true;
    }
  }
  return { allCodes, reachableCodes, unreachableFunctional, p2Reachable: reach.has(`${p2.gx},${p2.gz}`) };
}

/** True if every table has an open dining_floor tile on its north side for the customer seat. */
function tablesHaveSeats(layout: string[]): boolean {
  for (let gz = 0; gz < layout.length; gz++) {
    for (let gx = 0; gx < layout[gz].length; gx++) {
      if (layout[gz][gx] !== 'U') continue;
      if (gz === 0) return false;
      const north = LAYOUT_LEGEND[layout[gz - 1][gx]]?.type;
      if (north !== 'dining_floor') return false;
    }
  }
  return true;
}

function levelRequirements(level: LevelDefinition): { crates: Set<IngredientType>; needsStove: boolean } {
  const crates = new Set<IngredientType>();
  let needsStove = false;
  for (const id of level.allowedRecipes as RecipeId[]) {
    if (recipeNeedsStove(id)) needsStove = true;
    for (const ing of ingredientsForRecipe(id)) crates.add(ing);
  }
  return { crates, needsStove };
}

/**
 * Validates a custom 12x9 layout against a level's recipe requirements using BFS
 * to guarantee that both P1 and P2 can walk (kitchen + dining floor) to every required
 * station, crate, and at least one dining table.
 */
export function validateCustomLayout(
  layout: string[],
  level: LevelDefinition,
): { valid: boolean; reason?: string } {
  const sizeReason = 'Harita boyutu 12×9 olmalıdır!';
  if (!hasLayoutShape(layout)) return { valid: false, reason: sizeReason };

  let p1Pos: { gx: number; gz: number } | null = null;
  let p2Pos: { gx: number; gz: number } | null = null;

  for (let gz = 0; gz < LAYOUT_HEIGHT; gz++) {
    const row = layout[gz];
    for (let gx = 0; gx < LAYOUT_WIDTH; gx++) {
      const ch = row[gx];
      const def = LAYOUT_LEGEND[ch];
      if (!def) return { valid: false, reason: 'Haritada geçersiz karo kodu var!' };
      const isBorder = gx === 0 || gz === 0 || gx === LAYOUT_WIDTH - 1 || gz === LAYOUT_HEIGHT - 1;
      if (isBorder && def.type === 'floor') {
        return { valid: false, reason: 'Dış duvarlarda boş mutfak zemini olamaz!' };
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

  if (!p1Pos || !p2Pos) return { valid: false, reason: 'Şef başlangıç noktaları eksik!' };

  const a = analyzeLayout(layout, p1Pos, p2Pos);
  if (!a.p2Reachable) return { valid: false, reason: 'Şefler birbirine ulaşamıyor!' };
  if (a.unreachableFunctional) return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };

  if ((a.allCodes.get('E') ?? 0) !== 1) return { valid: false, reason: 'Restoranın tek bir giriş kapısı olmalı!' };

  for (const ch of ['R', 'X']) {
    if ((a.allCodes.get(ch) ?? 0) !== 1) return { valid: false, reason: 'Zorunlu mutfak istasyonları eksik!' };
    if ((a.reachableCodes.get(ch) ?? 0) < 1) return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };
  }
  const washAll = (a.allCodes.get('W') ?? 0) + (a.allCodes.get('H') ?? 0);
  const washReachable = (a.reachableCodes.get('W') ?? 0) + (a.reachableCodes.get('H') ?? 0);
  if (washAll < 1) return { valid: false, reason: 'Zorunlu mutfak istasyonları eksik!' };
  if (washReachable < 1) return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };

  for (const ch of ['O', 'D']) {
    if ((a.allCodes.get(ch) ?? 0) > 1) return { valid: false, reason: 'Zorunlu mutfak istasyonları eksik!' };
  }

  if ((a.reachableCodes.get('U') ?? 0) < 1) return { valid: false, reason: 'Müşteri masasına ulaşılamıyor!' };
  if (!tablesHaveSeats(layout)) return { valid: false, reason: 'Masaların kuzeyinde müşteri sandalyesi için yer olmalı!' };

  if ((a.reachableCodes.get('K') ?? 0) + (a.reachableCodes.get('Z') ?? 0) < 1) {
    return { valid: false, reason: 'Kesme tahtasına ulaşılamıyor!' };
  }

  const req = levelRequirements(level);
  if (req.needsStove && (a.reachableCodes.get('S') ?? 0) + (a.reachableCodes.get('F') ?? 0) < 1) {
    return { valid: false, reason: 'Ocağa ulaşılamıyor!' };
  }

  for (const ing of req.crates) {
    const code = CRATE_CODE[ing];
    if ((a.allCodes.get(code) ?? 0) < 1) {
      return { valid: false, reason: 'Seviye tarifleri için gereken malzeme kasası eksik!' };
    }
    if ((a.reachableCodes.get(code) ?? 0) < 1) return { valid: false, reason: 'Bazı istasyonlara şefler ulaşamıyor!' };
  }

  return { valid: true };
}

/** Returns a list of problems with a built-in level (empty = valid). Used by tests and dev tooling. */
export function validateLevel(level: LevelDefinition, width = LAYOUT_WIDTH, height = LAYOUT_HEIGHT): string[] {
  const errors: string[] = [];
  const L = level.layout;
  if (L.length !== height) errors.push(`expected ${height} rows, got ${L.length}`);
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
  if (errors.length) return errors;

  const spawns = getSpawnPoints(level).map((p) => ({ gx: Math.floor(p.x), gz: Math.floor(p.z) }));
  for (const s of spawns) {
    if (LAYOUT_LEGEND[L[s.gz]?.[s.gx]]?.type !== 'floor') errors.push(`spawn ${s.gx},${s.gz} not floor`);
  }
  const a = analyzeLayout(L, spawns[0], spawns[1]);
  if (!a.p2Reachable) errors.push('P2 spawn unreachable');
  if (a.unreachableFunctional) errors.push('some functional tile is unreachable');

  const need = (ch: string, label: string, exact?: number, min = 1) => {
    if ((a.reachableCodes.get(ch) ?? 0) < min) errors.push(`expected >= ${min} reachable ${label}`);
    if (exact !== undefined && (a.allCodes.get(ch) ?? 0) !== exact) {
      errors.push(`expected ${exact} ${label}, got ${a.allCodes.get(ch) ?? 0}`);
    }
  };
  need('R', 'plate rack', 1);
  need('W', 'sink', 1);
  need('X', 'trash', 1);
  need('K', 'cutting board', 2, 2);
  need('S', 'stove', 2, 2);
  need('U', 'table');
  if ((a.allCodes.get('E') ?? 0) !== 1) errors.push('expected exactly 1 door');
  if (!tablesHaveSeats(L)) errors.push('table without a north seat');

  const req = levelRequirements(level);
  for (const ing of req.crates) need(CRATE_CODE[ing], `${ing} crate`);
  return errors;
}
