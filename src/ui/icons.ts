import type { ActionContext, IngredientType, PrepState, RecipeId } from '../types/game';

const O = '#3a2a1d';

function svg(inner: string, vb = '0 0 48 48'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="100%" height="100%" aria-hidden="true" focusable="false" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
}

const LETTUCE = (chopped: boolean): string =>
  chopped
    ? `<g stroke="${O}" stroke-width="2.5"><path d="M8 28c-2-8 6-14 12-10 2-6 12-6 14 0 7-2 10 6 6 12-2 6-10 8-16 6-6 2-14 0-16-8z" fill="#7ed957"/><path d="M14 26l6-6M24 30l8-8M20 34l4-4" fill="none" stroke="#3c8f2c"/></g>`
    : `<g stroke="${O}" stroke-width="2.5"><path d="M24 6c10 0 18 8 16 20-2 10-8 16-16 16S10 36 8 26C6 14 14 6 24 6z" fill="#8fe062"/><path d="M24 10c-6 4-8 14-2 30M24 10c6 4 8 14 2 30M24 14v26" fill="none" stroke="#3c8f2c"/></g>`;

const TOMATO = (chopped: boolean): string =>
  chopped
    ? `<g stroke="${O}" stroke-width="2.5"><circle cx="24" cy="26" r="16" fill="#ff5a4a"/><circle cx="24" cy="26" r="10" fill="#ff8d7d" stroke="none"/><path d="M24 26v-9M24 26l8 5M24 26l-8 5" stroke="#ffe3a8" stroke-width="3" fill="none"/></g>`
    : `<g stroke="${O}" stroke-width="2.5"><circle cx="24" cy="27" r="16" fill="#ff4b3a"/><path d="M24 11l-5 4 5-1 5 1zM24 9v6" fill="#4cae3a" stroke="${O}"/><ellipse cx="18" cy="22" rx="3" ry="2" fill="#ffb3a8" stroke="none"/></g>`;

const MEAT = (prep: PrepState): string => {
  const fill = prep === 'burnt' ? '#2b2320' : prep === 'cooked' ? '#8a4a2b' : '#e0716f';
  const hi = prep === 'burnt' ? '#4a3d38' : prep === 'cooked' ? '#b0683f' : '#f6a3a0';
  const grill = prep === 'cooked' || prep === 'burnt' ? `<path d="M14 20l8 10M22 16l10 12M30 16l6 8" stroke="${O}" stroke-width="2.5" fill="none" opacity=".6"/>` : '';
  return `<g stroke="${O}" stroke-width="2.5"><ellipse cx="24" cy="26" rx="18" ry="13" fill="${fill}"/><ellipse cx="20" cy="22" rx="9" ry="5" fill="${hi}" stroke="none"/>${grill}</g>`;
};

const BUN = (): string =>
  `<g stroke="${O}" stroke-width="2.5"><path d="M6 24C6 12 14 6 24 6s18 6 18 18z" fill="#f2a93b"/><rect x="6" y="28" width="36" height="9" rx="4.5" fill="#f7c76c"/><path d="M6 24h36v2H6z" fill="#e4912a"/><g fill="#fff3cf" stroke="none"><ellipse cx="17" cy="14" rx="2" ry="1.2"/><ellipse cx="26" cy="11" rx="2" ry="1.2"/><ellipse cx="32" cy="17" rx="2" ry="1.2"/></g></g>`;

export function getIngredientIcon(type: IngredientType, prep: PrepState = 'raw'): string {
  const chopped = prep === 'chopped';
  switch (type) {
    case 'lettuce':
      return svg(LETTUCE(chopped));
    case 'tomato':
      return svg(TOMATO(chopped));
    case 'meat':
      return svg(MEAT(prep));
    case 'bun':
      return svg(BUN());
  }
}

const PLATE = (dirty: boolean): string =>
  `<g stroke="${O}" stroke-width="2.5"><ellipse cx="24" cy="27" rx="21" ry="14" fill="#ffffff"/><ellipse cx="24" cy="26" rx="13" ry="8" fill="#eef1f5"/>${
    dirty ? `<path d="M14 24c4-4 8 2 12-2s8 2 8 4-6 6-12 4-10 0-8-4z" fill="#8a6b3f" stroke="none" opacity=".85"/><circle cx="36" cy="14" r="2" fill="#8a6b3f" stroke="none"/>` : ''
  }</g>`;

