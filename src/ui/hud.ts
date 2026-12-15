import './styles.css';
import type {
  ApplianceDefinition,
  ApplianceId,
  CoopLobbyState,
  GameEvent,
  CustomerState,
  GameState,
  LevelDefinition,
  MessState,
  OrderState,
  PlayerProgress,
  RecipeId,
  RestaurantCustomization,
  RunCardId,
  RunMainDish,
  StationState,
  UpgradeDefinition,
  UpgradeId,
} from '../types/game';
import { ICONS, getRecipeIcon } from './icons';
import {
  RECIPE_VIEWS,
  buildCardPickScreen,
  buildCoopScreen,
  buildDesignerScreen,
  buildMenuScreen,
  buildPrepOverlay,
  buildRecipeBookScreen,
  buildRunEndScreen,
  buildRunSetupScreen,
  buildShopScreen,
  buildSummaryScreen,
  renderHeartsHtml,
  type DesignTab,
  type ShopTab,
} from './screens';

function donenessPillHtml(recipeId: RecipeId): string {
  if (recipeId === 'steak_rare') return '<span class="doneness-pill rare">AZ</span>';
  if (recipeId === 'steak_medium') return '<span class="doneness-pill medium">ORTA</span>';
  if (recipeId === 'steak_well') return '<span class="doneness-pill well">İYİ</span>';
  return '';
}

type Projector = (x: number, y: number, z: number) => { x: number; y: number; visible: boolean };

