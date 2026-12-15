import type {
  ApplianceDefinition,
  ApplianceId,
  ChefColorId,
  ChefHatStyle,
  CoopLobbyState,
  CoopRole,
  CounterStyle,
  FloorTheme,
  GameState,
  LevelDefinition,
  PlayerProgress,
  RecipeId,
  RestaurantCustomization,
  UpgradeDefinition,
  UpgradeId,
} from '../types/game';
import { ICONS, getApplianceIcon, getIngredientIcon, getRecipeIcon, getUpgradeIcon } from './icons';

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
  steak: {
    name: 'Izgara Biftek',
    steps: [{ icon: ing('steak', 'cooked'), label: 'Bifteği pişir' }],
  },
  pizza: {
    name: 'Odun Ateşi Pizza',
    steps: [
      { icon: ing('dough', 'chopped'), label: 'Hamuru aç' },
      { icon: ing('tomato', 'chopped'), label: 'Domates doğra' },
      { icon: ing('cheese', 'chopped'), label: 'Peynir doğra' },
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
  onCoop: () => void;
  onRecipes: () => void;
  onDesign: () => void;
  onToggleSound: () => void;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
  const titleText = escapeHtml(o.progress.customization?.restaurantName?.trim() || 'Mutfak Co-op');
  const root = make(
    'menu-card screen wide',
    `<div class="scr-top">
        <div class="menu-title"><i class="ico chef">${ICONS.chef}</i><h1>${titleText}</h1></div>
        <div class="scr-tools">
          <div class="pill"><i class="ico">${ICONS.coin}</i><span>${Math.round(o.progress.coins)}</span></div>
          <button type="button" class="icon-btn" data-act="sound" aria-label="Ses"><i class="ico">${o.progress.soundEnabled ? ICONS.soundOn : ICONS.soundOff}</i></button>
          <button type="button" class="small-btn" data-act="recipes"><i class="ico sm">${ICONS.book}</i><span>Tarifler</span></button>
          <button type="button" class="small-btn design-btn" data-act="design"><i class="ico sm">${ICONS.paint}</i><span>Tasarla</span></button>
          <button type="button" class="small-btn" data-act="shop"><i class="ico sm">${ICONS.shop}</i><span>Yükseltmeler</span></button>
          <button type="button" class="small-btn coop-btn" data-act="coop"><i class="ico sm">${ICONS.coop}</i><span>Co-op</span></button>
        </div>
      </div>
      <div class="lvl-row">${cards}</div>
      <button type="button" class="big-btn start-btn" data-act="play"><i class="ico">${ICONS.play}</i><span>Mutfağı Aç${sel ? ` &middot; ${sel.name}` : ''}</span></button>`,
  );
  on(root, '.lvl-card', (e) => o.onSelect(Number(e.dataset.id)));
  on(root, '[data-act="play"]', () => o.onPlay(o.selected));
  on(root, '[data-act="recipes"]', () => o.onRecipes());
  on(root, '[data-act="design"]', () => o.onDesign());
  on(root, '[data-act="shop"]', () => o.onShop());
  on(root, '[data-act="coop"]', () => o.onCoop());
  on(root, '[data-act="sound"]', () => o.onToggleSound());
  return root;
}

export type ShopTab = 'upgrades' | 'appliances';

export interface ShopOptions {
  tab: ShopTab;
  progress: PlayerProgress;
  upgrades: UpgradeDefinition[];
  appliances: ApplianceDefinition[];
  onTabChange: (tab: ShopTab) => void;
  onBuy: (id: UpgradeId) => void;
  onBuyAppliance: (id: ApplianceId) => void;
  onBack: () => void;
}

export function buildShopScreen(o: ShopOptions): HTMLElement {
  const isApps = o.tab === 'appliances';
  const cards = isApps
    ? o.appliances
        .map((a) => {
          const owned = o.progress.ownedAppliances?.[a.id] ?? 0;
          const can = o.progress.coins >= a.cost;
          return `<div class="up-card app-card">
            <div class="up-ico">${getApplianceIcon(a.id)}</div>
            <div class="up-name">${escapeHtml(a.name)}</div>
            <div class="up-desc">${escapeHtml(a.description)}</div>
            <div class="app-owned">Sahip: <b>${owned}</b></div>
            <button type="button" class="small-btn buy app-buy" data-app="${a.id}" ${can ? '' : 'disabled'}>
              <i class="ico sm">${ICONS.coin}</i><span>${a.cost}</span>
            </button>
          </div>`;
        })
        .join('')
    : o.upgrades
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
            <button type="button" class="small-btn buy up-buy${maxed ? ' maxed' : ''}" data-id="${u.id}" ${can ? '' : 'disabled'}>
              ${maxed ? '<span>MAKS</span>' : `<i class="ico sm">${ICONS.coin}</i><span>${cost}</span>`}
            </button>
          </div>`;
        })
        .join('');
  const root = make(
    'menu-card screen wide shop-screen',
    `<div class="scr-top">
        <div class="menu-title"><i class="ico chef">${ICONS.shop}</i><h1>Mağaza</h1></div>
        <div class="shop-tabs">
          <button type="button" class="des-tab${!isApps ? ' sel' : ''}" data-stab="upgrades"><i class="ico sm">${ICONS.star}</i><span>Yükseltmeler</span></button>
          <button type="button" class="des-tab${isApps ? ' sel' : ''}" data-stab="appliances"><i class="ico sm">${ICONS.conveyor}</i><span>Otomasyon Planları</span></button>
        </div>
        <div class="scr-tools"><div class="pill"><i class="ico">${ICONS.coin}</i><span>${Math.round(o.progress.coins)}</span></div></div>
      </div>
      <div class="up-row${isApps ? ' app-row' : ''}">${cards}</div>
      <button type="button" class="big-btn back-btn" data-act="back"><i class="ico">${ICONS.back}</i><span>Geri</span></button>`,
  );
  on(root, '[data-stab]', (e) => o.onTabChange(e.dataset.stab as ShopTab));
  on(root, '.up-buy', (e) => o.onBuy(e.dataset.id as UpgradeId));
  on(root, '.app-buy', (e) => o.onBuyAppliance(e.dataset.app as ApplianceId));
  on(root, '[data-act="back"]', () => o.onBack());
  return root;
}

export interface CoopOptions {
  lobby: CoopLobbyState;
  levels: LevelDefinition[];
  progress: PlayerProgress;
  onCreateRoom: (levelId: number) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartMatch: () => void;
  onSelectLevel: (levelId: number) => void;
  onBack: () => void;
}

export function buildCoopScreen(o: CoopOptions): HTMLElement {
  const { lobby, levels, progress } = o;
  const transportLabel = lobby.transport === 'firebase' ? 'Çevrimiçi · Firebase' : 'Yerel Test · Çift Sekme';
  const transportCls = lobby.transport === 'firebase' ? 'online' : 'local';

  let body = '';
  if (lobby.status === 'disconnected') {
    body = `<div class="coop-panel center-panel">
      <div class="coop-warn"><i class="ico">${ICONS.warning}</i><span>Diğer şefin bağlantısı koptu</span></div>
      <div class="btn-row">
        <button type="button" class="big-btn restart-btn" data-act="leave"><i class="ico">${ICONS.coop}</i><span>Lobiye Dön</span></button>
        <button type="button" class="small-btn" data-act="back"><i class="ico sm">${ICONS.back}</i><span>Menü</span></button>
      </div>
    </div>`;
  } else if (lobby.role === 'host' && (lobby.status === 'waiting' || lobby.status === 'ready' || lobby.status === 'connecting')) {
    const canStart = lobby.guestConnected || lobby.status === 'ready';
    const lvlBtns = levels
      .map((l) => {
        const locked = l.id > progress.unlockedLevel;
        const active = l.id === lobby.selectedLevelId;
        return `<button type="button" class="mini-lvl${active ? ' sel' : ''}${locked ? ' locked' : ''}" data-lvl="${l.id}" ${locked ? 'disabled' : ''}><span>${l.id}</span><small>${l.name}</small></button>`;
      })
      .join('');
    body = `<div class="coop-room">
      <div class="coop-room-top">
        <div class="code-card">
          <span class="code-lbl">Oda Kodu</span>
          <div class="code-row">
            <span class="code-val">${lobby.roomCode ?? '----'}</span>
            <button type="button" class="small-btn copy-btn" data-act="copy"><i class="ico sm">${ICONS.copy}</i><span class="copy-txt">Kopyala</span></button>
          </div>
        </div>
        <div class="slots-col">
          <div class="player-slot coral ready"><span class="pdot coral"></span><span>Şef 1 (Mercan · Hazır)</span></div>
          <div class="player-slot teal${lobby.guestConnected ? ' ready' : ' waiting'}"><span class="pdot teal"></span><span>${lobby.guestConnected ? 'Şef 2 (Turkuaz · Bağlandı)' : 'Şef 2 (Turkuaz · Bekleniyor...)'}</span></div>
        </div>
      </div>
      <div class="mini-lvls">${lvlBtns}</div>
      <div class="btn-row">
        <button type="button" class="big-btn" data-act="start" ${canStart ? '' : 'disabled'}><i class="ico">${ICONS.play}</i><span>Vardiyayı Başlat</span></button>
        <button type="button" class="small-btn leave-btn" data-act="leave"><i class="ico sm">${ICONS.leave}</i><span>Odadan Çık</span></button>
      </div>
    </div>`;
  } else if (lobby.role === 'guest' && (lobby.status === 'waiting' || lobby.status === 'ready' || lobby.status === 'connecting')) {
    const lvl = levels.find((l) => l.id === lobby.selectedLevelId);
    body = `<div class="coop-panel center-panel">
      <div class="guest-info">
        <div class="code-card compact"><span class="code-lbl">Bağlı Oda</span><span class="code-val">${lobby.roomCode ?? '----'}</span></div>
        <div class="slots-col">
          <div class="player-slot teal ready"><span class="pdot teal"></span><span>Şef 2 (Turkuaz · Bağlandı)</span></div>
          <div class="guest-lvl">Seçili Bölüm: <b>${lvl ? `${lvl.id}. ${lvl.name}` : `Seviye ${lobby.selectedLevelId}`}</b></div>
        </div>
      </div>
      <div class="wait-pill">Şef 1'in vardiyayı başlatması bekleniyor...</div>
      <button type="button" class="small-btn leave-btn" data-act="leave"><i class="ico sm">${ICONS.leave}</i><span>Odadan Çık</span></button>
    </div>`;
  } else {
    const err = lobby.errorMessage ? `<div class="coop-err">${lobby.errorMessage}</div>` : '';
    body = `<div class="coop-grid">
      <div class="coop-card">
        <div class="coop-card-head"><span class="pdot coral"></span><h2>Oda Kur</h2><span class="role-tag coral">Şef 1 · Mercan</span></div>
        <p class="coop-desc">4 haneli kod oluştur, arkadaşınla aynı mutfakta pişir.</p>
        <button type="button" class="big-btn" data-act="create"><i class="ico">${ICONS.play}</i><span>4 Haneli Oda Aç</span></button>
      </div>
      <div class="coop-card">
        <div class="coop-card-head"><span class="pdot teal"></span><h2>Odaya Katıl</h2><span class="role-tag teal">Şef 2 · Turkuaz</span></div>
        <div class="join-row">
          <input type="text" class="code-input" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="4829" autocomplete="off" aria-label="4 Haneli Oda Kodu" />
          <button type="button" class="big-btn coop-join-btn" data-act="join"><i class="ico">${ICONS.next}</i><span>Katıl</span></button>
        </div>
        ${err}
      </div>
    </div>`;
  }

  const root = make(
    'menu-card screen wide coop-screen',
    `<div class="scr-top">
      <div class="menu-title"><i class="ico chef">${ICONS.coop}</i><h1>2 Kişilik Co-op</h1></div>
      <div class="scr-tools">
        <div class="transport-badge ${transportCls}"><i class="ico sm">${ICONS.wifi}</i><span>${transportLabel}</span></div>
        <button type="button" class="small-btn" data-act="back"><i class="ico sm">${ICONS.back}</i><span>Geri</span></button>
      </div>
    </div>
    ${body}`,
  );

  on(root, '[data-act="back"]', () => o.onBack());
  on(root, '[data-act="create"]', () => o.onCreateRoom(lobby.selectedLevelId || Math.min(progress.unlockedLevel, levels.length) || 1));
  on(root, '[data-act="leave"]', () => o.onLeaveRoom());
  on(root, '[data-act="start"]', () => o.onStartMatch());
  on(root, '.mini-lvl', (e) => o.onSelectLevel(Number(e.dataset.lvl)));

  const input = root.querySelector<HTMLInputElement>('.code-input');
  const submitJoin = (): void => {
    const code = (input?.value ?? '').replace(/\D/g, '').slice(0, 4);
    o.onJoinRoom(code);
  };
  if (input) {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 4);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitJoin();
      }
    });
  }
  on(root, '[data-act="join"]', submitJoin);

  on(root, '[data-act="copy"]', (btn) => {
    const code = lobby.roomCode ?? '';
    if (!code) return;
    const txt = btn.querySelector('.copy-txt');
    const done = (): void => {
      if (txt) txt.textContent = 'Kopyalandı!';
      window.setTimeout(() => {
        if (txt) txt.textContent = 'Kopyala';
      }, 1500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(done).catch(done);
    } else {
      done();
    }
  });

  return root;
}

export interface SummaryOptions {
  state: GameState;
  hasNext: boolean;
  coopRole: CoopRole;
  onNext: () => void;
  onRestart: () => void;
  onShop: () => void;
  onMenu: () => void;
  onLeaveRoom: () => void;
}

export function buildSummaryScreen(o: SummaryOptions): HTMLElement {
  const s = o.state;
  const earned = Math.round(s.score + s.tips);
  const showNext = o.hasNext && s.earnedStars >= 1;
  const isGuest = o.coopRole === 'guest';
  const actions = isGuest
    ? `<div class="wait-pill">Host bekleniyor...</div>
       <button type="button" class="small-btn" data-act="shop"><i class="ico sm">${ICONS.shop}</i><span>Yükseltmeler</span></button>
       <button type="button" class="small-btn leave-btn" data-act="leave"><i class="ico sm">${ICONS.leave}</i><span>Odadan Çık</span></button>`
    : `<button type="button" class="small-btn" data-act="shop"><i class="ico sm">${ICONS.shop}</i><span>Yükseltmeler</span></button>
       <button type="button" class="small-btn" data-act="menu"><i class="ico sm">${ICONS.back}</i><span>Menü</span></button>
       <button type="button" class="big-btn restart-btn" data-act="restart"><i class="ico">${ICONS.replay}</i><span>Tekrar Oyna</span></button>
       ${showNext ? `<button type="button" class="big-btn" data-act="next"><i class="ico">${ICONS.next}</i><span>Sonraki Seviye</span></button>` : ''}`;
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
      <div class="btn-row">${actions}</div>`,
  );
  on(root, '[data-act="shop"]', () => o.onShop());
  on(root, '[data-act="menu"]', () => o.onMenu());
  on(root, '[data-act="restart"]', () => o.onRestart());
  on(root, '[data-act="next"]', () => o.onNext());
  on(root, '[data-act="leave"]', () => o.onLeaveRoom());
  return root;
}

