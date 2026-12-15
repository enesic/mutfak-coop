import type { ActionContext, ApplianceId, BlueprintKind, IngredientType, PrepState, RecipeId, UpgradeId } from '../types/game';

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

const CHEESE = (chopped: boolean): string =>
  chopped
    ? `<g stroke="${O}" stroke-width="2.5"><rect x="6" y="20" width="16" height="16" rx="2" fill="#ffd23f"/><rect x="26" y="12" width="16" height="16" rx="2" fill="#ffc21a"/><rect x="24" y="30" width="14" height="10" rx="2" fill="#ffd96a"/></g>`
    : `<g stroke="${O}" stroke-width="2.5"><path d="M4 34L36 10l8 8v18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="#ffd23f"/><path d="M4 34h40" fill="none"/><circle cx="16" cy="34" r="2" fill="#e0a916" stroke="none"/><circle cx="32" cy="26" r="3" fill="#e0a916" stroke="none"/></g>`;

const DOUGH = (prep: PrepState): string =>
  prep === 'chopped'
    ? `<g stroke="${O}" stroke-width="2.5"><ellipse cx="24" cy="27" rx="20" ry="12" fill="#f6e2b3"/><ellipse cx="20" cy="24" rx="10" ry="4.5" fill="#fff3d4" stroke="none"/><path d="M36 20l6-5M38 30l6 2" fill="none" stroke="#c9a15b"/></g>`
    : prep === 'cooked' || prep === 'burnt'
      ? `<g stroke="${O}" stroke-width="2.5"><ellipse cx="24" cy="27" rx="20" ry="12" fill="${prep === 'burnt' ? '#3b2a20' : '#e0a040'}"/><ellipse cx="24" cy="26" rx="13" ry="7" fill="${prep === 'burnt' ? '#54403a' : '#f2c36a'}" stroke="none"/><path d="M14 24l4 2M28 22l5 3M22 30l5 1" stroke="#b9772a" fill="none" stroke-width="2"/></g>`
      : `<g stroke="${O}" stroke-width="2.5"><path d="M8 30c-4-10 4-20 16-20s22 8 16 20c-3 7-26 7-32 0z" fill="#f6e2b3"/><ellipse cx="18" cy="19" rx="6" ry="3.5" fill="#fff3d4" stroke="none"/></g>`;

const STEAK = (prep: PrepState): string => {
  const cooked = prep === 'cooked' || prep === 'burnt';
  const fill = prep === 'burnt' ? '#2b2320' : cooked ? '#8a4a2b' : '#e8605e';
  const hi = prep === 'burnt' ? '#4a3d38' : cooked ? '#b0683f' : '#f7a09c';
  const extra = cooked
    ? `<path d="M13 22l9 10M21 17l11 13M30 16l7 9" stroke="${O}" stroke-width="2.5" fill="none" opacity=".55"/><rect x="26" y="22" width="9" height="6" rx="1.5" fill="#ffe27a" stroke="${O}" stroke-width="2"/>`
    : `<path d="M16 32c4 2 9 2 13 0" fill="none" stroke="#fff3f0" stroke-width="3" opacity=".8"/><circle cx="35" cy="20" r="4" fill="#fff3f0" stroke="${O}" stroke-width="2"/>`;
  return `<g stroke="${O}" stroke-width="2.5"><path d="M6 26c-2-9 6-16 16-16 8 0 12 3 18 4 5 2 4 10 0 15-5 7-14 10-23 7-5-2-10-4-11-10z" fill="${fill}"/><ellipse cx="19" cy="20" rx="8" ry="4" fill="${hi}" stroke="none"/>${extra}</g>`;
};

const STEAK_DONENESS = (level: 'rare' | 'medium' | 'well', burnt = false): string => {
  if (burnt) return STEAK('burnt');
  const outer = level === 'rare' ? '#9c5233' : level === 'medium' ? '#7a3f22' : '#4a2617';
  const center = level === 'rare' ? '#ff6f7d' : level === 'medium' ? '#c26a48' : '#633522';
  const hi = level === 'rare' ? '#ffa6b0' : level === 'medium' ? '#df8d6b' : '#804832';
  const grill =
    level === 'well'
      ? `<path d="M12 20l10 12M19 15l12 14M27 14l10 12M15 31l14-12" stroke="${O}" stroke-width="2.6" fill="none" opacity=".75"/>`
      : `<path d="M13 21l8 9M22 16l10 11M31 16l6 8" stroke="${O}" stroke-width="2.2" fill="none" opacity=".48"/>`;
  return `<g stroke="${O}" stroke-width="2.5"><path d="M6 26c-2-9 6-16 16-16 8 0 12 3 18 4 5 2 4 10 0 15-5 7-14 10-23 7-5-2-10-4-11-10z" fill="${outer}"/><ellipse cx="23" cy="24" rx="12" ry="7.5" fill="${center}" stroke="none"/><ellipse cx="19" cy="21" rx="6" ry="3" fill="${hi}" stroke="none"/>${grill}</g>`;
};

