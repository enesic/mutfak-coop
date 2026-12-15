import type {
  IngredientItem,
  IngredientType,
  ItemState,
  PlateIngredient,
  PlateItem,
  PotItem,
  PrepState,
  RecipeDefinition,
  RecipeId,
} from '../types/game';

export const RECIPES: Record<RecipeId, RecipeDefinition> = {
  salad: {
    id: 'salad',
    name: 'Taze Salata',
    ingredients: [
      { ingredient: 'lettuce', prep: 'chopped' },
      { ingredient: 'tomato', prep: 'chopped' },
    ],
    reward: 40,
    timeLimit: 55,
  },
  burger: {
    id: 'burger',
    name: 'Klasik Burger',
    ingredients: [
      { ingredient: 'bun', prep: 'raw' },
      { ingredient: 'meat', prep: 'cooked' },
      { ingredient: 'lettuce', prep: 'chopped' },
    ],
    reward: 65,
    timeLimit: 70,
  },
  soup: {
    id: 'soup',
    name: 'Domates Çorbası',
    ingredients: [{ ingredient: 'tomato', prep: 'cooked' }],
    reward: 60,
    timeLimit: 68,
    usesPot: true,
  },
  cheeseburger: {
    id: 'cheeseburger',
    name: 'Peynirli Burger',
    ingredients: [
      { ingredient: 'bun', prep: 'raw' },
      { ingredient: 'meat', prep: 'cooked' },
      { ingredient: 'cheese', prep: 'chopped' },
      { ingredient: 'tomato', prep: 'chopped' },
    ],
    reward: 85,
    timeLimit: 80,
  },
  steak: {
    id: 'steak',
    name: 'Izgara Biftek',
    ingredients: [{ ingredient: 'steak', prep: 'cooked' }],
    reward: 55,
    timeLimit: 60,
  },
  steak_rare: {
    id: 'steak_rare',
    name: 'Az Pişmiş Biftek',
    ingredients: [{ ingredient: 'steak_rare', prep: 'cooked' }],
    reward: 55,
    timeLimit: 60,
  },
  steak_medium: {
    id: 'steak_medium',
    name: 'Orta Pişmiş Biftek',
    ingredients: [{ ingredient: 'steak_medium', prep: 'cooked' }],
    reward: 60,
    timeLimit: 65,
  },
  steak_well: {
    id: 'steak_well',
    name: 'İyi Pişmiş Biftek',
    ingredients: [{ ingredient: 'steak_well', prep: 'cooked' }],
    reward: 65,
    timeLimit: 70,
  },
  pizza: {
    id: 'pizza',
    name: 'Odun Ateşi Pizza',
    ingredients: [
      { ingredient: 'dough', prep: 'cooked' },
      { ingredient: 'tomato', prep: 'chopped' },
      { ingredient: 'cheese', prep: 'chopped' },
    ],
    reward: 80,
    timeLimit: 75,
  },
  pie: {
    id: 'pie',
    name: 'Etli Turta',
    ingredients: [{ ingredient: 'pie', prep: 'cooked' }],
    reward: 75,
    timeLimit: 72,
  },
};

export const RECIPE_IDS: RecipeId[] = [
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
];

/** The prep state in which each ingredient may be put on a plate by hand. */
export const PLATE_READY_PREP: Record<IngredientType, PrepState> = {
  bun: 'raw',
  lettuce: 'chopped',
  tomato: 'chopped',
  meat: 'cooked',
  cheese: 'chopped',
  dough: 'cooked',
  steak: 'cooked',
  steak_rare: 'cooked',
  steak_medium: 'cooked',
  steak_well: 'cooked',
  pie: 'cooked',
};

/**
 * Crate a plated ingredient originally comes from. Steak is grilled from a raw meat
 * crate item; meat pie combines dough + meat crates; everything else comes from its own crate.
 */
export const CRATE_SOURCE: Record<IngredientType, IngredientType> = {
  lettuce: 'lettuce',
  tomato: 'tomato',
  meat: 'meat',
  bun: 'bun',
  cheese: 'cheese',
  dough: 'dough',
  steak: 'meat',
  steak_rare: 'meat',
  steak_medium: 'meat',
  steak_well: 'meat',
  pie: 'dough',
};

export const POT_CAPACITY = 3;