export interface RecipeBookOptions {
  inGame: boolean;
  onClose: () => void;
}

interface RecipeGuide {
  id: RecipeId;
  reward: number;
  flow: { icon: string; label: string }[];
}

const RECIPE_GUIDES: RecipeGuide[] = [
  {
    id: 'salad',
    reward: 40,
    flow: [
      { icon: ing('lettuce', 'chopped'), label: 'Marul' },
      { icon: ing('tomato', 'chopped'), label: 'Domates' },
      { icon: ICONS.plate, label: 'Tabak' },
    ],
  },
  {
    id: 'steak',
    reward: 55,
    flow: [
      { icon: ing('steak', 'raw'), label: 'Çiğ Et' },
      { icon: ICONS.flame, label: 'Ocak' },
      { icon: ICONS.plate, label: 'Tabak' },
    ],
  },
  {
    id: 'soup',
    reward: 60,
    flow: [
      { icon: ing('tomato', 'chopped'), label: '3× Domates' },
      { icon: ICONS.pot, label: 'Tencere/Ocak' },
      { icon: ICONS.plate, label: 'Tabak' },
    ],
  },
  {
    id: 'burger',
    reward: 65,
    flow: [
      { icon: ing('bun', 'raw'), label: 'Ekmek' },
      { icon: ing('meat', 'cooked'), label: 'Et→Ocak' },
      { icon: ing('lettuce', 'chopped'), label: 'Marul' },
    ],
  },
  {
    id: 'pizza',
    reward: 80,
    flow: [
      { icon: ing('dough', 'cooked'), label: 'Hamur→Aç→Ocak' },
      { icon: ing('tomato', 'chopped'), label: 'Domates' },
      { icon: ing('cheese', 'chopped'), label: 'Peynir' },
    ],
  },
  {
    id: 'cheeseburger',
    reward: 85,
    flow: [
      { icon: ing('bun', 'raw'), label: 'Ekmek' },
      { icon: ing('meat', 'cooked'), label: 'Köfte' },
      { icon: ing('cheese', 'chopped'), label: 'Peynir' },
      { icon: ing('tomato', 'chopped'), label: 'Domates' },
    ],
  },
];
export function buildRecipeBookScreen(o: RecipeBookOptions): HTMLElement {
  const cards = RECIPE_GUIDES.map((g) => {
    const steps = g.flow
      .map(
        (st, idx) =>
          `${idx > 0 ? '<span class="rbook-arr">&rarr;</span>' : ''}<div class="rbook-step"><span class="rbook-ico">${st.icon}</span><span class="rbook-lbl">${st.label}</span></div>`,
      )
      .join('');
    return `<div class="rbook-card">
      <div class="rbook-head">
        <span class="rbook-dish">${getRecipeIcon(g.id)}</span>
        <span class="rbook-name">${RECIPE_VIEWS[g.id].name}</span>
        <span class="rbook-coin"><i class="ico sm">${ICONS.coin}</i>+${g.reward}</span>
      </div>
      <div class="rbook-flow">${steps}</div>
    </div>`;
  }).join('');

  const root = make(
    'menu-card screen wide rbook-screen',
    `<div class="scr-top">
      <div class="menu-title"><i class="ico chef">${ICONS.book}</i><h1>Tarif Kitabı</h1></div>
      <button type="button" class="big-btn rbook-close" data-act="close"><i class="ico">${o.inGame ? ICONS.play : ICONS.check}</i><span>${o.inGame ? 'Devam Et' : 'Kapat'}</span></button>
    </div>
    <div class="rbook-grid">${cards}</div>
    <div class="rbook-tips">
      <div class="tip-pill"><i class="ico sm">${ICONS.warning}</i><span>Ocakta yanma uyarısı &rarr; hemen al, yanarsa</span><i class="ico sm">${ICONS.trash}</i><span>Çöp</span></div>
      <div class="tip-pill"><i class="ico sm">${ICONS.customer}</i><span>Yemeği doğrudan müşterinin masasına servis et</span></div>
      <div class="tip-pill"><i class="ico sm">${ICONS.dirtyPlate}</i><span>Masadaki kirli tabağı al &rarr;</span><i class="ico sm">${ICONS.water}</i><span>Lavaboda yıka</span></div>
    </div>`,
  );
  on(root, '[data-act="close"]', () => o.onClose());
  return root;
}