const PIE_ITEM = (prep: PrepState): string => {
  const crust = prep === 'burnt' ? '#362720' : prep === 'cooked' ? '#e69f38' : '#f3deb0';
  const top = prep === 'burnt' ? '#4f3a30' : prep === 'cooked' ? '#f7c15c' : '#fbf0d4';
  const vent = prep === 'burnt' ? '#1f1612' : prep === 'cooked' ? '#7a3b1e' : '#c79c5b';
  return `<g stroke="${O}" stroke-width="2.4"><path d="M7 26h34l-4 13a4 4 0 0 1-3.8 3H14.8a4 4 0 0 1-3.8-3z" fill="#b4bfcb"/><path d="M5 24c0-3 3-5 6-4 2-3 6-3 8-1 2-3 8-3 10 0 2-2 6-2 8 1 3-1 6 1 6 4 0 3-3 5-6 4-2 2-6 2-8 1-2 2-8 2-10 0-2 1-6 1-8-1-3 1-6-1-6-4z" fill="${crust}"/><ellipse cx="24" cy="21" rx="16" ry="8" fill="${top}"/><path d="M17 20l4 2M24 17v5M31 20l-4 2" fill="none" stroke="${vent}" stroke-width="2.5"/></g>`;
};

export function getIngredientIcon(type: IngredientType, prep: PrepState = 'raw'): string {
  const chopped = prep === 'chopped';
  switch (type) {
    case 'cheese':
      return svg(CHEESE(chopped));
    case 'lettuce':
      return svg(LETTUCE(chopped));
    case 'tomato':
      return svg(TOMATO(chopped));
    case 'meat':
      return svg(MEAT(prep));
    case 'bun':
      return svg(BUN());
    case 'dough':
      return svg(DOUGH(prep));
    case 'steak':
      return svg(STEAK(prep));
    case 'steak_rare':
      return svg(STEAK_DONENESS('rare', prep === 'burnt'));
    case 'steak_medium':
      return svg(STEAK_DONENESS('medium', prep === 'burnt'));
    case 'steak_well':
      return svg(STEAK_DONENESS('well', prep === 'burnt'));
    case 'pie':
      return svg(PIE_ITEM(prep));
  }
}
const PLATE = (dirty: boolean): string =>
  `<g stroke="${O}" stroke-width="2.5"><ellipse cx="24" cy="27" rx="21" ry="14" fill="#ffffff"/><ellipse cx="24" cy="26" rx="13" ry="8" fill="#eef1f5"/>${
    dirty ? `<path d="M14 24c4-4 8 2 12-2s8 2 8 4-6 6-12 4-10 0-8-4z" fill="#8a6b3f" stroke="none" opacity=".85"/><circle cx="36" cy="14" r="2" fill="#8a6b3f" stroke="none"/>` : ''
  }</g>`;

const SALAD = `${PLATE(false)}<g stroke="${O}" stroke-width="2"><path d="M12 26c-1-6 5-10 9-7 2-5 10-4 11 1 5-1 7 5 3 8-3 3-8 3-12 2-4 2-10 1-11-4z" fill="#7ed957"/><circle cx="27" cy="25" r="4.5" fill="#ff5a4a"/><circle cx="18" cy="27" r="3.5" fill="#ff5a4a"/></g>`;

const BURGER = `<g stroke="${O}" stroke-width="2.5"><rect x="6" y="36" width="36" height="6" rx="3" fill="#f7c76c"/><path d="M8 33c4 3 8-3 12 0s8-3 12 0 6-2 8 0v3H8z" fill="#7ed957"/><rect x="7" y="27" width="34" height="7" rx="3.5" fill="#8a4a2b"/><path d="M6 25C6 13 14 7 24 7s18 6 18 18z" fill="#f2a93b"/><g fill="#fff3cf" stroke="none"><ellipse cx="17" cy="15" rx="2" ry="1.2"/><ellipse cx="26" cy="12" rx="2" ry="1.2"/><ellipse cx="32" cy="18" rx="2" ry="1.2"/></g></g>`;

const SOUP = `<g stroke="${O}" stroke-width="2.5"><path d="M18 8c-3 3 3 5 0 8M26 6c-3 3 3 5 0 8M34 8c-3 3 3 5 0 8" fill="none" stroke="#c9c3b8"/><path d="M4 22h40c0 12-8 20-20 20S4 34 4 22z" fill="#ffffff"/><ellipse cx="24" cy="22" rx="20" ry="4.5" fill="#e8412f"/><path d="M20 21l3-2 2 3zM29 22l3-1 1 3z" fill="#4cae3a" stroke="none"/></g>`;