/** Ingredients (crates) needed to cook a recipe (steak -> meat crate; pie -> dough + meat crates). */
export function ingredientsForRecipe(id: RecipeId): IngredientType[] {
  if (id === 'pie') return ['dough', 'meat'];
  return [...new Set(RECIPES[id].ingredients.map((i) => CRATE_SOURCE[i.ingredient]))];
}

/** True if a plated recipe satisfies a customer/ticket order (legacy `steak` accepts any steak doneness). */
export function recipeSatisfiesOrder(served: RecipeId | undefined, wanted: RecipeId): boolean {
  if (!served) return false;
  if (served === wanted) return true;
  if (wanted === 'steak' && (served === 'steak_rare' || served === 'steak_medium' || served === 'steak_well')) {
    return true;
  }
  return false;
}

/** True if the recipe needs a stove (anything cooked, or the soup pot). */
export function recipeNeedsStove(id: RecipeId): boolean {
  const r = RECIPES[id];
  return !!r.usesPot || r.ingredients.some((i) => i.prep === 'cooked');
}

/** Returns the recipe whose ingredient set exactly equals `contents` (order independent). */
export function matchRecipe(contents: PlateIngredient[]): RecipeId | undefined {
  for (const id of RECIPE_IDS) {
    const recipe = RECIPES[id];
    if (recipe.ingredients.length !== contents.length) continue;
    const allPresent = recipe.ingredients.every((req) =>
      contents.some((c) => c.ingredient === req.ingredient && c.prep === req.prep),
    );
    if (allPresent) return id;
  }
  return undefined;
}

/** True if every entry of `contents` is part of at least one hand-assembled recipe. */
function fitsSomeRecipe(contents: PlateIngredient[]): boolean {
  return RECIPE_IDS.some((id) => {
    const r = RECIPES[id];
    if (r.usesPot) return false;
    return contents.every((c) => r.ingredients.some((x) => x.ingredient === c.ingredient && x.prep === c.prep));
  });
}

/**
 * Clean plates only, no burnt items, no duplicate ingredient types, only plate-ready prep
 * (bun raw, lettuce/tomato/cheese chopped, meat cooked), and the result must still be on
 * the way to some recipe (prevents unfinishable junk plates).
 */
export function canAddIngredientToPlate(plate: PlateItem, item: IngredientItem): boolean {
  if (plate.kind !== 'plate' || item.kind !== 'ingredient') return false;
  if (plate.dirty) return false;
  if (item.prep === 'burnt') return false;
  if (PLATE_READY_PREP[item.ingredient] !== item.prep) return false;
  if (plate.contents.some((c) => c.ingredient === item.ingredient)) return false;
  if (plate.matchedRecipeId && RECIPES[plate.matchedRecipeId].usesPot) return false;
  return fitsSomeRecipe([...plate.contents, { ingredient: item.ingredient, prep: item.prep }]);
}

/** Adds the ingredient to the plate (mutates) and refreshes `matchedRecipeId`. */
export function addIngredientToPlate(plate: PlateItem, item: IngredientItem): boolean {
  if (!canAddIngredientToPlate(plate, item)) return false;
  plate.contents.push({ ingredient: item.ingredient, prep: item.prep });
  plate.matchedRecipeId = matchRecipe(plate.contents);
  return true;
}

export function canChop(item: ItemState | null | undefined): boolean {
  return (
    !!item &&
    item.kind === 'ingredient' &&
    item.prep === 'raw' &&
    (item.ingredient === 'lettuce' ||
      item.ingredient === 'tomato' ||
      item.ingredient === 'meat' ||
      item.ingredient === 'cheese' ||
      item.ingredient === 'dough')
  );
}

/**
 * PlateUp! multi-stage steak progression:
 * - meat:raw          -> steak_rare:cooked
 * - steak_rare:cooked -> steak_medium:cooked
 * - steak_medium:cooked -> steak_well:cooked
 */
export function getNextSteakStage(item: IngredientItem): IngredientItem | null {
  if (item.kind !== 'ingredient') return null;
  if (item.ingredient === 'meat' && item.prep === 'raw') {
    return { kind: 'ingredient', ingredient: 'steak_rare', prep: 'cooked' };
  }
  if (item.ingredient === 'steak_rare' && item.prep === 'cooked') {
    return { kind: 'ingredient', ingredient: 'steak_medium', prep: 'cooked' };
  }
  if (item.ingredient === 'steak_medium' && item.prep === 'cooked') {
    return { kind: 'ingredient', ingredient: 'steak_well', prep: 'cooked' };
  }
  return null;
}