export type DesignTab = 'layout' | 'decor' | 'chefs';

export interface DesignerOptions {
  tab: DesignTab;
  levelId: number;
  levels: LevelDefinition[];
  appliances: ApplianceDefinition[];
  progress: PlayerProgress;
  selectedLabel: string | null;
  errorMessage: string | null;
  selectedCanRotate: boolean;
  selectedCanRemove: boolean;
  placementAppliance: ApplianceId | null;
  onTabChange: (tab: DesignTab) => void;
  onLevelChange: (levelId: number) => void;
  onUpdateCustomization: (patch: Partial<RestaurantCustomization>) => void;
  onResetLayout: (levelId: number) => void;
  onSelectPlacementAppliance: (id: ApplianceId | null) => void;
  onRotateSelectedConveyor: () => void;
  onRemoveSelectedAppliance: () => void;
  onClose: () => void;
}

const THEME_CHOICES: { id: FloorTheme | 'level'; label: string; c1: string; c2: string }[] = [
  { id: 'level', label: 'Seviye', c1: '#f4e8d1', c2: '#d6a76a' },
  { id: 'bistro', label: 'Bistro', c1: '#f5ead6', c2: '#d9c4a1' },
  { id: 'terracotta', label: 'Terakota', c1: '#f5e6d8', c2: '#cf7452' },
  { id: 'diner', label: 'Diner', c1: '#f7ecec', c2: '#b83b3b' },
  { id: 'sage', label: 'Adaçayı', c1: '#eef2e6', c2: '#7ea172' },
  { id: 'royal', label: 'Kraliyet', c1: '#f3efe4', c2: '#394f78' },
];