const CHEESEBURGER = `<g stroke="${O}" stroke-width="2.5"><rect x="6" y="37" width="36" height="6" rx="3" fill="#f7c76c"/><rect x="7" y="30" width="34" height="7" rx="3.5" fill="#8a4a2b"/><path d="M6 30h36l-4 6-4-3-4 6-4-6-4 3-4-3-4 4z" fill="#ffd23f"/><path d="M9 27c5 3 9-2 15 0s9-2 15 0v4H9z" fill="#ff4b3a"/><path d="M6 26C6 14 14 8 24 8s18 6 18 18z" fill="#f2a93b"/><g fill="#fff3cf" stroke="none"><ellipse cx="17" cy="16" rx="2" ry="1.2"/><ellipse cx="26" cy="13" rx="2" ry="1.2"/><ellipse cx="32" cy="19" rx="2" ry="1.2"/></g></g>`;

const POT = `<g stroke="${O}" stroke-width="2.5"><rect x="2" y="16" width="8" height="5" rx="2.5" fill="#6b7785"/><rect x="38" y="16" width="8" height="5" rx="2.5" fill="#6b7785"/><path d="M8 14h32v20a8 8 0 0 1-8 8H16a8 8 0 0 1-8-8z" fill="#8a97a6"/><rect x="6" y="10" width="36" height="6" rx="3" fill="#b4bfcb"/><path d="M14 24v10" stroke="#d6dde5" stroke-width="3" fill="none"/></g>`;

const PIZZA = `<g stroke="${O}" stroke-width="2.5"><circle cx="24" cy="25" r="19" fill="#e0a040"/><circle cx="24" cy="25" r="15" fill="#e8412f"/><path d="M12 20c4-6 20-8 25 2 3 6-1 13-8 16-9 3-19-4-17-18z" fill="#ffd23f"/><circle cx="19" cy="22" r="3.4" fill="#c42b2b"/><circle cx="30" cy="27" r="3.4" fill="#c42b2b"/><circle cx="22" cy="32" r="3" fill="#c42b2b"/><circle cx="31" cy="19" r="2.8" fill="#c42b2b"/><path d="M24 24c3-4 7-3 7 0-3 2-6 3-7 0z" fill="#4cae3a" stroke-width="2"/></g>`;

const STEAK_DISH = `${PLATE(false)}<g transform="translate(9 9) scale(.62)">${STEAK('cooked')}</g>`;
const STEAK_RARE_DISH = `${PLATE(false)}<g transform="translate(9 9) scale(.62)">${STEAK_DONENESS('rare')}</g>`;
const STEAK_MEDIUM_DISH = `${PLATE(false)}<g transform="translate(9 9) scale(.62)">${STEAK_DONENESS('medium')}</g>`;
const STEAK_WELL_DISH = `${PLATE(false)}<g transform="translate(9 9) scale(.62)">${STEAK_DONENESS('well')}</g>`;
const PIE_DISH = `${PLATE(false)}<g transform="translate(8 6) scale(.66)">${PIE_ITEM('cooked')}</g>`;

const TABLE = `<g stroke="${O}" stroke-width="2.5"><ellipse cx="24" cy="18" rx="19" ry="9" fill="#d6a76a"/><ellipse cx="24" cy="16" rx="14" ry="5" fill="#e8c28a" stroke="none"/><path d="M10 22v18M38 22v18M24 27v14" fill="none" stroke-width="4"/></g>`;
const CUSTOMER = `<g stroke="${O}" stroke-width="2.5"><path d="M8 44c0-10 7-16 16-16s16 6 16 16z" fill="#5aa9e6"/><circle cx="24" cy="16" r="10" fill="#ffd9b0"/><path d="M14 14c1-8 19-8 20 0-5-3-15-3-20 0z" fill="#6b4226"/><circle cx="20" cy="17" r="1.4" fill="${O}" stroke="none"/><circle cx="28" cy="17" r="1.4" fill="${O}" stroke="none"/><path d="M20 21c2 2 6 2 8 0" fill="none" stroke-width="2"/></g>`;
export function getRecipeIcon(recipeId: RecipeId): string {
  switch (recipeId) {
    case 'salad':
      return svg(SALAD);
    case 'burger':
      return svg(BURGER);
    case 'soup':
      return svg(SOUP);
    case 'cheeseburger':
      return svg(CHEESEBURGER);
    case 'steak':
      return svg(STEAK_DISH);
    case 'steak_rare':
      return svg(STEAK_RARE_DISH);
    case 'steak_medium':
      return svg(STEAK_MEDIUM_DISH);
    case 'steak_well':
      return svg(STEAK_WELL_DISH);
    case 'pizza':
      return svg(PIZZA);
    case 'pie':
      return svg(PIE_DISH);
  }
}

