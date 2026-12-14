import './styles.css';
import type { GameEvent, GameState, IngredientType, OrderState, PrepState, RecipeId, StationState } from '../types/game';
import { ICONS, getIngredientIcon, getRecipeIcon } from './icons';

type Projector = (x: number, y: number, z: number) => { x: number; y: number; visible: boolean };

interface HudCallbacks {
  onStart: () => void;
  onRestart: () => void;
}

interface RecipeView {
  name: string;
  steps: { ing: IngredientType; prep: PrepState; label: string }[];
}

const RECIPES: Record<RecipeId, RecipeView> = {
  salad: {
    name: 'Taze Salata',
    steps: [
      { ing: 'lettuce', prep: 'chopped', label: 'Marul doğra' },
      { ing: 'tomato', prep: 'chopped', label: 'Domates doğra' },
    ],
  },
  burger: {
    name: 'Klasik Burger',
    steps: [
      { ing: 'bun', prep: 'raw', label: 'Ekmek' },
      { ing: 'meat', prep: 'cooked', label: 'Köfte pişir' },
      { ing: 'lettuce', prep: 'chopped', label: 'Marul doğra' },
    ],
  },
};

interface StationOverlay {
  el: HTMLDivElement;
  fill: HTMLDivElement;
}

function patienceColor(ratio: number): string {
  if (ratio > 0.55) return '#4cc84a';
  if (ratio > 0.28) return '#f2a31b';
  return '#e0432f';
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export class GameHUD {
  private hudRoot: HTMLElement;
  private overlayRoot: HTMLElement;
  private callbacks: HudCallbacks;

  private ordersEl: HTMLDivElement;
  private worldEl: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private timeEl: HTMLSpanElement;
  private clockBox: HTMLDivElement;
  private scoreEl: HTMLSpanElement;
  private tipsEl: HTMLSpanElement;
  private comboEl: HTMLDivElement;
  private comboVal: HTMLSpanElement;
  private fpsEl: HTMLDivElement;
  private rotatePill: HTMLDivElement;

  private orderEls = new Map<string, { root: HTMLDivElement; fill: HTMLDivElement }>();
  private orderKey = '';
  private progress = new Map<string, StationOverlay>();
  private burn = new Map<string, StationOverlay>();
  private seenEvents = new Set<string>();
  private firstUpdate = true;
  private phase: GameState['phase'] | null = null;
  private timers: number[] = [];
  private lastFps = -1;
  private rotateDismissed = false;
  private onResize = (): void => this.checkRotate();

  constructor(hudRoot: HTMLElement, overlayRoot: HTMLElement, callbacks: HudCallbacks) {
    this.hudRoot = hudRoot;
    this.overlayRoot = overlayRoot;
    this.callbacks = callbacks;
    hudRoot.classList.add('hud-root');
    overlayRoot.classList.add('overlay-root');
    hudRoot.innerHTML = `
      <div class="hud-orders"></div>
      <div class="hud-topright">
        <div class="hud-row">
          <div class="pill clock-pill"><i class="ico">${ICONS.clock}</i><span class="clock-time">0:00</span></div>
          <div class="pill score-pill"><i class="ico">${ICONS.coin}</i><span class="score-val">0</span><span class="tips-wrap"><i class="ico sm">${ICONS.star}</i><span class="tips-val">0</span></span></div>
        </div>
        <div class="combo-badge hidden"><i class="ico">${ICONS.flame}</i><span class="combo-val">x1</span></div>
        <div class="fps-badge">-- FPS</div>
      </div>
      <div class="hud-world"></div>
      <div class="hud-toasts"></div>
      <div class="rotate-pill hidden"><i class="ico">${ICONS.rotate}</i><span>En iyi deneyim için telefonu yatay çevirin</span><button type="button" class="rotate-x" aria-label="Kapat">×</button></div>`;
    const q = <T extends HTMLElement>(s: string): T => hudRoot.querySelector(s) as T;
    this.ordersEl = q('.hud-orders');
    this.worldEl = q('.hud-world');
    this.toastEl = q('.hud-toasts');
    this.timeEl = q('.clock-time');
    this.clockBox = q('.clock-pill');
    this.scoreEl = q('.score-val');
    this.tipsEl = q('.tips-val');
    this.comboEl = q('.combo-badge');
    this.comboVal = q('.combo-val');
    this.fpsEl = q('.fps-badge');
    this.rotatePill = q('.rotate-pill');
    (this.rotatePill.querySelector('.rotate-x') as HTMLButtonElement).addEventListener('click', () => {
      this.rotateDismissed = true;
      this.checkRotate();
    });
    window.addEventListener('resize', this.onResize);
    this.checkRotate();
  }

  private checkRotate(): void {
    const portrait = window.innerHeight > window.innerWidth;
    this.rotatePill.classList.toggle('hidden', !portrait || this.rotateDismissed);
  }

  update(state: GameState, project: Projector, fps: number): void {
    if (state.phase !== this.phase) {
      this.phase = state.phase;
      this.renderOverlay(state);
      this.hudRoot.classList.toggle('hud-hidden', state.phase === 'menu');
    }
    const rf = Math.round(fps);
    if (rf !== this.lastFps) {
      this.lastFps = rf;
      this.fpsEl.textContent = `${rf} FPS`;
    }
    this.timeEl.textContent = fmtTime(state.timeRemaining);
    this.clockBox.classList.toggle('urgent', state.phase === 'playing' && state.timeRemaining <= 15);
    this.scoreEl.textContent = String(Math.round(state.score));
    this.tipsEl.textContent = String(Math.round(state.tips));
    const showCombo = state.combo > 1;
    this.comboEl.classList.toggle('hidden', !showCombo);
    if (showCombo) this.comboVal.textContent = `x${state.combo}`;

    this.updateOrders(state.orders);
    this.updateWorld(state.stations, project);
    this.updateToasts(state.events, project);
  }

  private updateOrders(orders: OrderState[]): void {
    const key = orders.map((o) => o.id).join('|');
    if (key !== this.orderKey) {
      this.orderKey = key;
      this.ordersEl.innerHTML = '';
      this.orderEls.clear();
      for (const o of orders) {
        const r = RECIPES[o.recipeId];
        const badges = r.steps.map((s) => `<span class="badge" title="${s.label}">${getIngredientIcon(s.ing, s.prep)}</span>`).join('');
        const root = el(
          'div',
          'ticket',
          `<div class="ticket-pin"></div><div class="ticket-head"><span class="ticket-dish">${getRecipeIcon(o.recipeId)}</span><span class="ticket-name">${r.name}</span></div><div class="ticket-badges">${badges}</div><div class="patience"><div class="patience-fill"></div></div>`,
        );
        this.ordersEl.appendChild(root);
        this.orderEls.set(o.id, { root, fill: root.querySelector('.patience-fill') as HTMLDivElement });
      }
    }
    for (const o of orders) {
      const e = this.orderEls.get(o.id);
      if (!e) continue;
      const ratio = Math.max(0, Math.min(1, o.timeLeft / Math.max(0.001, o.maxTime)));
      e.fill.style.width = `${ratio * 100}%`;
      e.fill.style.background = patienceColor(ratio);
      e.root.classList.toggle('late', ratio <= 0.28);
    }
  }

  private syncOverlay(map: Map<string, StationOverlay>, id: string, make: () => StationOverlay): StationOverlay {
    let o = map.get(id);
    if (!o) {
      o = make();
      this.worldEl.appendChild(o.el);
      map.set(id, o);
    }
    return o;
  }

  private updateWorld(stations: StationState[], project: Projector): void {
    const liveP = new Set<string>();
    const liveB = new Set<string>();
    for (const s of stations) {
      const hasProg = s.progress > 0 && s.progress < 1 && !s.isWarning;
      const p = project(s.gx + 0.5, 1.45, s.gz + 0.5);
      if (hasProg && p.visible) {
        liveP.add(s.id);
        const o = this.syncOverlay(this.progress, s.id, () => {
          const root = el('div', 'world-bar', '<div class="world-bar-fill"></div>');
          return { el: root, fill: root.firstChild as HTMLDivElement };
        });
        const kind = s.type === 'cutting_board' ? 'chop' : s.type === 'stove' ? 'cook' : s.type === 'sink' ? 'wash' : 'chop';
        o.el.dataset.kind = kind;
        o.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
        o.fill.style.width = `${s.progress * 100}%`;
      }
      if (s.isWarning && p.visible) {
        liveB.add(s.id);
        const o = this.syncOverlay(this.burn, s.id, () => {
          const root = el('div', 'burn-badge', `<i class="ico">${ICONS.warning}</i><div class="world-bar burn"><div class="world-bar-fill"></div></div>`);
          return { el: root, fill: root.querySelector('.world-bar-fill') as HTMLDivElement };
        });
        o.el.style.transform = `translate(${p.x}px, ${p.y - 6}px) translate(-50%, -50%)`;
        o.fill.style.width = `${Math.min(1, Math.max(0, s.burnProgress)) * 100}%`;
      }
    }
    this.prune(this.progress, liveP);
    this.prune(this.burn, liveB);
  }

  private prune(map: Map<string, StationOverlay>, live: Set<string>): void {
    for (const [id, o] of map) {
      if (!live.has(id)) {
        o.el.remove();
        map.delete(id);
      }
    }
  }

  private updateToasts(events: GameEvent[], project: Projector): void {
    for (const ev of events) {
      if (this.seenEvents.has(ev.id)) continue;
      this.seenEvents.add(ev.id);
      if (this.firstUpdate) continue;
      const bad = ev.type === 'item_burnt' || ev.type === 'order_expired' || ev.type === 'wrong_dish';
      const t = el('div', `toast ${bad ? 'bad' : 'good'}`);
      t.textContent = ev.text;
      if (ev.x !== undefined && ev.z !== undefined) {
        const p = project(ev.x, 1.8, ev.z);
        if (p.visible) {
          t.style.left = `${p.x}px`;
          t.style.top = `${p.y}px`;
        } else t.classList.add('center');
      } else t.classList.add('center');
      this.toastEl.appendChild(t);
      this.timers.push(window.setTimeout(() => t.remove(), 1800));
    }
    this.firstUpdate = false;
  }

  private renderOverlay(state: GameState): void {
    this.overlayRoot.innerHTML = '';
    if (state.phase === 'playing') {
      this.overlayRoot.classList.remove('active');
      return;
    }
    this.overlayRoot.classList.add('active');
    if (state.phase === 'menu') {
      const cards = (['salad', 'burger'] as RecipeId[])
        .map((id) => {
          const r = RECIPES[id];
          const steps = r.steps
            .map((s, i) => `${i > 0 ? '<span class="plus">+</span>' : ''}<div class="step"><span class="step-ico">${getIngredientIcon(s.ing, s.prep)}</span><span class="step-label">${s.label}</span></div>`)
            .join('');
          return `<div class="recipe-card"><div class="recipe-dish">${getRecipeIcon(id)}</div><div class="recipe-name">${r.name}</div><div class="recipe-steps">${steps}</div><div class="recipe-end"><i class="ico sm">${ICONS.plate}</i> Tabakla <i class="ico sm">${ICONS.bell}</i> Servis</div></div>`;
        })
        .join('');
      const card = el(
        'div',
        'menu-card',
        `<div class="menu-title"><i class="ico chef">${ICONS.chef}</i><h1>Mutfak Co-op</h1></div><p class="menu-sub">Birlikte pişir, servis et, vardiyayı kurtar!</p><div class="recipe-row">${cards}</div><button type="button" class="big-btn start-btn"><i class="ico">${ICONS.play}</i><span>Mutfağı Aç</span></button><p class="menu-hint">Hareket: WASD / Ok tuşları &bull; Eylem: Boşluk / E</p>`,
      );
      (card.querySelector('.start-btn') as HTMLButtonElement).addEventListener('click', () => this.callbacks.onStart());
      this.overlayRoot.appendChild(card);
    } else {
      const card = el(
        'div',
        'menu-card summary',
        `<div class="menu-title"><i class="ico chef">${ICONS.chef}</i><h1>Vardiya Bitti!</h1></div>
        <div class="sum-grid">
          <div class="sum-item"><i class="ico">${ICONS.coin}</i><b>${Math.round(state.score)}</b><span>Puan</span></div>
          <div class="sum-item"><i class="ico">${ICONS.star}</i><b>${Math.round(state.tips)}</b><span>Bahşiş</span></div>
          <div class="sum-item ok"><i class="ico">${ICONS.bell}</i><b>${state.ordersCompleted}</b><span>Tamamlanan Sipariş</span></div>
          <div class="sum-item bad"><i class="ico">${ICONS.warning}</i><b>${state.ordersFailed}</b><span>Kaçırılan Sipariş</span></div>
        </div>
        <button type="button" class="big-btn restart-btn"><i class="ico">${ICONS.replay}</i><span>Tekrar Oyna</span></button>`,
      );
      (card.querySelector('.restart-btn') as HTMLButtonElement).addEventListener('click', () => this.callbacks.onRestart());
      this.overlayRoot.appendChild(card);
    }
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
    this.hudRoot.innerHTML = '';
    this.overlayRoot.innerHTML = '';
    this.hudRoot.classList.remove('hud-root', 'hud-hidden');
    this.overlayRoot.classList.remove('overlay-root', 'active');
  }
}
