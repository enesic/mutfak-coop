import type { GameState, LevelDefinition, PlayerProgress, RecipeId, UpgradeDefinition, UpgradeId } from '../types/game';
import { ICONS, getIngredientIcon, getRecipeIcon, getUpgradeIcon } from './icons';

export interface RecipeStep {
  icon: string;
  label: string;
}

export interface RecipeView {
  name: string;
  steps: RecipeStep[];
}

const ing = (i: Parameters<typeof getIngredientIcon>[0], p: Parameters<typeof getIngredientIcon>[1]): string => getIngredientIcon(i, p);

export const RECIPE_VIEWS: Record<RecipeId, RecipeView> = {
  salad: {
    name: 'Taze Salata',
    steps: [
      { icon: ing('lettuce', 'chopped'), label: 'Marul doğra' },
      { icon: ing('tomato', 'chopped'), label: 'Domates doğra' },
    ],
  },
  burger: {
    name: 'Klasik Burger',
    steps: [
      { icon: ing('bun', 'raw'), label: 'Ekmek' },
      { icon: ing('meat', 'cooked'), label: 'Köfte pişir' },
      { icon: ing('lettuce', 'chopped'), label: 'Marul doğra' },
    ],
  },
  soup: {
    name: 'Domates Çorbası',
    steps: [
      { icon: ing('tomato', 'chopped'), label: '3 domates doğra' },
      { icon: ICONS.pot, label: 'Tencerede pişir' },
    ],
  },
  cheeseburger: {
    name: 'Peynirli Burger',
    steps: [
      { icon: ing('bun', 'raw'), label: 'Ekmek' },
      { icon: ing('meat', 'cooked'), label: 'Köfte pişir' },
      { icon: ing('cheese', 'chopped'), label: 'Peynir doğra' },
      { icon: ing('tomato', 'chopped'), label: 'Domates doğra' },
    ],
  },
};

function stars(n: number, cls = ''): string {
  let s = '';
  for (let i = 0; i < 3; i++) s += `<i class="ico star-ico ${cls}">${i < n ? ICONS.starFilled : ICONS.starEmpty}</i>`;
  return s;
}

function make(cls: string, html: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  return d;
}

function on(root: HTMLElement, sel: string, fn: (el: HTMLElement) => void): void {
  root.querySelectorAll<HTMLElement>(sel).forEach((e) =>
    e.addEventListener('click', () => {
      if (!e.hasAttribute('disabled')) fn(e);
    }),
  );
}

export interface MenuOptions {
  levels: LevelDefinition[];
  progress: PlayerProgress;
  selected: number;
  onSelect: (id: number) => void;
  onPlay: (id: number) => void;
  onShop: () => void;
  onToggleSound: () => void;
}

export function buildMenuScreen(o: MenuOptions): HTMLElement {
  const cards = o.levels
    .map((l) => {
      const locked = l.id > o.progress.unlockedLevel;
      const st = o.progress.levelStars[l.id] ?? 0;
      const recipes = l.allowedRecipes.map((r) => `<span class="lvl-rec" title="${RECIPE_VIEWS[r].name}">${getRecipeIcon(r)}</span>`).join('');
      return `<button type="button" class="lvl-card${l.id === o.selected ? ' sel' : ''}${locked ? ' locked' : ''}" data-id="${l.id}" ${locked ? 'disabled' : ''}>
        <span class="lvl-num">${l.id}</span>
        <span class="lvl-name">${l.name}</span>
        <span class="lvl-sub">${l.subtitle}</span>
        <span class="lvl-recs">${recipes}</span>
        <span class="lvl-stars">${stars(st, 'sm')}</span>
        ${locked ? `<span class="lvl-lock"><i class="ico">${ICONS.lock}</i></span>` : ''}
      </button>`;
    })
    .join('');
  const sel = o.levels.find((l) => l.id === o.selected);
  const root = make(
    'menu-card screen wide',
    `<div class="scr-top">
        <div class="menu-title"><i class="ico chef">${ICONS.chef}</i><h1>Mutfak Co-op</h1></div>
        <div class="scr-tools">
          <div class="pill"><i class="ico">${ICONS.coin}</i><span>${Math.round(o.progress.coins)}</span></div>
          <button type="button" class="icon-btn" data-act="sound" aria-label="Ses"><i class="ico">${o.progress.soundEnabled ? ICONS.soundOn : ICONS.soundOff}</i></button>
          <button type="button" class="small-btn" data-act="shop"><i class="ico sm">${ICONS.shop}</i><span>Yükseltmeler</span></button>
        </div>
      </div>
      <div class="lvl-row">${cards}</div>
      <button type="button" class="big-btn start-btn" data-act="play"><i class="ico">${ICONS.play}</i><span>Mutfağı Aç${sel ? ` &middot; ${sel.name}` : ''}</span></button>`,
  );
  on(root, '.lvl-card', (e) => o.onSelect(Number(e.dataset.id)));
  on(root, '[data-act="play"]', () => o.onPlay(o.selected));
  on(root, '[data-act="shop"]', () => o.onShop());
  on(root, '[data-act="sound"]', () => o.onToggleSound());
  return root;
}