const SOUND_ON = `<g stroke="${O}" stroke-width="2.5"><path d="M5 18h8l10-8v28l-10-8H5z" fill="#ffd23f"/><path d="M30 17c3 4 3 10 0 14M36 11c6 7 6 19 0 26" fill="none"/></g>`;
const SOUND_OFF = `<g stroke="${O}" stroke-width="2.5"><path d="M5 18h8l10-8v28l-10-8H5z" fill="#c9c3b8"/><path d="M31 18l12 12M43 18L31 30" fill="none" stroke="#d94a3d" stroke-width="4"/></g>`;
const SHOP = `<g stroke="${O}" stroke-width="2.5"><path d="M6 18l3-10h30l3 10z" fill="#e8412f"/><path d="M6 18c0 5 6 5 6 0 0 5 6 5 6 0 0 5 6 5 6 0 0 5 6 5 6 0 0 5 6 5 6 0z" fill="#fffdf7"/><rect x="9" y="24" width="30" height="18" fill="#d6a76a"/><rect x="20" y="29" width="9" height="13" fill="#8a5a33"/></g>`;
const LOCK = `<g stroke="${O}" stroke-width="2.5"><path d="M15 21v-6a9 9 0 0 1 18 0v6" fill="none" stroke-width="4"/><rect x="9" y="21" width="30" height="21" rx="4" fill="#b4bfcb"/><circle cx="24" cy="30" r="3" fill="${O}"/><path d="M24 31v5" fill="none"/></g>`;
const STAR_EMPTY = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4l6 13 14 2-10 10 3 14-13-7-13 7 3-14L4 19l14-2z" fill="#d9cfbb" opacity=".75"/></g>`;
const BACK = `<g stroke="${O}" stroke-width="2.5"><path d="M26 8L10 24l16 16v-9h12V17H26z" fill="#ffffff"/></g>`;
const NEXT = `<g stroke="${O}" stroke-width="2.5"><path d="M22 8l16 16-16 16v-9H10V17h12z" fill="#ffffff"/></g>`;
const COOP = `<g stroke="${O}" stroke-width="2.4"><circle cx="16" cy="18" r="7" fill="#ff6b5b"/><path d="M6 38c0-7 4.5-11 10-11s10 4 10 11z" fill="#ff6b5b"/><circle cx="32" cy="18" r="7" fill="#2ec4b6"/><path d="M22 38c0-7 4.5-11 10-11s10 4 10 11z" fill="#2ec4b6"/><path d="M11 12c-1-4 3-6 5-4 2-2 6 0 5 4zM27 12c-1-4 3-6 5-4 2-2 6 0 5 4z" fill="#ffffff"/></g>`;
const COPY = `<g stroke="${O}" stroke-width="2.5"><rect x="16" y="12" width="22" height="28" rx="4" fill="#fffdf7"/><path d="M12 34h-2a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v2" fill="#e6dcc6"/><path d="M22 22h10M22 29h10" fill="none"/></g>`;
const WIFI = `<g stroke="${O}" stroke-width="2.8" fill="none"><path d="M7 19c9-9 25-9 34 0"/><path d="M13 26c6-6 16-6 22 0"/><path d="M19 32c3-3 7-3 10 0"/><circle cx="24" cy="38" r="3" fill="#2ec4b6"/></g>`;
const LEAVE = `<g stroke="${O}" stroke-width="2.5"><path d="M24 8H11a3 3 0 0 0-3 3v26a3 3 0 0 0 3 3h13" fill="none" stroke-width="3.5"/><path d="M20 24h20M33 16l8 8-8 8" fill="none" stroke="#e0432f" stroke-width="3.5"/></g>`;
const BOOK = `<g stroke="${O}" stroke-width="2.5"><path d="M6 10c6-2 13-1 18 3 5-4 12-5 18-3v28c-6-2-13-1-18 3-5-4-12-5-18-3z" fill="#fffdf7"/><path d="M24 13v28" fill="none"/><path d="M10 18h9M10 24h9M10 30h7M29 18h9M29 24h9M29 30h7" fill="none" stroke="#c88a4b" stroke-width="2.2"/></g>`;
const PAINT = `<g stroke="${O}" stroke-width="2.5"><path d="M24 6C13 6 5 14 5 24s8 18 19 18c4 0 6-2 6-5 0-2-1-3-1-5 0-2 2-4 5-4h3c4 0 6-3 6-7C43 12 35 6 24 6z" fill="#f6d59a"/><circle cx="15" cy="19" r="3" fill="#ff6b5b"/><circle cx="23" cy="13" r="3" fill="#ffd23f"/><circle cx="32" cy="16" r="3" fill="#2ec4b6"/><circle cx="15" cy="29" r="3" fill="#9b72cf"/></g>`;
const SWAP = `<g stroke="${O}" stroke-width="2.5"><path d="M10 17h24l-6-6M38 31H14l6 6" fill="none" stroke="#2ec4b6" stroke-width="4.5"/><path d="M34 17l-6-6M14 31l6 6" fill="none" stroke="${O}" stroke-width="2"/></g>`;
const RESET = `<g stroke="${O}" stroke-width="2.5" fill="none"><path d="M12 24a12 12 0 1 1 3.5 8.5" stroke="#ff8a1f" stroke-width="4.5"/><path d="M11 12l1 11 10-4z" fill="#ff8a1f"/></g>`;
const CHECK = `<g stroke="${O}" stroke-width="2.5" fill="none"><path d="M10 25l10 10 18-20" stroke="#ffffff" stroke-width="6"/><path d="M10 25l10 10 18-20" stroke="#4cc84a" stroke-width="3.2"/></g>`;
const HAT_TOQUE = `<g stroke="${O}" stroke-width="2.5"><path d="M12 29c-6-2-7-12 0-14 1-7 11-9 14-3 5-3 12 1 10 7 5 3 3 10-3 10z" fill="#ffffff"/><rect x="12" y="29" width="24" height="11" rx="2" fill="#f4f4f4"/><rect x="12" y="35" width="24" height="5" rx="1" fill="#ff6b5b"/></g>`;
const HAT_BANDANA = `<g stroke="${O}" stroke-width="2.5"><path d="M8 28c0-10 7-16 16-16s16 6 16 16H8z" fill="#2ec4b6"/><rect x="7" y="24" width="34" height="8" rx="4" fill="#ff6b5b"/><path d="M37 28l7 5-3 5-6-6zM35 30l4 9-5 1-2-8z" fill="#ff6b5b"/></g>`;
const HAT_CROWN = `<g stroke="${O}" stroke-width="2.5"><path d="M7 36L5 14l11 9 8-13 8 13 11-9-2 22z" fill="#ffd166"/><rect x="7" y="34" width="34" height="6" rx="2" fill="#e9b44c"/><circle cx="24" cy="27" r="2.8" fill="#e0432f"/><circle cx="14" cy="29" r="2.2" fill="#2ec4b6"/><circle cx="34" cy="29" r="2.2" fill="#2ec4b6"/></g>`;