const SALAD = `${PLATE(false)}<g stroke="${O}" stroke-width="2"><path d="M12 26c-1-6 5-10 9-7 2-5 10-4 11 1 5-1 7 5 3 8-3 3-8 3-12 2-4 2-10 1-11-4z" fill="#7ed957"/><circle cx="27" cy="25" r="4.5" fill="#ff5a4a"/><circle cx="18" cy="27" r="3.5" fill="#ff5a4a"/></g>`;

const BURGER = `<g stroke="${O}" stroke-width="2.5"><rect x="6" y="36" width="36" height="6" rx="3" fill="#f7c76c"/><path d="M8 33c4 3 8-3 12 0s8-3 12 0 6-2 8 0v3H8z" fill="#7ed957"/><rect x="7" y="27" width="34" height="7" rx="3.5" fill="#8a4a2b"/><path d="M6 25C6 13 14 7 24 7s18 6 18 18z" fill="#f2a93b"/><g fill="#fff3cf" stroke="none"><ellipse cx="17" cy="15" rx="2" ry="1.2"/><ellipse cx="26" cy="12" rx="2" ry="1.2"/><ellipse cx="32" cy="18" rx="2" ry="1.2"/></g></g>`;

export function getRecipeIcon(recipeId: RecipeId): string {
  return svg(recipeId === 'salad' ? SALAD : BURGER);
}

export function getPlateIcon(dirty: boolean): string {
  return svg(PLATE(dirty));
}