const COUNTER_CHOICES: { id: CounterStyle; label: string; top: string; base: string }[] = [
  { id: 'oak', label: 'Meşe', top: '#d6a76a', base: '#f3e7d0' },
  { id: 'walnut', label: 'Ceviz', top: '#6d472d', base: '#d9c6a9' },
  { id: 'marble', label: 'Mermer', top: '#f4f6f8', base: '#cfd6de' },
  { id: 'mint', label: 'Nane', top: '#e7d3b0', base: '#8dd3be' },
];

const CHEF_COLORS: { id: ChefColorId; label: string; hex: string }[] = [
  { id: 'coral', label: 'Mercan', hex: '#ff6b5b' },
  { id: 'teal', label: 'Turkuaz', hex: '#2ec4b6' },
  { id: 'lavender', label: 'Lavanta', hex: '#9b72cf' },
  { id: 'gold', label: 'Altın', hex: '#e9b44c' },
  { id: 'forest', label: 'Orman', hex: '#3fa34d' },
  { id: 'rose', label: 'Gül', hex: '#e76f9a' },
];

const HAT_CHOICES: { id: ChefHatStyle; label: string; icon: string }[] = [
  { id: 'toque', label: 'Şef Şapkası', icon: ICONS.hatToque },
  { id: 'bandana', label: 'Bandana', icon: ICONS.hatBandana },
  { id: 'crown', label: 'Kral Tacı', icon: ICONS.hatCrown },
];