const UPG_STOVE = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4c2 7 12 10 12 22a12 12 0 0 1-24 0c0-5 2-8 5-10 0 3 2 5 4 5 0-7 0-12 3-17z" fill="#ff8a1f"/><path d="M24 22c1 3 5 5 5 9a5 5 0 0 1-10 0c0-3 3-5 5-9z" fill="#ffd23f"/><path d="M36 40V30M32 34l4-5 4 5" fill="none" stroke="#2f9a2c" stroke-width="3.5"/></g>`;
const UPG_KNIFE = `<g stroke="${O}" stroke-width="2.5"><path d="M6 40L32 10c3 5 3 12-1 18L14 42z" fill="#dfe6ee"/><path d="M38 4l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffd23f"/></g>`;
const UPG_SINK = `<g stroke="${O}" stroke-width="2.5"><path d="M20 4C13 15 8 21 8 28a12 12 0 0 0 24 0c0-7-5-13-12-24z" fill="#4cc9f0"/><path d="M38 20l-8 12h7l-3 12 12-16h-8z" fill="#ffd23f"/></g>`;
const UPG_TIME = `<g stroke="${O}" stroke-width="2.5"><circle cx="22" cy="26" r="16" fill="#fffdf7"/><path d="M22 26V15M22 26l7 3" fill="none" stroke-width="3"/><circle cx="38" cy="10" r="8" fill="#4cc84a"/><path d="M38 6v8M34 10h8" fill="none" stroke="#fff" stroke-width="3"/></g>`;
const UPG_SHOE = `<g stroke="${O}" stroke-width="2.5"><path d="M6 14h14v10c4 2 10 3 16 6 5 2 8 4 8 8H6z" fill="#2ec4b6"/><rect x="6" y="36" width="38" height="6" rx="3" fill="#fffdf7"/><path d="M24 28l4-3M18 24l4-3" fill="none"/></g>`;