const KNIFE = `<g stroke="${O}" stroke-width="2.5"><path d="M8 38L36 8c2 6 2 14-2 20L16 40z" fill="#dfe6ee"/><rect x="4" y="36" width="14" height="7" rx="3" transform="rotate(-40 11 40)" fill="#8a5a33"/></g>`;
const FLAME = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4c2 8 14 12 14 26a14 14 0 0 1-28 0c0-6 3-9 6-12 0 4 2 6 4 6 0-8 0-14 4-20z" fill="#ff8a1f"/><path d="M24 24c1 4 7 6 7 12a7 7 0 0 1-14 0c0-4 4-6 7-12z" fill="#ffd23f"/></g>`;
const WATER = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4C16 16 10 22 10 30a14 14 0 0 0 28 0c0-8-6-14-14-26z" fill="#4cc9f0"/><path d="M17 31a7 7 0 0 0 5 7" fill="none" stroke="#fff" stroke-width="3"/></g>`;
const BELL = `<g stroke="${O}" stroke-width="2.5"><path d="M8 34c0-14 6-22 16-22s16 8 16 22z" fill="#ffd23f"/><rect x="4" y="34" width="40" height="6" rx="3" fill="#e0a916"/><circle cx="24" cy="9" r="3.5" fill="#e0a916"/></g>`;
const TRASH = `<g stroke="${O}" stroke-width="2.5"><rect x="9" y="12" width="30" height="5" rx="2" fill="#9aa5b1"/><rect x="19" y="7" width="10" height="5" rx="2" fill="#9aa5b1"/><path d="M12 17l2 25h20l2-25z" fill="#b8c2cc"/><path d="M20 22v15M28 22v15" fill="none"/></g>`;
const CLOCK = `<g stroke="${O}" stroke-width="2.5"><circle cx="24" cy="25" r="18" fill="#fffdf7"/><rect x="21" y="3" width="6" height="4" fill="#d94a3d"/><path d="M24 25V13M24 25l8 4" fill="none" stroke-width="3"/></g>`;
const COIN = `<g stroke="${O}" stroke-width="2.5"><circle cx="24" cy="24" r="19" fill="#ffc933"/><circle cx="24" cy="24" r="12" fill="#ffe27a"/><path d="M24 17v14M20 21c0-3 8-3 8 0s-8 3-8 6 8 3 8 0" fill="none"/></g>`;
const STAR = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4l6 13 14 2-10 10 3 14-13-7-13 7 3-14L4 19l14-2z" fill="#ffd23f"/></g>`;
const WARNING = `<g stroke="${O}" stroke-width="2.5"><path d="M24 5L45 41H3z" fill="#ffcc2e"/><path d="M24 17v13" stroke-width="4" fill="none"/><circle cx="24" cy="35" r="2.3" fill="${O}"/></g>`;
const CHEF = `<g stroke="${O}" stroke-width="2.5"><path d="M12 30c-6-2-7-12 0-14 1-7 11-9 14-3 5-3 12 1 10 7 5 3 3 10-3 10z" fill="#ffffff"/><rect x="12" y="30" width="24" height="11" rx="2" fill="#f4f4f4"/><path d="M18 33v5M24 33v5M30 33v5" fill="none"/></g>`;
const PLAY = `<g stroke="${O}" stroke-width="2.5"><path d="M14 8l28 16-28 16z" fill="#ffffff"/></g>`;
const REPLAY = `<g stroke="${O}" stroke-width="2.5" fill="none"><path d="M38 24a14 14 0 1 1-5-10.700" stroke="#ffffff" stroke-width="6"/><path d="M38 24a14 14 0 1 1-5-10.700" stroke-width="2.5" opacity="0"/><path d="M28 6l8 8-10 3z" fill="#ffffff"/></g>`;
const ROTATE = `<g stroke="${O}" stroke-width="2.5"><rect x="14" y="4" width="20" height="36" rx="4" fill="#dfe6ee" transform="rotate(90 24 24)"/><rect x="18" y="14" width="12" height="20" rx="1" fill="#4cc9f0" transform="rotate(90 24 24)"/></g>`;
const HAND = `<g stroke="${O}" stroke-width="2.5"><path d="M12 24V12a3 3 0 0 1 6 0v8V8a3 3 0 0 1 6 0v12V10a3 3 0 0 1 6 0v12V16a3 3 0 0 1 6 0v14c0 8-5 14-13 14-7 0-10-4-14-10l-3-6a3 3 0 0 1 5-3z" fill="#ffd9b0"/></g>`;
const DROP = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4v20M14 16l10 10 10-10" fill="none" stroke-width="4"/><rect x="6" y="34" width="36" height="8" rx="3" fill="#d6a76a"/></g>`;
const SPARK = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4l4 14 14 6-14 6-4 14-4-14-14-6 14-6z" fill="#e8e1d5"/></g>`;

export const ICONS = {
  clock: svg(CLOCK),
  coin: svg(COIN),
  star: svg(STAR),
  warning: svg(WARNING),
  bell: svg(BELL),
  trash: svg(TRASH),
  chef: svg(CHEF),
  play: svg(PLAY),
  replay: svg(REPLAY),
  rotate: svg(ROTATE),
  flame: svg(FLAME),
  knife: svg(KNIFE),
  water: svg(WATER),
  plate: svg(PLATE(false)),
  dirtyPlate: svg(PLATE(true)),
  salad: svg(SALAD),
  burger: svg(BURGER),
} as const;

export function getActionIcon(ctx: ActionContext): string {
  switch (ctx) {
    case 'PICK_UP':
      return svg(HAND);
    case 'DROP':
      return svg(DROP);
    case 'CHOP':
      return svg(KNIFE);
    case 'COOK':
      return svg(FLAME);
    case 'WASH':
      return svg(WATER);
    case 'SERVE':
      return svg(BELL);
    case 'PLATE':
      return svg(PLATE(false));
    case 'TRASH':
      return svg(TRASH);
    case 'NONE':
      return svg(SPARK);
  }
}

export const ACTION_LABELS: Record<ActionContext, string> = {
  NONE: 'EYLEM',
  PICK_UP: 'AL',
  DROP: 'BIRAK',
  CHOP: 'DOĞRA',
  COOK: 'PİŞİR',
  WASH: 'YIKA',
  SERVE: 'SERVİS',
  TRASH: 'ÇÖP',
  PLATE: 'TABAKLA',
};