export function buildDesignerScreen(o: DesignerOptions): HTMLElement {
  const cust = o.progress.customization;
  const lvlBtns = o.levels
    .map((l) => `<button type="button" class="des-lvl${l.id === o.levelId ? ' sel' : ''}" data-lvl="${l.id}">${l.id}</button>`)
    .join('');

  const topBar = `<div class="des-bar des-top">
    <div class="des-tabs">
      <button type="button" class="des-tab${o.tab === 'layout' ? ' sel' : ''}" data-tab="layout"><i class="ico sm">${ICONS.swap}</i><span>Yerleşim</span></button>
      <button type="button" class="des-tab${o.tab === 'decor' ? ' sel' : ''}" data-tab="decor"><i class="ico sm">${ICONS.paint}</i><span>Dekor</span></button>
      <button type="button" class="des-tab${o.tab === 'chefs' ? ' sel' : ''}" data-tab="chefs"><i class="ico sm">${ICONS.chef}</i><span>Şefler</span></button>
    </div>
    <div class="des-lvls"><span class="des-lvls-lbl">Sv.</span>${lvlBtns}</div>
    <button type="button" class="small-btn save-btn" data-act="close"><i class="ico sm">${ICONS.check}</i><span>Kaydet &amp; Çık</span></button>
  </div>`;

  let bodyHtml = '';
  if (o.tab === 'layout') {
    const activeApp = o.placementAppliance ? o.appliances.find((a) => a.id === o.placementAppliance) : null;
    const hintIcon = o.placementAppliance ? getApplianceIcon(o.placementAppliance) : ICONS.swap;
    const hint = o.placementAppliance
      ? `<b>${escapeHtml(activeApp?.name ?? o.placementAppliance)}</b> &middot; Yerleştirmek için boş tezgâha dokun`
      : o.selectedLabel
        ? `Seçili: <b>${escapeHtml(o.selectedLabel)}</b> &middot; 2. karoya dokun`
        : 'Yer değiştirmek için 3D mutfakta 2 karoya dokun';
    const err = o.errorMessage ? `<span class="des-err">${escapeHtml(o.errorMessage)}</span>` : '';
    const rotateBtn = o.selectedCanRotate
      ? `<button type="button" class="small-btn rotate-btn" data-act="rotate-conv"><i class="ico sm">${ICONS.rotate}</i><span>Döndür</span></button>`
      : '';
    const removeBtn = o.selectedCanRemove
      ? `<button type="button" class="small-btn remove-btn" data-act="remove-app"><i class="ico sm">${ICONS.remove}</i><span>Kaldır</span></button>`
      : '';
    const palettePills = o.appliances
      .map((a) => {
        const count = o.progress.ownedAppliances?.[a.id] ?? 0;
        const active = o.placementAppliance === a.id;
        const disabled = count <= 0 && !active;
        return `<button type="button" class="bp-pill${active ? ' sel' : ''}${count <= 0 ? ' empty' : ''}" data-bp="${a.id}" ${disabled ? 'disabled' : ''} title="${escapeHtml(a.description)}">
          <i class="ico sm">${getApplianceIcon(a.id)}</i>
          <span class="bp-name">${escapeHtml(a.name)}</span>
          <span class="bp-cnt">${count}</span>
        </button>`;
      })
      .join('');
    bodyHtml = `<div class="des-bar des-bottom des-bottom-col">
      <div class="des-bottom-top">
        <div class="des-hint"><i class="ico sm">${hintIcon}</i><span class="des-hint-txt">${hint}</span>${err}</div>
        <div class="des-actions">${rotateBtn}${removeBtn}<button type="button" class="small-btn reset-btn" data-act="reset"><i class="ico sm">${ICONS.reset}</i><span>Sıfırla</span></button></div>
      </div>
      <div class="des-palette"><span class="des-pal-lbl">Alet Çantası</span><div class="bp-list">${palettePills}</div></div>
    </div>`;
  } else if (o.tab === 'decor') {
    const themes = THEME_CHOICES.map(
      (t) =>
        `<button type="button" class="swatch-btn${cust.themeOverride === t.id ? ' sel' : ''}" data-theme="${t.id}"><span class="swatch-dual" style="background:linear-gradient(135deg,${t.c1} 50%,${t.c2} 50%)"></span><span>${t.label}</span></button>`,
    ).join('');
    const counters = COUNTER_CHOICES.map(
      (c) =>
        `<button type="button" class="swatch-btn${cust.counterStyle === c.id ? ' sel' : ''}" data-counter="${c.id}"><span class="swatch-dual" style="background:linear-gradient(180deg,${c.top} 45%,${c.base} 45%)"></span><span>${c.label}</span></button>`,
    ).join('');
    bodyHtml = `<div class="des-panel">
      <div class="des-row">
        <label class="des-lbl" for="rest-name-input">Restoran Adı</label>
        <input id="rest-name-input" type="text" class="name-input" maxlength="22" value="${escapeHtml(cust.restaurantName)}" placeholder="Bizim Mutfak" autocomplete="off" />
      </div>
      <div class="des-row">
        <span class="des-lbl">Zemin &amp; Tente Teması</span>
        <div class="swatch-row">${themes}</div>
      </div>
      <div class="des-row">
        <span class="des-lbl">Tezgâh Stili</span>
        <div class="swatch-row">${counters}</div>
      </div>
    </div>`;
  } else {
    const chefCards = ([0, 1] as const)
      .map((idx) => {
        const c = cust.chefs[idx];
        const colors = CHEF_COLORS.map(
          (col) =>
            `<button type="button" class="color-dot${c.color === col.id ? ' sel' : ''}" data-chef="${idx}" data-color="${col.id}" title="${col.label}" style="background:${col.hex}" aria-label="${col.label}"></button>`,
        ).join('');
        const hats = HAT_CHOICES.map(
          (h) =>
            `<button type="button" class="hat-btn${c.hat === h.id ? ' sel' : ''}" data-chef="${idx}" data-hat="${h.id}"><i class="ico">${h.icon}</i><span>${h.label}</span></button>`,
        ).join('');
        return `<div class="chef-des-card">
          <div class="chef-des-title">Şef ${idx + 1}</div>
          <div class="color-row">${colors}</div>
          <div class="hat-row">${hats}</div>
        </div>`;
      })
      .join('');
    bodyHtml = `<div class="des-panel chefs-panel">${chefCards}</div>`;
  }

  const root = make(`designer-shell tab-${o.tab}`, `${topBar}${bodyHtml}`);

  on(root, '[data-act="close"]', () => o.onClose());
  on(root, '[data-act="reset"]', () => o.onResetLayout(o.levelId));
  on(root, '[data-act="rotate-conv"]', () => o.onRotateSelectedConveyor());
  on(root, '[data-act="remove-app"]', () => o.onRemoveSelectedAppliance());
  on(root, '.bp-pill', (e) => {
    const id = e.dataset.bp as ApplianceId;
    o.onSelectPlacementAppliance(o.placementAppliance === id ? null : id);
  });
  on(root, '.des-tab', (e) => o.onTabChange(e.dataset.tab as DesignTab));
  on(root, '.des-lvl', (e) => o.onLevelChange(Number(e.dataset.lvl)));
  on(root, '[data-theme]', (e) => o.onUpdateCustomization({ themeOverride: e.dataset.theme as FloorTheme | 'level' }));
  on(root, '[data-counter]', (e) => o.onUpdateCustomization({ counterStyle: e.dataset.counter as CounterStyle }));

  const nameInput = root.querySelector<HTMLInputElement>('.name-input');
  if (nameInput) {
    nameInput.addEventListener('input', () => {
      o.onUpdateCustomization({ restaurantName: nameInput.value.slice(0, 22) });
    });
  }

  on(root, '[data-color]', (e) => {
    const idx = Number(e.dataset.chef) as 0 | 1;
    const color = e.dataset.color as ChefColorId;
    const next: [typeof cust.chefs[0], typeof cust.chefs[1]] = [{ ...cust.chefs[0] }, { ...cust.chefs[1] }];
    next[idx].color = color;
    o.onUpdateCustomization({ chefs: next });
  });

  on(root, '[data-hat]', (e) => {
    const idx = Number(e.dataset.chef) as 0 | 1;
    const hat = e.dataset.hat as ChefHatStyle;
    const next: [typeof cust.chefs[0], typeof cust.chefs[1]] = [{ ...cust.chefs[0] }, { ...cust.chefs[1] }];
    next[idx].hat = hat;
    o.onUpdateCustomization({ chefs: next });
  });

  return root;
}