export function getUpgradeIcon(id: UpgradeId): string {
  switch (id) {
    case 'fast_stove':
      return svg(UPG_STOVE);
    case 'sharp_knife':
      return svg(UPG_KNIFE);
    case 'turbo_sink':
      return svg(UPG_SINK);
    case 'extra_time':
      return svg(UPG_TIME);
    case 'non_slip_shoes':
      return svg(UPG_SHOE);
  }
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
const ROTATE_PHONE = `<g stroke="${O}" stroke-width="2.5"><rect x="14" y="4" width="20" height="36" rx="4" fill="#dfe6ee" transform="rotate(90 24 24)"/><rect x="18" y="14" width="12" height="20" rx="1" fill="#4cc9f0" transform="rotate(90 24 24)"/></g>`;
const ROTATE_ARROW = `<g stroke="${O}" stroke-width="2.5"><path d="M37 24a13 13 0 1 1-3.8-9.2" fill="none" stroke="#2ec4b6" stroke-width="5"/><path d="M37 24a13 13 0 1 1-3.8-9.2" fill="none" stroke="${O}" stroke-width="1.6" opacity=".35"/><path d="M34 6l4 11-11-2z" fill="#ffd23f"/></g>`;
const REMOVE = `<g stroke="${O}" stroke-width="2.5"><rect x="7" y="11" width="34" height="28" rx="6" fill="#ff8a7a"/><path d="M12 11l4-5h16l4 5z" fill="#ffb8ad"/><rect x="15" y="22" width="18" height="6" rx="3" fill="#fffdf7"/></g>`;
const DASH = `<g stroke="${O}" stroke-width="2.4"><path d="M5 16h11M3 24h9M7 32h10" fill="none" stroke="#4cc9f0" stroke-width="3.5"/><path d="M29 5L16 25h10l-4 18 17-23H28z" fill="#ffd23f"/></g>`;
const CONVEYOR = `<g stroke="${O}" stroke-width="2.4"><rect x="4" y="16" width="40" height="16" rx="8" fill="#5b6673"/><rect x="8" y="19" width="32" height="10" rx="5" fill="#3a424d"/><circle cx="12" cy="24" r="3" fill="#b4bfcb"/><circle cx="24" cy="24" r="3" fill="#b4bfcb"/><circle cx="36" cy="24" r="3" fill="#b4bfcb"/><path d="M15 8h13V4l11 7-11 7v-4H15z" fill="#ffd23f"/></g>`;
const MIXER = `<g stroke="${O}" stroke-width="2.4"><rect x="7" y="36" width="34" height="7" rx="3.5" fill="#dfe6ee"/><path d="M13 36V13a5 5 0 0 1 5-5h17a5 5 0 0 1 5 5v4a3 3 0 0 1-3 3H21v16z" fill="#3b7ddd"/><path d="M28 20v6M25 25l6 4M31 25l-6 4" fill="none" stroke="#9aa5b1" stroke-width="2.4"/><path d="M20 26h17l-2 10H22z" fill="#cfd8e3"/></g>`;
const DISHWASHER = `<g stroke="${O}" stroke-width="2.4"><rect x="7" y="7" width="34" height="35" rx="5" fill="#eef2f6"/><rect x="7" y="7" width="34" height="9" rx="3" fill="#cfd8e3"/><circle cx="14" cy="11.5" r="2" fill="#4cc84a" stroke="none"/><circle cx="20" cy="11.5" r="2" fill="#ffd23f" stroke="none"/><rect x="12" y="20" width="24" height="17" rx="3" fill="#4cc9f0"/><path d="M16 28c3-3 6 3 9 0s5 2 7 0" fill="none" stroke="#fffdf7" stroke-width="2.2"/><path d="M37 4l1.5 3.5L42 9l-3.5 1.5L37 14l-1.5-3.5L32 9l3.5-1.5z" fill="#ffd23f" stroke-width="1.6"/></g>`;
const SAFETY_HOB = `<g stroke="${O}" stroke-width="2.4"><rect x="6" y="24" width="36" height="18" rx="4" fill="#3b7ddd"/><ellipse cx="24" cy="24" rx="14" ry="5" fill="#4cc9f0"/><path d="M24 6l12 4v9c0 7-5 12-12 15-7-3-12-8-12-15v-9z" fill="#66d9ff"/><path d="M24 12c1.5 3 5 4.5 5 8.5a5 5 0 0 1-10 0c0-4 3.5-5.5 5-8.5z" fill="#ff9a2e"/></g>`;
const HAND = `<g stroke="${O}" stroke-width="2.5"><path d="M12 24V12a3 3 0 0 1 6 0v8V8a3 3 0 0 1 6 0v12V10a3 3 0 0 1 6 0v12V16a3 3 0 0 1 6 0v14c0 8-5 14-13 14-7 0-10-4-14-10l-3-6a3 3 0 0 1 5-3z" fill="#ffd9b0"/></g>`;
const DROP = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4v20M14 16l10 10 10-10" fill="none" stroke-width="4"/><rect x="6" y="34" width="36" height="8" rx="3" fill="#d6a76a"/></g>`;
const SPARK = `<g stroke="${O}" stroke-width="2.5"><path d="M24 4l4 14 14 6-14 6-4 14-4-14-14-6 14-6z" fill="#e8e1d5"/></g>`;

const QUESTION = `<g stroke="${O}" stroke-width="2.5"><circle cx="24" cy="24" r="19" fill="#2f80ed"/><circle cx="24" cy="24" r="14.5" fill="#56a0ff" stroke="none"/><path d="M18.5 18.5c0-3.5 2.7-6 6-6 3.5 0 6 2.2 6 5.2 0 2.5-1.6 3.8-3.5 4.8-1.6.9-2.8 1.6-2.8 3.6v.8" fill="none" stroke="#ffffff" stroke-width="4.2"/><circle cx="24.2" cy="33.8" r="2.6" fill="#ffffff" stroke="none"/></g>`;
const PHONE = `<g stroke="${O}" stroke-width="2.4"><rect x="9" y="25" width="30" height="15" rx="5" fill="#2f80ed"/><circle cx="24" cy="33" r="4.5" fill="#fffdf7"/><path d="M8 18c3-7 29-7 32 0 1.5 3.5-1 7-5 7h-3c-1.5 0-2.5-1-3-3h-10c-.5 2-1.5 3-3 3h-3c-4 0-6.5-3.5-5-7z" fill="#ffd23f"/><path d="M17 18v7M31 18v7" fill="none" stroke-width="2.5"/></g>`;
const HEART = `<g stroke="${O}" stroke-width="2.5"><path d="M24 41C16 34 6 27 6 17.5 6 11.2 10.8 7 16.5 7c3.3 0 6.1 1.7 7.5 4.2C25.4 8.7 28.2 7 31.5 7 37.2 7 42 11.2 42 17.5 42 27 32 34 24 41z" fill="#f04747"/><ellipse cx="15" cy="15.5" rx="3.2" ry="2" transform="rotate(-30 15 15.5)" fill="#ffa8a8" stroke="none"/></g>`;
const HEART_EMPTY = `<g stroke="${O}" stroke-width="2.5"><path d="M24 41C16 34 6 27 6 17.5 6 11.2 10.8 7 16.5 7c3.3 0 6.1 1.7 7.5 4.2C25.4 8.7 28.2 7 31.5 7 37.2 7 42 11.2 42 17.5 42 27 32 34 24 41z" fill="#e6dcc6" opacity=".75"/></g>`;
const BLUEPRINT = `<g stroke="${O}" stroke-width="2.4"><rect x="5" y="10" width="38" height="28" rx="4" fill="#2b7de9"/><path d="M6 12l18 14L42 12" fill="#4e9af5"/><path d="M11 33h10M11 28h6M31 28h6M31 33h6" fill="none" stroke="#cde4ff" stroke-width="2"/><circle cx="24" cy="25" r="4.5" fill="#ffd23f"/></g>`;
const CABINET = `<g stroke="${O}" stroke-width="2.4"><rect x="10" y="6" width="28" height="36" rx="4" fill="#6b839e"/><rect x="14" y="11" width="20" height="11" rx="2" fill="#9fb3c8"/><rect x="14" y="26" width="20" height="11" rx="2" fill="#9fb3c8"/><rect x="20" y="15" width="8" height="3" rx="1.5" fill="#ffd23f"/><rect x="20" y="30" width="8" height="3" rx="1.5" fill="#ffd23f"/></g>`;
const REROLL = `<g stroke="${O}" stroke-width="2.4"><path d="M12 22a12 12 0 0 1 21-8" fill="none" stroke="#2f80ed" stroke-width="4.5"/><path d="M36 26a12 12 0 0 1-21 8" fill="none" stroke="#ffd23f" stroke-width="4.5"/><path d="M35 7l2 10-10-2z" fill="#2f80ed"/><path d="M13 41l-2-10 10 2z" fill="#ffd23f"/><rect x="19" y="19" width="10" height="10" rx="2.5" fill="#fffdf7"/><circle cx="22.3" cy="22.3" r="1.2" fill="${O}" stroke="none"/><circle cx="25.7" cy="25.7" r="1.2" fill="${O}" stroke="none"/></g>`;
const TROPHY = `<g stroke="${O}" stroke-width="2.4"><path d="M12 12H6c0 8 4 12 9 12M36 12h6c0 8-4 12-9 12" fill="none" stroke="#f2b705" stroke-width="4"/><path d="M12 8h24v12c0 7-5 12-12 12s-12-5-12-12z" fill="#ffd23f"/><rect x="21" y="31" width="6" height="6" fill="#e0a916"/><rect x="14" y="37" width="20" height="5" rx="2" fill="#c98a00"/><path d="M24 13l2 4 4.5.6-3.2 3.1.8 4.4-4.1-2.1-4.1 2.1.8-4.4-3.2-3.1L22 17z" fill="#fff6cc" stroke-width="1.6"/></g>`;
const MOP = `<g stroke="${O}" stroke-width="2.4"><path d="M31 6l5 4-15 20-5-4z" fill="#d69c5a"/><rect x="12" y="25" width="14" height="6" rx="2.5" transform="rotate(36 19 28)" fill="#29b6d8"/><path d="M7 33c3-4 8-5 12-3l6 4c2 3 1 8-3 10-5 2-12 1-16-2-2-2-2-6 1-9z" fill="#6ee7f5"/><path d="M10 38l4-5M15 41l4-5M20 42l3-4" fill="none" stroke="#1b8ea8" stroke-width="2"/><path d="M38 19l1.8 4 4.2 1.8-4.2 1.8-1.8 4-1.8-4-4.2-1.8 4.2-1.8z" fill="#ffe27a" stroke-width="1.8"/><path d="M11 11l1.2 2.8 2.8 1.2-2.8 1.2L11 19l-1.2-2.8L7 15l2.8-1.2z" fill="#9ef8ff" stroke-width="1.6"/></g>`;
const CARD = `<g stroke="${O}" stroke-width="2.4"><rect x="10" y="5" width="28" height="38" rx="5" fill="#fffdf7"/><path d="M10 10a5 5 0 0 1 5-5h18a5 5 0 0 1 5 5v6H10z" fill="#ffb82e"/><path d="M24 19l2.6 5.2 5.7.8-4.1 4 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.1-4 5.7-.8z" fill="#ffd23f" stroke-width="2"/><path d="M16 38h16" fill="none" stroke="#c88a4b" stroke-width="2.4"/></g>`;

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
  rotate: svg(ROTATE_ARROW),
  rotatePhone: svg(ROTATE_PHONE),
  remove: svg(REMOVE),
  dash: svg(DASH),
  conveyor: svg(CONVEYOR),
  mixer: svg(MIXER),
  dishwasher: svg(DISHWASHER),
  safety_hob: svg(SAFETY_HOB),
  flame: svg(FLAME),
  knife: svg(KNIFE),
  water: svg(WATER),
  plate: svg(PLATE(false)),
  dirtyPlate: svg(PLATE(true)),
  salad: svg(SALAD),
  burger: svg(BURGER),
  soup: svg(SOUP),
  cheeseburger: svg(CHEESEBURGER),
  steak: svg(STEAK_DISH),
  steak_rare: svg(STEAK_RARE_DISH),
  steak_medium: svg(STEAK_MEDIUM_DISH),
  steak_well: svg(STEAK_WELL_DISH),
  pizza: svg(PIZZA),
  pie: svg(PIE_DISH),
  dough: svg(DOUGH('raw')),
  table: svg(TABLE),
  customer: svg(CUSTOMER),
  pot: svg(POT),
  soundOn: svg(SOUND_ON),
  soundOff: svg(SOUND_OFF),
  shop: svg(SHOP),
  lock: svg(LOCK),
  starEmpty: svg(STAR_EMPTY),
  starFilled: svg(STAR),
  back: svg(BACK),
  next: svg(NEXT),
  coop: svg(COOP),
  copy: svg(COPY),
  wifi: svg(WIFI),
  leave: svg(LEAVE),
  book: svg(BOOK),
  paint: svg(PAINT),
  swap: svg(SWAP),
  reset: svg(RESET),
  check: svg(CHECK),
  hatToque: svg(HAT_TOQUE),
  hatBandana: svg(HAT_BANDANA),
  hatCrown: svg(HAT_CROWN),
  question: svg(QUESTION),
  phone: svg(PHONE),
  heart: svg(HEART),
  heartEmpty: svg(HEART_EMPTY),
  blueprint: svg(BLUEPRINT),
  cabinet: svg(CABINET),
  reroll: svg(REROLL),
  trophy: svg(TROPHY),
  mop: svg(MOP),
  card: svg(CARD),
} as const;

export function getApplianceIcon(id: ApplianceId): string {
  switch (id) {
    case 'conveyor':
      return ICONS.conveyor;
    case 'mixer':
      return ICONS.mixer;
    case 'dishwasher':
      return ICONS.dishwasher;
    case 'safety_hob':
      return ICONS.safety_hob;
  }
}

export function getBlueprintIcon(kind: BlueprintKind): string {
  switch (kind) {
    case 'conveyor':
      return ICONS.conveyor;
    case 'mixer':
      return ICONS.mixer;
    case 'dishwasher':
      return ICONS.dishwasher;
    case 'safety_hob':
      return ICONS.safety_hob;
    case 'extra_table':
      return ICONS.table;
    case 'extra_stove':
      return ICONS.flame;
    case 'extra_board':
      return ICONS.knife;
    case 'extra_plates':
      return ICONS.plate;
  }
}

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
    case 'TAKE_ORDER':
      return svg(QUESTION);
    case 'CALL_CUSTOMER':
      return svg(PHONE);
    case 'CLEAN':
      return ICONS.mop;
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
  TAKE_ORDER: 'SİPARİŞ AL',
  CALL_CUSTOMER: 'ÇAĞIR',
  CLEAN: 'TEMİZLE',
};