export interface HUDCallbacks {
  onStartLevel: (levelId: number) => void;
  onRestart: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onBuyAppliance: (id: ApplianceId) => void;
  onToggleSound: () => void;
  onBackToMenu: () => void;
  onCreateRoom: (levelId: number) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartCoopMatch: () => void;
  onSelectCoopLevel: (levelId: number) => void;
  onUpdateCustomization: (patch: Partial<RestaurantCustomization>) => void;
  onDesignLevelChange: (levelId: number) => void;
  onResetLevelLayout: (levelId: number) => void;
  onDesignModeChange: (active: boolean, tab: 'layout' | 'decor' | 'chefs', levelId: number) => void;
  onSelectPlacementAppliance: (id: ApplianceId | null) => void;
  onRotateSelectedConveyor: () => void;
  onRemoveSelectedAppliance: () => void;
  onStartRun: (mainDish: RunMainDish, maxHearts: 1 | 3) => void;
  onBeginRunDay: () => void;
  onBuyBlueprint: (offerId: string) => void;
  onRerollBlueprints: () => void;
  onStoreBlueprintInCabinet: (offerId: string) => void;
  onBuyCabinetBlueprint: () => void;
  onSelectRunCard: (cardId: RunCardId) => void;
  onSetCoopConfig: (patch: Partial<{ gameMode: 'classic' | 'roguelite'; runMainDish: RunMainDish; runMaxHearts: 1 | 3 }>) => void;
}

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
  private callbacks: HUDCallbacks;
  private levelEl: HTMLDivElement;
  private heartsEl: HTMLDivElement;
  private custCountEl: HTMLDivElement;
  private custCountVal: HTMLSpanElement;
  private tipsWrapEl: HTMLSpanElement;
  private soundBtn: HTMLButtonElement;
  private coopBadge: HTMLDivElement;
  private soundOn: boolean | null = null;
  private lastLevelLabel = '';
  private lastHeartsKey = '';
  private lastCoopBadge = '';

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

  constructor(hudRoot: HTMLElement, overlayRoot: HTMLElement, callbacks: HUDCallbacks) {
    this.hudRoot = hudRoot;
    this.overlayRoot = overlayRoot;
    this.callbacks = callbacks;
    hudRoot.classList.add('hud-root');
    overlayRoot.classList.add('overlay-root');
    hudRoot.innerHTML = `
      <div class="hud-orders"></div>
      <div class="hud-topright">
        <div class="hud-row">
          <div class="pill level-pill">Sv. 1</div>
          <div class="pill run-hearts-pill hidden" aria-label="Restoran Kalpleri"></div>
          <div class="pill run-cust-pill hidden" aria-label="Müşteri Sayacı"><i class="ico sm">${ICONS.customer}</i><span class="run-cust-val">0 / 0</span></div>
          <button type="button" class="icon-btn hud-recipes" aria-label="Tarifler" title="Tarif Kitabı"><i class="ico">${ICONS.book}</i></button>
          <button type="button" class="icon-btn hud-sound" aria-label="Ses"><i class="ico"></i></button>
          <button type="button" class="icon-btn hud-menu" aria-label="Menü"><i class="ico">${ICONS.back}</i></button>
          <div class="pill clock-pill"><i class="ico">${ICONS.clock}</i><span class="clock-time">0:00</span></div>
          <div class="pill score-pill"><i class="ico">${ICONS.coin}</i><span class="score-val">0</span><span class="tips-wrap"><i class="ico sm">${ICONS.star}</i><span class="tips-val">0</span></span></div>
        </div>
        <div class="combo-badge hidden"><i class="ico">${ICONS.flame}</i><span class="combo-val">x1</span></div>
        <div class="coop-hud-badge hidden"></div>
        <div class="fps-badge">-- FPS</div>
      </div>
      <div class="hud-world"></div>
      <div class="hud-toasts"></div>
      <div class="rotate-pill hidden"><i class="ico">${ICONS.rotatePhone}</i><span>En iyi deneyim için telefonu yatay çevirin</span><button type="button" class="rotate-x" aria-label="Kapat">×</button></div>`;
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
    this.levelEl = q('.level-pill');
    this.heartsEl = q('.run-hearts-pill');
    this.custCountEl = q('.run-cust-pill');
    this.custCountVal = q('.run-cust-val');
    this.tipsWrapEl = q('.tips-wrap');
    this.soundBtn = q('.hud-sound');
    this.coopBadge = q('.coop-hud-badge');
    this.soundBtn.addEventListener('click', () => this.callbacks.onToggleSound());
    q<HTMLButtonElement>('.hud-recipes').addEventListener('click', () => {
      this.recipeBookOpen = !this.recipeBookOpen;
      this.forceOverlay();
    });
    q<HTMLButtonElement>('.hud-menu').addEventListener('click', () => {
      this.recipeBookOpen = false;
      this.callbacks.onBackToMenu();
    });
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

  update(
    state: GameState,
    progress: PlayerProgress,
    levels: LevelDefinition[],
    upgrades: UpgradeDefinition[],
    appliances: ApplianceDefinition[],
    coop: CoopLobbyState,
    project: Projector,
    fps: number,
  ): void {
    this.progressRef = progress;
    this.levelsRef = levels;
    this.upgradesRef = upgrades;
    this.appliancesRef = appliances;
    this.coopRef = coop;
    this.lastState = state;
    if (state.phase !== this.phase) {
      const wasDesign = this.mode === 'design';
      this.phase = state.phase;
      this.recipeBookOpen = false;
      this.mode = state.phase === 'menu' && coop.role !== 'solo' ? 'coop' : 'main';
      if (wasDesign) this.callbacks.onDesignModeChange(false, this.designTab, this.designLevelId);
      this.hudRoot.classList.toggle(
        'hud-hidden',
        state.phase === 'menu' || state.phase === 'prep' || state.phase === 'card_pick' || state.phase === 'gameover' || state.phase === 'franchise',
      );
    }
    if (state.phase === 'menu' && coop.status === 'disconnected' && this.mode === 'main') {
      this.mode = 'coop';
    }
    const runActive = Boolean(state.run?.active);
    const levelLabel = runActive && state.run ? `Gün ${state.run.day} / ${state.run.maxDays}` : `Sv. ${state.levelId}`;
    if (levelLabel !== this.lastLevelLabel) {
      this.lastLevelLabel = levelLabel;
      this.levelEl.textContent = levelLabel;
    }
    this.heartsEl.classList.toggle('hidden', !runActive);
    this.custCountEl.classList.toggle('hidden', !runActive);
    this.tipsWrapEl.classList.toggle('hidden', runActive);
    if (runActive && state.run) {
      const hKey = `${state.run.hearts}/${state.run.maxHearts}`;
      if (hKey !== this.lastHeartsKey) {
        this.lastHeartsKey = hKey;
        this.heartsEl.innerHTML = renderHeartsHtml(state.run.hearts, state.run.maxHearts);
      }
      this.custCountVal.textContent = `${state.run.customersServed} / ${state.run.customersTotal}`;
    }
    if (!this.selectionInit && levels.length > 0) {
      this.selectionInit = true;
      this.selectedLevel = Math.min(progress.unlockedLevel, levels.length);
    }
    if (this.soundOn !== progress.soundEnabled) {
      this.soundOn = progress.soundEnabled;
      (this.soundBtn.firstElementChild as HTMLElement).innerHTML = progress.soundEnabled ? ICONS.soundOn : ICONS.soundOff;
    }
    this.updateCoopBadge(coop);
    this.renderOverlay(state);
    const rf = Math.round(fps);
    if (rf !== this.lastFps) {
      this.lastFps = rf;
      this.fpsEl.textContent = `${rf} FPS`;
    }
    this.timeEl.textContent = fmtTime(state.timeRemaining);
    this.clockBox.classList.toggle('urgent', state.phase === 'playing' && state.timeRemaining <= 15);
    this.scoreEl.textContent = String(Math.round(runActive && state.run ? state.run.runCoins : state.score));
    this.tipsEl.textContent = String(Math.round(state.tips));
    const showCombo = state.combo > 1;
    this.comboEl.classList.toggle('hidden', !showCombo);
    if (showCombo) this.comboVal.textContent = `x${state.combo}`;

    this.updateOrders(state.orders);
    this.updateWorld(state.stations, state.messes, project);
    this.updateBubbles(state.customers, project);
    this.updateToasts(state.events, project);
  }

  private updateOrders(orders: OrderState[]): void {
    const key = orders.map((o) => o.id).join('|');
    if (key !== this.orderKey) {
      this.orderKey = key;
      this.ordersEl.innerHTML = '';
      this.orderEls.clear();
      for (const o of orders) {
        const r = RECIPE_VIEWS[o.recipeId];
        const badges = r.steps.map((s) => `<span class="badge" title="${s.label}">${s.icon}</span>`).join('');
        const dp = donenessPillHtml(o.recipeId);
        const root = el(
          'div',
          'ticket',
          `<div class="ticket-pin"></div><div class="ticket-head"><span class="ticket-dish">${getRecipeIcon(o.recipeId)}</span><span class="ticket-name">${r.name}</span>${dp}</div><div class="ticket-badges">${badges}</div><div class="patience"><div class="patience-fill"></div></div>`,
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

  private updateWorld(stations: StationState[], messes: MessState[], project: Projector): void {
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
        const kind =
          s.type === 'cutting_board' || s.type === 'mixer'
            ? 'chop'
            : s.type === 'stove' || s.type === 'safety_hob'
              ? 'cook'
              : s.type === 'sink' || s.type === 'dishwasher'
                ? 'wash'
                : 'chop';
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
    for (const m of messes ?? []) {
      if (m.progress > 0 && m.progress < 1) {
        const p = project(m.gx + 0.5, 0.55, m.gz + 0.5);
        if (p.visible) {
          const key = `mess_${m.id}`;
          liveP.add(key);
          const o = this.syncOverlay(this.progress, key, () => {
            const root = el('div', 'world-bar', '<div class="world-bar-fill"></div>');
            return { el: root, fill: root.firstChild as HTMLDivElement };
          });
          o.el.dataset.kind = 'clean';
          o.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
          o.fill.style.width = `${m.progress * 100}%`;
        }
      }
    }
    this.prune(this.progress, liveP);
    this.prune(this.burn, liveB);
  }

  private bubbles = new Map<string, { el: HTMLDivElement; fill: HTMLDivElement; icon: HTMLElement; phase: string; recipe: string }>();

  private updateBubbles(customers: CustomerState[], project: Projector): void {
    const live = new Set<string>();
    for (const c of customers) {
      if (c.phase !== 'seated_ordering' && c.phase !== 'seated_waiting' && c.phase !== 'eating') continue;
      const p = project(c.x, 1.55, c.z);
      if (!p.visible) continue;
      live.add(c.id);
      let b = this.bubbles.get(c.id);
      if (!b) {
        const root = el('div', 'cust-bubble', '<i class="cb-ico"></i><div class="cb-bar"><div class="cb-fill"></div></div>');
        this.worldEl.appendChild(root);
        b = { el: root, fill: root.querySelector('.cb-fill') as HTMLDivElement, icon: root.querySelector('.cb-ico') as HTMLElement, phase: '', recipe: '' };
        this.bubbles.set(c.id, b);
      }
      if (b.phase !== c.phase || b.recipe !== c.recipeId) {
        b.phase = c.phase;
        b.recipe = c.recipeId;
        const ordering = c.phase === 'seated_ordering';
        const eating = c.phase === 'eating';
        b.el.classList.toggle('ordering', ordering);
        b.el.classList.toggle('eating', eating);
        if (ordering) {
          b.icon.innerHTML = ICONS.question;
        } else if (eating) {
          b.icon.innerHTML = `${getRecipeIcon(c.recipeId)}<i class="cb-check">${ICONS.check}</i>`;
        } else {
          b.icon.innerHTML = `${getRecipeIcon(c.recipeId)}${donenessPillHtml(c.recipeId)}`;
        }
      }
      b.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
      if (c.phase === 'eating') {
        b.fill.style.width = `${Math.max(0, Math.min(1, c.eatProgress)) * 100}%`;
        b.fill.style.background = '#4cc84a';
        b.el.classList.remove('shake');
      } else {
        const r = Math.max(0, Math.min(1, c.patience / Math.max(0.001, c.maxPatience)));
        b.fill.style.width = `${r * 100}%`;
        b.fill.style.background = patienceColor(r);
        b.el.classList.toggle('shake', r <= 0.25);
      }
    }
    for (const [id, b] of this.bubbles) {
      if (!live.has(id)) {
        b.el.remove();
        this.bubbles.delete(id);
      }
    }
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

  private levelsRef: LevelDefinition[] = [];
  private upgradesRef: UpgradeDefinition[] = [];
  private appliancesRef: ApplianceDefinition[] = [];
  private progressRef: PlayerProgress | null = null;
  private coopRef: CoopLobbyState | null = null;

  private updateCoopBadge(coop: CoopLobbyState): void {
    const key = `${coop.role}|${coop.status}|${coop.roomCode ?? ''}`;
    if (key === this.lastCoopBadge) return;
    this.lastCoopBadge = key;
    if (coop.role === 'solo') {
      this.coopBadge.classList.add('hidden');
      this.coopBadge.classList.remove('disc');
      return;
    }
    this.coopBadge.classList.remove('hidden');
    if (coop.status === 'disconnected') {
      this.coopBadge.classList.add('disc');
      this.coopBadge.innerHTML = `<i class="ico sm">${ICONS.warning}</i><span>Bağlantı Koptu!</span>`;
      return;
    }
    this.coopBadge.classList.remove('disc');
    const isHost = coop.role === 'host';
    const dot = isHost ? 'coral' : 'teal';
    const who = isHost ? 'Şef 1' : 'Şef 2';
    this.coopBadge.innerHTML = `<span class="pdot ${dot}"></span><span>Oda ${coop.roomCode ?? '----'} · ${who}</span>`;
  }

  private overlaySig = '';
  private recipeBookOpen = false;
  private shopTab: ShopTab = 'upgrades';
  private designTab: DesignTab = 'layout';
  private designLevelId = 1;
  private designSelectedLabel: string | null = null;
  private designError: string | null = null;
  private designCanRotate = false;
  private designCanRemove = false;
  private placementAppliance: ApplianceId | null = null;

  isRecipeBookOpen(): boolean {
    return this.recipeBookOpen || this.mode === 'recipes';
  }

  isLayoutDesignerOpen(): boolean {
    return this.mode === 'design' && this.designTab === 'layout';
  }

  isPrepPhaseInteractive(): boolean {
    return this.phase === 'prep' && !this.recipeBookOpen;
  }

  setDesignFeedback(
    selectedLabel: string | null,
    errorMessage: string | null,
    opts?: { canRotate?: boolean; canRemove?: boolean; placementAppliance?: ApplianceId | null },
  ): void {
    this.designSelectedLabel = selectedLabel;
    this.designError = errorMessage;
    this.designCanRotate = opts?.canRotate ?? false;
    this.designCanRemove = opts?.canRemove ?? false;
    if (opts && 'placementAppliance' in opts) {
      this.placementAppliance = opts.placementAppliance ?? null;
    }
    if (this.mode === 'design' && this.designTab === 'layout') {
      this.forceOverlay();
    }
  }

  private renderOverlay(state: GameState): void {
    const progress = this.progressRef;
    const coop = this.coopRef;
    const showInGameBook = state.phase === 'playing' && this.recipeBookOpen;
    if ((state.phase === 'playing' && !showInGameBook) || !progress || !coop) {
      this.overlayRoot.innerHTML = '';
      this.overlayRoot.classList.remove('active', 'designer-live', 'designer-peek', 'prep-live');
      this.overlaySig = '';
      return;
    }

    const isDesign = !showInGameBook && this.mode === 'design' && state.phase === 'menu';
    const isPrep = !showInGameBook && state.phase === 'prep' && Boolean(state.run?.active);
    const isDecorTab = isDesign && this.designTab === 'decor';
    const cust = progress.customization;
    const upg = progress.upgrades;
    const run = state.run;
    const runSig = run
      ? [
          run.active ? 1 : 0,
          run.day,
          run.hearts,
          run.maxHearts,
          Math.round(run.runCoins),
          run.customersServed,
          run.rerollCost,
          run.pendingPlacement ?? '',
          JSON.stringify(run.blueprints),
          JSON.stringify(run.cabinetBlueprint),
          JSON.stringify(run.activeCards ?? []),
          JSON.stringify(run.pendingCards ?? []),
        ].join(':')
      : '';
    const sig = [
      state.phase,
      showInGameBook ? 'in_book' : this.mode,
      this.selectedLevel,
      this.selectedRunDish,
      this.selectedRunHearts,
      this.shopTab,
      this.designTab,
      this.designLevelId,
      this.designSelectedLabel ?? '',
      this.designError ?? '',
      this.designCanRotate ? 1 : 0,
      this.designCanRemove ? 1 : 0,
      this.placementAppliance ?? '',
      progress.coins,
      progress.unlockedLevel,
      progress.soundEnabled ? 1 : 0,
      JSON.stringify(progress.levelStars),
      JSON.stringify(upg),
      JSON.stringify(progress.ownedAppliances ?? {}),
      isDecorTab ? '__decor__' : cust?.restaurantName ?? '',
      cust?.themeOverride ?? '',
      cust?.counterStyle ?? '',
      JSON.stringify(cust?.chefs ?? []),
      coop.role,
      coop.transport,
      coop.status,
      coop.roomCode ?? '',
      coop.guestConnected ? 1 : 0,
      coop.selectedLevelId,
      coop.gameMode,
      coop.runMainDish,
      coop.runMaxHearts,
      coop.errorMessage ?? '',
      state.phase === 'ended' ? `${state.levelId}:${state.score}:${state.tips}:${state.earnedStars}` : '',
      runSig,
      this.levelsRef.length,
      this.appliancesRef.length,
    ].join('|');
    if (sig === this.overlaySig) return;
    this.overlaySig = sig;
    this.overlayRoot.innerHTML = '';
    this.overlayRoot.classList.add('active');
    this.overlayRoot.classList.toggle('designer-live', isDesign && this.designTab === 'layout');
    this.overlayRoot.classList.toggle('designer-peek', isDesign && this.designTab !== 'layout');
    this.overlayRoot.classList.toggle('prep-live', isPrep);

    let node: HTMLElement;
    if (showInGameBook || this.mode === 'recipes') {
      node = buildRecipeBookScreen({
        inGame: showInGameBook,
        onClose: () => {
          this.recipeBookOpen = false;
          if (this.mode === 'recipes') this.setMode('main');
          else this.forceOverlay();
        },
      });
    } else if (state.phase === 'card_pick' && run && run.pendingCards.length > 0) {
      node = buildCardPickScreen({
        run,
        coopRole: coop.role,
        onSelectCard: (cardId) => this.callbacks.onSelectRunCard(cardId),
      });
    } else if (isPrep && run) {
      node = buildPrepOverlay({
        run,
        onBeginDay: () => this.callbacks.onBeginRunDay(),
        onBuyBlueprint: (offerId) => this.callbacks.onBuyBlueprint(offerId),
        onRerollBlueprints: () => this.callbacks.onRerollBlueprints(),
        onStoreBlueprintInCabinet: (offerId) => this.callbacks.onStoreBlueprintInCabinet(offerId),
        onBuyCabinetBlueprint: () => this.callbacks.onBuyCabinetBlueprint(),
        onBackToMenu: () => this.callbacks.onBackToMenu(),
      });
    } else if ((state.phase === 'gameover' || state.phase === 'franchise') && run) {
      node = buildRunEndScreen({
        victory: state.phase === 'franchise',
        run,
        onRetry: () => this.callbacks.onStartRun(run.mainDish, run.maxHearts === 1 ? 1 : 3),
        onMenu: () => this.callbacks.onBackToMenu(),
      });
    } else if (this.mode === 'run_setup' && state.phase === 'menu') {
      node = buildRunSetupScreen({
        selectedDish: this.selectedRunDish,
        selectedHearts: this.selectedRunHearts,
        onSelectDish: (dish) => {
          this.selectedRunDish = dish;
          this.forceOverlay();
        },
        onSelectHearts: (hearts) => {
          this.selectedRunHearts = hearts;
          this.forceOverlay();
        },
        onStart: (mainDish, maxHearts) => {
          this.mode = 'main';
          this.callbacks.onStartRun(mainDish, maxHearts);
        },
        onBack: () => this.setMode('main'),
      });
    } else if (isDesign) {
      node = buildDesignerScreen({
        tab: this.designTab,
        levelId: this.designLevelId,
        levels: this.levelsRef,
        appliances: this.appliancesRef,
        progress,
        selectedLabel: this.designSelectedLabel,
        errorMessage: this.designError,
        selectedCanRotate: this.designCanRotate,
        selectedCanRemove: this.designCanRemove,
        placementAppliance: this.placementAppliance,
        onTabChange: (tab) => {
          this.designTab = tab;
          this.clearDesignSelection();
          this.callbacks.onDesignModeChange(true, tab, this.designLevelId);
          this.forceOverlay();
        },
        onLevelChange: (id) => {
          this.designLevelId = id;
          this.clearDesignSelection();
          this.callbacks.onDesignLevelChange(id);
          this.callbacks.onDesignModeChange(true, this.designTab, id);
          this.forceOverlay();
        },
        onUpdateCustomization: (patch) => this.callbacks.onUpdateCustomization(patch),
        onResetLayout: (id) => {
          this.clearDesignSelection();
          this.callbacks.onResetLevelLayout(id);
          this.forceOverlay();
        },
        onSelectPlacementAppliance: (id) => {
          this.placementAppliance = id;
          this.designSelectedLabel = null;
          this.designCanRotate = false;
          this.designCanRemove = false;
          this.designError = null;
          this.callbacks.onSelectPlacementAppliance(id);
          this.forceOverlay();
        },
        onRotateSelectedConveyor: () => this.callbacks.onRotateSelectedConveyor(),
        onRemoveSelectedAppliance: () => this.callbacks.onRemoveSelectedAppliance(),
        onClose: () => {
          this.clearDesignSelection();
          this.setMode('main');
        },
      });
    } else if (this.mode === 'shop') {
      node = buildShopScreen({
        tab: this.shopTab,
        progress,
        upgrades: this.upgradesRef,
        appliances: this.appliancesRef,
        onTabChange: (tab) => {
          this.shopTab = tab;
          this.forceOverlay();
        },
        onBuy: (id) => this.callbacks.onBuyUpgrade(id),
        onBuyAppliance: (id) => this.callbacks.onBuyAppliance(id),
        onBack: () => this.setMode('main'),
      });
    } else if (this.mode === 'coop') {
      node = buildCoopScreen({
        lobby: coop,
        levels: this.levelsRef,
        progress,
        onCreateRoom: (id) => this.callbacks.onCreateRoom(id),
        onJoinRoom: (code) => this.callbacks.onJoinRoom(code),
        onLeaveRoom: () => this.callbacks.onLeaveRoom(),
        onStartMatch: () => this.callbacks.onStartCoopMatch(),
        onSelectLevel: (id) => this.callbacks.onSelectCoopLevel(id),
        onSetCoopConfig: (patch) => this.callbacks.onSetCoopConfig(patch),
        onBack: () => {
          if (coop.role !== 'solo') this.callbacks.onLeaveRoom();
          this.setMode('main');
        },
      });
    } else if (state.phase === 'menu') {
      node = buildMenuScreen({
        levels: this.levelsRef,
        progress,
        selected: this.selectedLevel,
        onSelect: (id) => {
          this.selectedLevel = id;
          this.forceOverlay();
        },
        onPlay: (id) => this.callbacks.onStartLevel(id),
        onOpenRunSetup: () => this.setMode('run_setup'),
        onRecipes: () => this.setMode('recipes'),
        onDesign: () => {
          this.designLevelId = this.selectedLevel || 1;
          this.designTab = 'layout';
          this.designSelectedLabel = null;
          this.designError = null;
          this.setMode('design');
        },
        onShop: () => this.setMode('shop'),
        onCoop: () => this.setMode('coop'),
        onToggleSound: () => this.callbacks.onToggleSound(),
      });
    } else {
      const hasNext = this.levelsRef.some((l) => l.id === state.levelId + 1);
      node = buildSummaryScreen({
        state,
        hasNext,
        coopRole: coop.role,
        onNext: () => this.callbacks.onStartLevel(state.levelId + 1),
        onRestart: () => this.callbacks.onRestart(),
        onShop: () => this.setMode('shop'),
        onMenu: () => this.callbacks.onBackToMenu(),
        onLeaveRoom: () => {
          this.callbacks.onLeaveRoom();
          this.callbacks.onBackToMenu();
        },
      });
    }
    this.overlayRoot.appendChild(node);
  }

  private mode: 'main' | 'shop' | 'coop' | 'recipes' | 'design' | 'run_setup' = 'main';
  private selectedLevel = 1;
  private selectedRunDish: RunMainDish = 'steak';
  private selectedRunHearts: 1 | 3 = 3;
  private selectionInit = false;
  private lastState: GameState | null = null;

  private clearDesignSelection(): void {
    this.designSelectedLabel = null;
    this.designError = null;
    this.designCanRotate = false;
    this.designCanRemove = false;
    if (this.placementAppliance !== null) {
      this.placementAppliance = null;
      this.callbacks.onSelectPlacementAppliance(null);
    }
  }

  private setMode(m: 'main' | 'shop' | 'coop' | 'recipes' | 'design' | 'run_setup'): void {
    const prev = this.mode;
    this.mode = m;
    if (m === 'design' && prev !== 'design') {
      this.callbacks.onDesignModeChange(true, this.designTab, this.designLevelId);
    } else if (prev === 'design' && m !== 'design') {
      this.callbacks.onDesignModeChange(false, this.designTab, this.designLevelId);
    }
    this.forceOverlay();
  }

  private forceOverlay(): void {
    this.overlaySig = '';
    if (this.lastState) this.renderOverlay(this.lastState);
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