export interface ShopOptions {
  progress: PlayerProgress;
  upgrades: UpgradeDefinition[];
  onBuy: (id: UpgradeId) => void;
  onBack: () => void;
}

export function buildShopScreen(o: ShopOptions): HTMLElement {
  const cards = o.upgrades
    .map((u) => {
      const lvl = o.progress.upgrades[u.id] ?? 0;
      const maxed = lvl >= u.maxLevel;
      const cost = maxed ? 0 : u.costs[lvl];
      const can = !maxed && o.progress.coins >= cost;
      let dots = '';
      for (let i = 0; i < u.maxLevel; i++) dots += `<span class="dot${i < lvl ? ' on' : ''}"></span>`;
      const effect = maxed ? u.effectLabels[lvl - 1] : `Sonraki: ${u.effectLabels[lvl]}`;
      return `<div class="up-card">
        <div class="up-ico">${getUpgradeIcon(u.id)}</div>
        <div class="up-name">${u.name}</div>
        <div class="up-desc">${u.description}</div>
        <div class="up-dots">${dots}</div>
        <div class="up-effect">${effect}</div>
        <button type="button" class="small-btn buy${maxed ? ' maxed' : ''}" data-id="${u.id}" ${can ? '' : 'disabled'}>
          ${maxed ? '<span>MAKS</span>' : `<i class="ico sm">${ICONS.coin}</i><span>${cost}</span>`}
        </button>
      </div>`;
    })
    .join('');
  const root = make(
    'menu-card screen wide',
    `<div class="scr-top">
        <div class="menu-title"><i class="ico chef">${ICONS.shop}</i><h1>Yükseltmeler</h1></div>
        <div class="scr-tools"><div class="pill"><i class="ico">${ICONS.coin}</i><span>${Math.round(o.progress.coins)}</span></div></div>
      </div>
      <div class="up-row">${cards}</div>
      <button type="button" class="big-btn back-btn" data-act="back"><i class="ico">${ICONS.back}</i><span>Geri</span></button>`,
  );
  on(root, '.buy', (e) => o.onBuy(e.dataset.id as UpgradeId));
  on(root, '[data-act="back"]', () => o.onBack());
  return root;
}

export interface SummaryOptions {
  state: GameState;
  hasNext: boolean;
  onNext: () => void;
  onRestart: () => void;
  onShop: () => void;
  onMenu: () => void;
}

export function buildSummaryScreen(o: SummaryOptions): HTMLElement {
  const s = o.state;
  const earned = Math.round(s.score + s.tips);
  const showNext = o.hasNext && s.earnedStars >= 1;
  const root = make(
    'menu-card screen summary',
    `<div class="menu-title"><h1>Vardiya Bitti!</h1></div>
      <div class="sum-stars">${stars(s.earnedStars)}</div>
      <div class="sum-grid four">
        <div class="sum-item"><i class="ico">${ICONS.star}</i><b>${Math.round(s.score)}</b><span>Skor</span></div>
        <div class="sum-item"><i class="ico">${ICONS.star}</i><b>${Math.round(s.tips)}</b><span>Bahşiş</span></div>
        <div class="sum-item gold"><i class="ico">${ICONS.coin}</i><b>+${earned}</b><span>Kazanılan Coin</span></div>
        <div class="sum-item ok"><i class="ico">${ICONS.bell}</i><b>${s.ordersCompleted}</b><span>Tamamlanan</span></div>
        <div class="sum-item bad"><i class="ico">${ICONS.warning}</i><b>${s.ordersFailed}</b><span>Kaçırılan</span></div>
      </div>
      <div class="btn-row">
        <button type="button" class="small-btn" data-act="shop"><i class="ico sm">${ICONS.shop}</i><span>Yükseltmeler</span></button>
        <button type="button" class="small-btn" data-act="menu"><i class="ico sm">${ICONS.back}</i><span>Menü</span></button>
        <button type="button" class="big-btn restart-btn" data-act="restart"><i class="ico">${ICONS.replay}</i><span>Tekrar Oyna</span></button>
        ${showNext ? `<button type="button" class="big-btn" data-act="next"><i class="ico">${ICONS.next}</i><span>Sonraki Seviye</span></button>` : ''}
      </div>`,
  );
  on(root, '[data-act="shop"]', () => o.onShop());
  on(root, '[data-act="menu"]', () => o.onMenu());
  on(root, '[data-act="restart"]', () => o.onRestart());
  on(root, '[data-act="next"]', () => o.onNext());
  return root;
}
