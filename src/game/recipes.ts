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
};

export const RECIPE_IDS: RecipeId[] = ['salad', 'burger', 'soup', 'cheeseburger', 'steak', 'pizza'];

/** The prep state in which each ingredient may be put on a plate by hand. */
export const PLATE_READY_PREP: Record<IngredientType, PrepState> = {
  bun: 'raw',
  lettuce: 'chopped',
  tomato: 'chopped',
  meat: 'cooked',
  cheese: 'chopped',
  dough: 'cooked',
  steak: 'cooked',
};

/**
 * Crate a plated ingredient originally comes from. Steak is grilled from a raw meat
 * crate item, everything else comes from its own crate.
 */
export const CRATE_SOURCE: Record<IngredientType, IngredientType> = {
  lettuce: 'lettuce',
  tomato: 'tomato',
  meat: 'meat',
  bun: 'bun',
  cheese: 'cheese',
  dough: 'dough',
  steak: 'meat',
};

export const POT_CAPACITY = 3;

/** Ingredients (crates) needed to cook a recipe (steak -> meat crate). */
export function ingredientsForRecipe(id: RecipeId): IngredientType[] {
  return [...new Set(RECIPES[id].ingredients.map((i) => CRATE_SOURCE[i.ingredient]))];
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
 * Ingredients that cook on a bare stove:
 * - meat:chopped  -> meat:cooked  (burger patty)
 * - meat:raw      -> steak:cooked (grilled steak)
 * - dough:chopped -> dough:cooked (pizza base)
 */
export function canCook(item: ItemState | null | undefined): boolean {
  if (!item || item.kind !== 'ingredient') return false;
  if (item.ingredient === 'meat') return item.prep === 'chopped' || item.prep === 'raw';
  if (item.ingredient === 'dough') return item.prep === 'chopped';
  return false;
}

/** The ingredient a stove produces from `item` once cooking completes (pure). */
export function cookResult(item: IngredientItem): IngredientItem {
  if (item.ingredient === 'meat' && item.prep === 'raw') return { kind: 'ingredient', ingredient: 'steak', prep: 'cooked' };
  return { kind: 'ingredient', ingredient: item.ingredient, prep: 'cooked' };
}

/** Cooked stove items that keep burning while left on a stove. */
export function isCookedStoveItem(item: ItemState | null | undefined): boolean {
  return (
    !!item &&
    item.kind === 'ingredient' &&
    item.prep === 'cooked' &&
    (item.ingredient === 'meat' || item.ingredient === 'steak' || item.ingredient === 'dough')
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