/** True when `a` and `b` are `dough:chopped` + `meat:chopped` (in either order) to form a raw Meat Pie. */
export function canCombineForPie(a: ItemState | null | undefined, b: ItemState | null | undefined): boolean {
  if (!a || !b || a.kind !== 'ingredient' || b.kind !== 'ingredient') return false;
  if (a.prep !== 'chopped' || b.prep !== 'chopped') return false;
  return (
    (a.ingredient === 'dough' && b.ingredient === 'meat') ||
    (a.ingredient === 'meat' && b.ingredient === 'dough')
  );
}

/**
 * Ingredients that cook on a bare stove:
 * - meat:chopped        -> meat:cooked (burger patty)
 * - meat:raw            -> steak_rare:cooked -> steak_medium:cooked -> steak_well:cooked
 * - dough:chopped       -> dough:cooked (pizza base)
 * - pie:raw             -> pie:cooked (baked meat pie)
 */
export function canCook(item: ItemState | null | undefined): boolean {
  if (!item || item.kind !== 'ingredient') return false;
  if (getNextSteakStage(item) !== null) return true;
  if (item.ingredient === 'meat') return item.prep === 'chopped';
  if (item.ingredient === 'dough') return item.prep === 'chopped';
  if (item.ingredient === 'pie') return item.prep === 'raw';
  return false;
}

/** The ingredient a stove produces from `item` once the current cooking stage completes (pure). */
export function cookResult(item: IngredientItem): IngredientItem {
  const nextSteak = getNextSteakStage(item);
  if (nextSteak) return nextSteak;
  return { kind: 'ingredient', ingredient: item.ingredient, prep: 'cooked' };
}

/** Cooked stove items that keep burning while left on a regular stove. */
export function isCookedStoveItem(item: ItemState | null | undefined): boolean {
  return (
    !!item &&
    item.kind === 'ingredient' &&
    item.prep === 'cooked' &&
    (item.ingredient === 'meat' ||
      item.ingredient === 'steak' ||
      item.ingredient === 'steak_rare' ||
      item.ingredient === 'steak_medium' ||
      item.ingredient === 'steak_well' ||
      item.ingredient === 'dough' ||
      item.ingredient === 'pie')
  );
}

// ---------------------------------------------------------------------------
// Pot (tomato soup)
// ---------------------------------------------------------------------------
export function createPot(): PotItem {
  return { kind: 'pot', ingredient: 'tomato', count: 0, maxCount: POT_CAPACITY, prep: 'raw' };
}

export function canAddToPot(pot: PotItem, item: ItemState | null | undefined): boolean {
  return (
    pot.kind === 'pot' &&
    pot.prep === 'raw' &&
    pot.count < pot.maxCount &&
    !!item &&
    item.kind === 'ingredient' &&
    item.ingredient === 'tomato' &&
    item.prep === 'chopped'
  );
}

export function addToPot(pot: PotItem, item: ItemState): boolean {
  if (!canAddToPot(pot, item)) return false;
  pot.count += 1;
  return true;
}

export function canCookPot(pot: PotItem | null | undefined): boolean {
  return !!pot && pot.kind === 'pot' && pot.prep === 'raw' && pot.count >= pot.maxCount;
}

export function canPourPotToPlate(pot: PotItem, plate: PlateItem): boolean {
  return (
    pot.kind === 'pot' &&
    pot.prep === 'cooked' &&
    pot.count >= pot.maxCount &&
    plate.kind === 'plate' &&
    !plate.dirty &&
    plate.contents.length === 0
  );
}

/** Fills the plate with soup and resets the pot to empty. */
export function pourPotToPlate(pot: PotItem, plate: PlateItem): boolean {
  if (!canPourPotToPlate(pot, plate)) return false;
  plate.contents = [{ ingredient: 'tomato', prep: 'cooked' }];
  plate.matchedRecipeId = 'soup';
  pot.count = 0;
  pot.prep = 'raw';
  return true;
}

/** Empties a pot (trash). The pot itself is kept. */
export function emptyPot(pot: PotItem): void {
  pot.count = 0;
  pot.prep = 'raw';
}
