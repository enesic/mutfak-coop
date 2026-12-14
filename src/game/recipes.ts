import type {
  IngredientItem,
  IngredientType,
  ItemState,
  PlateIngredient,
  PlateItem,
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
};

export const RECIPE_IDS: RecipeId[] = ['salad', 'burger'];

/** The only prep state in which each ingredient may be put on a plate. */
export const PLATE_READY_PREP: Record<IngredientType, PrepState> = {
  bun: 'raw',
  lettuce: 'chopped',
  tomato: 'chopped',
  meat: 'cooked',
};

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

function isRecipeIngredient(ing: PlateIngredient): boolean {
  return RECIPE_IDS.some((id) =>
    RECIPES[id].ingredients.some((r) => r.ingredient === ing.ingredient && r.prep === ing.prep),
  );
}

export function canAddIngredientToPlate(plate: PlateItem, item: IngredientItem): boolean {
  if (plate.kind !== 'plate' || item.kind !== 'ingredient') return false;
  if (plate.dirty) return false;
  if (item.prep === 'burnt') return false;
  if (PLATE_READY_PREP[item.ingredient] !== item.prep) return false;
  if (!isRecipeIngredient(item)) return false;
  if (plate.contents.some((c) => c.ingredient === item.ingredient)) return false;
  return true;
}

/** Adds the ingredient to the plate (mutates) and refreshes `matchedRecipeId`. Returns false if not allowed. */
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
    (item.ingredient === 'lettuce' || item.ingredient === 'tomato' || item.ingredient === 'meat')
  );
}

export function canCook(item: ItemState | null | undefined): boolean {
  return !!item && item.kind === 'ingredient' && item.ingredient === 'meat' && item.prep === 'chopped';
}
