import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  set,
  update,
  type Database,
  type Unsubscribe,
} from 'firebase/database';
import type {
  BlueprintOffer,
  CoopLobbyState,
  CoopTransportMode,
  CustomerState,
  GameState,
  ItemState,
  MessState,
  NetworkInputPacket,
  PlateItem,
  PlayerInput,
  PlayerState,
  RunCardId,
  RunMainDish,
  RunState,
  SfxType,
  StationState,
} from '../types/game';
import { getFirebaseDatabase, isFirebaseConfigured } from './firebaseConfig';

export const LOCAL_CHANNEL_NAME = 'mutfak_coop_local_v1';
export const STATE_PUBLISH_INTERVAL_MS = 55; // ~18 Hz
export const INPUT_SEND_INTERVAL_MS = 40; // ~25 Hz
const DEFAULT_JOIN_TIMEOUT_MS = 1200;
const ROOM_CODE_REGEX = /^\d{4}$/;

export interface LocalChannel {
  postMessage(data: unknown): void;
  close(): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
}

export interface RoomManagerOptions {
  transport?: CoopTransportMode;
  channelFactory?: (name: string) => LocalChannel;
  now?: () => number;
  joinTimeoutMs?: number;
}

/**
 * Testler ve BroadcastChannel bulunmayan ortamlar için bellek içi kanal fabrikası.
 * Aynı bus'a bağlı tüm kanallar birbirlerinin mesajlarını alır (gönderenin kendisi hariç).
 */
export function createMemoryBus(): (name: string) => LocalChannel {
  const channelsByName = new Map<string, Set<LocalChannel>>();

  return (name: string): LocalChannel => {
    let group = channelsByName.get(name);
    if (!group) {
      group = new Set<LocalChannel>();
      channelsByName.set(name, group);
    }
    let closed = false;
    const channel: LocalChannel = {
      onmessage: null,
      postMessage(data: unknown) {
        if (closed) return;
        const peers = channelsByName.get(name);
        if (!peers) return;
        const payload = sanitizeForFirebase(data);
        for (const peer of peers) {
          if (peer !== channel && peer.onmessage) {
            peer.onmessage({ data: payload });
          }
        }
      },
      close() {
        closed = true;
        channel.onmessage = null;
        channelsByName.get(name)?.delete(channel);
      },
    };
    group.add(channel);
    return channel;
  };
}

const fallbackMemoryBus = createMemoryBus();

function createDefaultChannel(name: string): LocalChannel {
  if (typeof BroadcastChannel !== 'undefined') {
    return new BroadcastChannel(name) as unknown as LocalChannel;
  }
  return fallbackMemoryBus(name);
}

/**
 * Firebase Realtime Database `undefined`, `NaN` ve `Infinity` değerlerini reddeder.
 * Gönderim öncesi nesneyi güvenli JSON klonuna dönüştürür.
 */
export function sanitizeForFirebase<T>(value: T): T {
  const json = JSON.stringify(value, (_key, val: unknown) => {
    if (typeof val === 'number' && !Number.isFinite(val)) return 0;
    return val;
  });
  return (json === undefined ? null : JSON.parse(json)) as T;
}

function hydrateItem(raw: unknown): ItemState | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as ItemState;
  if (item.kind === 'plate') {
    const plate = item as PlateItem;
    return {
      ...plate,
      contents: Array.isArray(plate.contents) ? plate.contents : [],
    };
  }
  return item;
}

/**
 * Firebase RTDB boş dizileri (`[]`) ve `null` alanları saklamadığı için
 * gelen snapshot'ı tam `GameState` sözleşmesine geri doldurur.
 */
export function hydrateGameState(raw: unknown): GameState {
  const s = (raw ?? {}) as Partial<GameState>;
  const rawPlayers = (s.players ?? {}) as Record<string, Partial<PlayerState>>;
  const players: Record<string, PlayerState> = {};
  for (const [id, p] of Object.entries(rawPlayers)) {
    if (!p) continue;
    players[id] = {
      id: p.id ?? id,
      name: p.name ?? id,
      colorIndex: p.colorIndex ?? 0,
      x: p.x ?? 4.5,
      z: p.z ?? 4.5,
      rotY: p.rotY ?? Math.PI,
      isMoving: Boolean(p.isMoving),
      carrying: hydrateItem(p.carrying),
      targetStationId: p.targetStationId ?? null,
      actionContext: p.actionContext ?? 'NONE',
      isWorking: Boolean(p.isWorking),
      dashTimer: typeof p.dashTimer === 'number' && Number.isFinite(p.dashTimer) ? p.dashTimer : 0,
      dashCooldown: typeof p.dashCooldown === 'number' && Number.isFinite(p.dashCooldown) ? p.dashCooldown : 0,
    };
  }

  const rawStations = Array.isArray(s.stations) ? s.stations : Object.values((s.stations ?? {}) as Record<string, StationState>);
  const stations: StationState[] = rawStations.map((st) => ({
    ...st,
    item: hydrateItem(st.item),
    plateCount: st.plateCount ?? 0,
    progress: st.progress ?? 0,
    burnProgress: st.burnProgress ?? 0,
    isWarning: Boolean(st.isWarning),
    isActive: Boolean(st.isActive),
  }));

  const hydratedRun = hydrateRunState(s.run);

  return {
    gridWidth: s.gridWidth ?? 12,
    gridHeight: s.gridHeight ?? 9,
    levelId: s.levelId ?? 1,
    levelName: s.levelName ?? '',
    restaurantName: s.restaurantName ?? 'Bizim Mutfak',
    theme: s.theme ?? 'bistro',
    counterStyle: s.counterStyle ?? 'oak',
    chefCustomizations:
      Array.isArray(s.chefCustomizations) && s.chefCustomizations.length === 2
        ? [
            { color: s.chefCustomizations[0]?.color ?? 'coral', hat: s.chefCustomizations[0]?.hat ?? 'toque' },
            { color: s.chefCustomizations[1]?.color ?? 'teal', hat: s.chefCustomizations[1]?.hat ?? 'toque' },
          ]
        : [
            { color: 'coral', hat: 'toque' },
            { color: 'teal', hat: 'toque' },
          ],
    allowedRecipes: Array.isArray(s.allowedRecipes) ? s.allowedRecipes : ['salad'],
    starThresholds:
      Array.isArray(s.starThresholds) && s.starThresholds.length === 3
        ? [s.starThresholds[0], s.starThresholds[1], s.starThresholds[2]]
        : [120, 220, 340],
    earnedStars: s.earnedStars ?? 0,
    upgrades: s.upgrades ?? {
      fast_stove: 0,
      sharp_knife: 0,
      turbo_sink: 0,
      extra_time: 0,
      non_slip_shoes: 0,
    },
    phase: s.phase ?? 'playing',
    ...(hydratedRun ? { run: hydratedRun } : {}),
    elapsedTime: s.elapsedTime ?? 0,
    timeRemaining: s.timeRemaining ?? 0,
    dayDuration: s.dayDuration ?? 120,
    score: s.score ?? 0,
    tips: s.tips ?? 0,
    combo: s.combo ?? 0,
    ordersCompleted: s.ordersCompleted ?? 0,
    ordersFailed: s.ordersFailed ?? 0,
    players,
    stations,
    orders: Array.isArray(s.orders) ? s.orders : [],
    customers: hydrateCustomers(s.customers),
    messes: hydrateMesses(s.messes),
    pendingPlateReturns: Array.isArray(s.pendingPlateReturns) ? s.pendingPlateReturns : [],
    events: Array.isArray(s.events) ? s.events : [],
    sfxQueue: Array.isArray(s.sfxQueue) ? s.sfxQueue : [],
  };
}

function hydrateCustomers(raw: unknown): CustomerState[] {
  if (!raw || typeof raw !== 'object') return [];
  const list = Array.isArray(raw) ? raw : Object.values(raw as Record<string, unknown>);
  const out: CustomerState[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const c = entry as Partial<CustomerState>;
    if (typeof c.id !== 'string' || typeof c.tableStationId !== 'string') continue;
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const phase =
      c.phase === 'entering' ||
      c.phase === 'seated_ordering' ||
      c.phase === 'seated_waiting' ||
      c.phase === 'eating' ||
      c.phase === 'leaving'
        ? c.phase
        : 'entering';
    out.push({
      id: c.id,
      colorIndex: num(c.colorIndex, 0),
      phase,
      tableStationId: c.tableStationId,
      x: num(c.x, 0),
      z: num(c.z, 0),
      rotY: num(c.rotY, 0),
      recipeId: c.recipeId ?? 'salad',
      patience: num(c.patience, 0),
      maxPatience: num(c.maxPatience, 1),
      eatProgress: num(c.eatProgress, 0),
    });
  }
  return out;
}

function hydrateMesses(raw: unknown): MessState[] {
  if (!raw || typeof raw !== 'object') return [];
  const list = Array.isArray(raw) ? raw : Object.values(raw as Record<string, unknown>);
  const out: MessState[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const m = entry as Partial<MessState>;
    if (typeof m.id !== 'string') continue;
    const gx = typeof m.gx === 'number' && Number.isFinite(m.gx) ? Math.floor(m.gx) : 0;
    const gz = typeof m.gz === 'number' && Number.isFinite(m.gz) ? Math.floor(m.gz) : 0;
    const progress = typeof m.progress === 'number' && Number.isFinite(m.progress) ? m.progress : 0;
    out.push({ id: m.id, gx, gz, progress });
  }
  return out;
}

const VALID_RUN_CARD_IDS = new Set<RunCardId>([
  'rush_hour',
  'impatient_guests',
  'messy_eaters',
  'generous_tips',
  'side_salad',
  'side_soup',
  'fast_eaters',
  'double_booking',
]);

function hydrateRunCardList(raw: unknown): RunCardId[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.values(raw as Record<string, unknown>)
      : [];
  return list.filter((c): c is RunCardId => typeof c === 'string' && VALID_RUN_CARD_IDS.has(c as RunCardId));
}

function hydrateBlueprintOffer(raw: unknown): BlueprintOffer | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<BlueprintOffer>;
  if (typeof o.id !== 'string' || typeof o.kind !== 'string') return null;
  return {
    id: o.id,
    kind: o.kind,
    name: typeof o.name === 'string' ? o.name : '',
    description: typeof o.description === 'string' ? o.description : '',
    cost: typeof o.cost === 'number' && Number.isFinite(o.cost) ? o.cost : 0,
    purchased: Boolean(o.purchased),
  };
}

function hydrateRunState(raw: unknown): RunState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<RunState>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

  const rawBlueprints = Array.isArray(r.blueprints)
    ? r.blueprints
    : r.blueprints && typeof r.blueprints === 'object'
      ? Object.values(r.blueprints as Record<string, unknown>)
      : [];
  const blueprints: BlueprintOffer[] = [];
  for (const entry of rawBlueprints) {
    const bp = hydrateBlueprintOffer(entry);
    if (bp) blueprints.push(bp);
  }

  const activeCards = hydrateRunCardList(r.activeCards);
  const pendingCards = hydrateRunCardList(r.pendingCards);

  return {
    active: Boolean(r.active),
    day: num(r.day, 1),
    maxDays: num(r.maxDays, 15),
    mainDish: r.mainDish ?? 'steak',
    hearts: num(r.hearts, 3),
    maxHearts: num(r.maxHearts, 3),
    customersTotal: num(r.customersTotal, 4),
    customersSpawned: num(r.customersSpawned, 0),
    customersServed: num(r.customersServed, 0),
    runCoins: num(r.runCoins, 0),
    blueprints,
    cabinetBlueprint: hydrateBlueprintOffer(r.cabinetBlueprint),
    rerollCost: num(r.rerollCost, 20),
    pendingPlacement: r.pendingPlacement ?? null,
    activeCards,
    pendingCards,
  };
}

function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function generateClientId(): string {
  return `c_${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// Wire messages for Local (BroadcastChannel) mode
// ---------------------------------------------------------------------------
type LocalMessage =
  | { kind: 'join_req'; roomCode: string; senderId: string; guestName: string }
  | {
      kind: 'join_ack';
      roomCode: string;
      senderId: string;
      targetId: string;
      hostName: string;
      selectedLevelId: number;
      gameMode: 'classic' | 'roguelite';
      runMainDish: RunMainDish;
      runMaxHearts: 1 | 3;
      roomStatus: 'waiting' | 'ready' | 'playing';
    }
  | { kind: 'join_reject'; roomCode: string; senderId: string; targetId: string; reason: string }
  | { kind: 'level_changed'; roomCode: string; senderId: string; levelId: number }
  | {
      kind: 'config_changed';
      roomCode: string;
      senderId: string;
      gameMode: 'classic' | 'roguelite';
      runMainDish: RunMainDish;
      runMaxHearts: 1 | 3;
    }
  | { kind: 'match_start'; roomCode: string; senderId: string; levelId: number; seq: number; state: GameState }
  | { kind: 'state_sync'; roomCode: string; senderId: string; seq: number; state: GameState }
  | { kind: 'guest_input'; roomCode: string; senderId: string; packet: NetworkInputPacket }
  | { kind: 'leave'; roomCode: string; senderId: string; role: 'host' | 'guest' };

interface FirebaseRoomMeta {
  hostName: string;
  selectedLevelId: number;
  gameMode?: 'classic' | 'roguelite';
  runMainDish?: RunMainDish;
  runMaxHearts?: 1 | 3;
  status: 'waiting' | 'ready' | 'playing';
  createdAt: number;
}

interface FirebaseGuestInfo {
  name: string;
  connected: boolean;
  joinedAt: number;
}

interface FirebaseStateEnvelope {
  seq: number;
  snapshot: GameState;
}

// ---------------------------------------------------------------------------
// RoomManager
// ---------------------------------------------------------------------------
export class RoomManager {
  private readonly transport: CoopTransportMode;
  private readonly channelFactory: (name: string) => LocalChannel;
  private readonly now: () => number;
  private readonly joinTimeoutMs: number;
  private readonly clientId: string;

  private lobby: CoopLobbyState;
  private changeListeners = new Set<(lobby: CoopLobbyState) => void>();
  private remoteStateListeners = new Set<(state: GameState) => void>();

  // Local transport state
  private channel: LocalChannel | null = null;
  private pendingJoinResolve: ((ok: boolean) => void) | null = null;
  private pendingJoinTimer: ReturnType<typeof setTimeout> | null = null;
  private localGuestPeerId: string | null = null;
  private lastSentSnapshot: GameState | null = null;

  // Firebase transport state
  private db: Database | null = null;
  private fbUnsubs: Unsubscribe[] = [];
  private activeRoomPath: string | null = null;

  // Sync & input tracking
  private lastPublishAt = 0;
  private lastPublishedPhase: GameState['phase'] | null = null;
  private publishSeq = 0;
  private lastReceivedStateSeq = 0;
  private pendingSfx: SfxType[] = [];

  // Guest -> Host input state
  private guestActionSeq = 0;
  private guestDashSeq = 0;
  private lastInputSentAt = 0;
  private lastSentInput: { moveX: number; moveZ: number; actionHeld: boolean; actionSeq: number; dashSeq: number } | null =
    null;

  // Host receiving guest input
  private latestGuestPacket: NetworkInputPacket | null = null;
  private lastConsumedActionSeq = 0;
  private lastConsumedDashSeq = 0;

  constructor(options: RoomManagerOptions = {}) {
    this.transport = options.transport ?? (isFirebaseConfigured() ? 'firebase' : 'local');
    this.channelFactory = options.channelFactory ?? createDefaultChannel;
    this.now = options.now ?? (() => Date.now());
    this.joinTimeoutMs = options.joinTimeoutMs ?? DEFAULT_JOIN_TIMEOUT_MS;
    this.clientId = generateClientId();

    this.lobby = this.makeSoloLobby();
  }

  private makeSoloLobby(): CoopLobbyState {
    return {
      role: 'solo',
      transport: this.transport,
      status: 'idle',
      roomCode: null,
      hostName: 'Şef 1',
      guestName: null,
      guestConnected: false,
      selectedLevelId: 1,
      gameMode: 'roguelite',
      runMainDish: 'steak',
      runMaxHearts: 3,
      errorMessage: null,
    };
  }

  private emitChange(): void {
    const snapshot = this.getState();
    for (const cb of this.changeListeners) cb(snapshot);
  }

  private emitRemoteState(seq: number, rawState: unknown): void {
    const hydrated = hydrateGameState(rawState);
    if (seq <= this.lastReceivedStateSeq) {
      hydrated.sfxQueue = [];
    } else {
      this.lastReceivedStateSeq = seq;
    }
    for (const cb of this.remoteStateListeners) cb(hydrated);
  }

  getState(): CoopLobbyState {
    return { ...this.lobby };
  }

  onChange(cb: (lobby: CoopLobbyState) => void): () => void {
    this.changeListeners.add(cb);
    return () => {
      this.changeListeners.delete(cb);
    };
  }

  onRemoteState(cb: (state: GameState) => void): () => void {
    this.remoteStateListeners.add(cb);
    return () => {
      this.remoteStateListeners.delete(cb);
    };
  }

  // -------------------------------------------------------------------------
  // Room lifecycle
  // -------------------------------------------------------------------------
  async createRoom(levelId: number, hostName = 'Şef 1'): Promise<string> {
    await this.cleanupConnections(false);
    this.resetSyncCounters();

    const safeName = hostName.trim() || 'Şef 1';
    const gameMode = this.lobby.gameMode;
    const runMainDish = this.lobby.runMainDish;
    const runMaxHearts = this.lobby.runMaxHearts;

    if (this.transport === 'firebase') {
      const db = getFirebaseDatabase();
      if (!db) {
        this.lobby = {
          ...this.makeSoloLobby(),
          status: 'error',
          errorMessage: 'Firebase bağlantısı kurulamadı',
        };
        this.emitChange();
        throw new Error('Firebase database unavailable');
      }
      this.db = db;

      this.lobby = {
        role: 'host',
        transport: this.transport,
        status: 'connecting',
        roomCode: null,
        hostName: safeName,
        guestName: null,
        guestConnected: false,
        selectedLevelId: levelId,
        gameMode,
        runMainDish,
        runMaxHearts,
        errorMessage: null,
      };
      this.emitChange();

      let code = generateRoomCode();
      for (let attempt = 0; attempt < 8; attempt++) {
        const snap = await get(ref(db, `rooms/${code}/meta`));
        if (!snap.exists()) break;
        code = generateRoomCode();
      }

      const roomPath = `rooms/${code}`;
      this.activeRoomPath = roomPath;
      const roomRef = ref(db, roomPath);
      const meta: FirebaseRoomMeta = {
        hostName: safeName,
        selectedLevelId: levelId,
        gameMode,
        runMainDish,
        runMaxHearts,
        status: 'waiting',
        createdAt: this.now(),
      };
      await set(ref(db, `${roomPath}/meta`), meta);
      onDisconnect(roomRef).remove().catch(() => {});

      const guestUnsub = onValue(ref(db, `${roomPath}/guest`), (snap) => {
        const guest = snap.val() as FirebaseGuestInfo | null;
        const wasConnected = this.lobby.guestConnected;
        if (guest && guest.connected) {
          this.lobby.guestConnected = true;
          this.lobby.guestName = guest.name || 'Şef 2';
          if (this.lobby.status === 'waiting' || this.lobby.status === 'disconnected') {
            this.lobby.status = 'ready';
          }
        } else {
          this.lobby.guestConnected = false;
          this.lobby.guestName = null;
          if (wasConnected) {
            this.lobby.status = this.lobby.status === 'playing' ? 'disconnected' : 'waiting';
          }
        }
        this.emitChange();
      });

      const inputUnsub = onValue(ref(db, `${roomPath}/guestInput`), (snap) => {
        const pkt = snap.val() as NetworkInputPacket | null;
        if (pkt && typeof pkt === 'object') {
          this.latestGuestPacket = {
            moveX: Number.isFinite(pkt.moveX) ? pkt.moveX : 0,
            moveZ: Number.isFinite(pkt.moveZ) ? pkt.moveZ : 0,
            actionSeq: typeof pkt.actionSeq === 'number' ? pkt.actionSeq : 0,
            actionHeld: Boolean(pkt.actionHeld),
            dashSeq: typeof pkt.dashSeq === 'number' ? pkt.dashSeq : 0,
            ts: typeof pkt.ts === 'number' ? pkt.ts : 0,
          };
        }
      });

      this.fbUnsubs.push(guestUnsub, inputUnsub);

      this.lobby = {
        role: 'host',
        transport: this.transport,
        status: 'waiting',
        roomCode: code,
        hostName: safeName,
        guestName: null,
        guestConnected: false,
        selectedLevelId: levelId,
        gameMode,
        runMainDish,
        runMaxHearts,
        errorMessage: null,
      };
      this.emitChange();
      return code;
    }

    // Local (BroadcastChannel) mode
    const code = generateRoomCode();
    this.openLocalChannel();
    this.lobby = {
      role: 'host',
      transport: this.transport,
      status: 'waiting',
      roomCode: code,
      hostName: safeName,
      guestName: null,
      guestConnected: false,
      selectedLevelId: levelId,
      gameMode,
      runMainDish,
      runMaxHearts,
      errorMessage: null,
    };
    this.emitChange();
    return code;
  }

  async joinRoom(rawCode: string, guestName = 'Şef 2'): Promise<boolean> {
    const code = rawCode.trim();
    if (!ROOM_CODE_REGEX.test(code)) {
      this.lobby = {
        ...this.makeSoloLobby(),
        status: 'error',
        errorMessage: 'Geçerli 4 haneli oda kodu girin',
      };
      this.emitChange();
      return false;
    }

    await this.cleanupConnections(false);
    this.resetSyncCounters();

    const safeName = guestName.trim() || 'Şef 2';

    this.lobby = {
      role: 'guest',
      transport: this.transport,
      status: 'connecting',
      roomCode: code,
      hostName: 'Şef 1',
      guestName: safeName,
      guestConnected: false,
      selectedLevelId: 1,
      gameMode: 'roguelite',
      runMainDish: 'steak',
      runMaxHearts: 3,
      errorMessage: null,
    };
    this.emitChange();

    if (this.transport === 'firebase') {
      const db = getFirebaseDatabase();
      if (!db) {
        this.lobby = {
          ...this.makeSoloLobby(),
          status: 'error',
          errorMessage: 'Firebase bağlantısı kurulamadı',
        };
        this.emitChange();
        return false;
      }
      this.db = db;

      const roomPath = `rooms/${code}`;
      const roomSnap = await get(ref(db, roomPath));
      if (!roomSnap.exists() || !roomSnap.val()?.meta) {
        this.lobby = {
          ...this.makeSoloLobby(),
          status: 'error',
          errorMessage: 'Oda bulunamadı',
        };
        this.emitChange();
        return false;
      }

      const roomVal = roomSnap.val() as {
        meta: FirebaseRoomMeta;
        guest?: FirebaseGuestInfo | null;
      };
      if (roomVal.guest?.connected) {
        this.lobby = {
          ...this.makeSoloLobby(),
          status: 'error',
          errorMessage: 'Oda dolu',
        };
        this.emitChange();
        return false;
      }

      this.activeRoomPath = roomPath;
      const guestRef = ref(db, `${roomPath}/guest`);
      const guestInfo: FirebaseGuestInfo = {
        name: safeName,
        connected: true,
        joinedAt: this.now(),
      };
      await set(guestRef, guestInfo);
      onDisconnect(guestRef).set(null).catch(() => {});
      if (roomVal.meta.status === 'waiting') {
        update(ref(db, `${roomPath}/meta`), { status: 'ready' }).catch(() => {});
      }

      this.lobby = {
        role: 'guest',
        transport: this.transport,
        status: roomVal.meta.status === 'playing' ? 'playing' : 'ready',
        roomCode: code,
        hostName: roomVal.meta.hostName || 'Şef 1',
        guestName: safeName,
        guestConnected: true,
        selectedLevelId: roomVal.meta.selectedLevelId ?? 1,
        gameMode: roomVal.meta.gameMode === 'classic' ? 'classic' : 'roguelite',
        runMainDish: roomVal.meta.runMainDish ?? 'steak',
        runMaxHearts: roomVal.meta.runMaxHearts === 1 ? 1 : 3,
        errorMessage: null,
      };
      this.emitChange();

      const metaUnsub = onValue(ref(db, `${roomPath}/meta`), (snap) => {
        const meta = snap.val() as FirebaseRoomMeta | null;
        if (!meta) {
          this.lobby.status = 'disconnected';
          this.lobby.guestConnected = false;
          this.lobby.errorMessage = 'Oda kapatıldı';
          this.emitChange();
          return;
        }
        this.lobby.hostName = meta.hostName || 'Şef 1';
        this.lobby.selectedLevelId = meta.selectedLevelId ?? this.lobby.selectedLevelId;
        if (meta.gameMode === 'classic' || meta.gameMode === 'roguelite') {
          this.lobby.gameMode = meta.gameMode;
        }
        if (meta.runMainDish) {
          this.lobby.runMainDish = meta.runMainDish;
        }
        if (meta.runMaxHearts === 1 || meta.runMaxHearts === 3) {
          this.lobby.runMaxHearts = meta.runMaxHearts;
        }
        this.lobby.status = meta.status === 'playing' ? 'playing' : 'ready';
        this.emitChange();
      });

      const stateUnsub = onValue(ref(db, `${roomPath}/state`), (snap) => {
        const envelope = snap.val() as FirebaseStateEnvelope | null;
        if (envelope && envelope.snapshot) {
          if (this.lobby.status !== 'playing') {
            this.lobby.status = 'playing';
            this.emitChange();
          }
          this.emitRemoteState(envelope.seq ?? 0, envelope.snapshot);
        }
      });

      this.fbUnsubs.push(metaUnsub, stateUnsub);
      return true;
    }

    // Local (BroadcastChannel) mode
    this.openLocalChannel();

    return new Promise<boolean>((resolve) => {
      this.pendingJoinResolve = resolve;
      this.pendingJoinTimer = setTimeout(() => {
        if (!this.pendingJoinResolve) return;
        const done = this.pendingJoinResolve;
        this.pendingJoinResolve = null;
        this.pendingJoinTimer = null;
        this.closeLocalChannel();
        this.lobby = {
          ...this.makeSoloLobby(),
          status: 'error',
          errorMessage: 'Oda bulunamadı',
        };
        this.emitChange();
        done(false);
      }, this.joinTimeoutMs);

      this.postLocal({
        kind: 'join_req',
        roomCode: code,
        senderId: this.clientId,
        guestName: safeName,
      });
    });
  }

  setSelectedLevel(levelId: number): void {
    if (this.lobby.role !== 'host' || !this.lobby.roomCode) return;
    this.lobby.selectedLevelId = levelId;
    this.emitChange();

    if (this.transport === 'firebase' && this.db && this.activeRoomPath) {
      update(ref(this.db, `${this.activeRoomPath}/meta`), { selectedLevelId: levelId }).catch(() => {});
    } else if (this.transport === 'local') {
      this.postLocal({
        kind: 'level_changed',
        roomCode: this.lobby.roomCode,
        senderId: this.clientId,
        levelId,
      });
    }
  }

  setCoopGameConfig(
    patch: Partial<{ gameMode: 'classic' | 'roguelite'; runMainDish: RunMainDish; runMaxHearts: 1 | 3 }>,
  ): void {
    if (this.lobby.role === 'guest') return;
    if (patch.gameMode === 'classic' || patch.gameMode === 'roguelite') {
      this.lobby.gameMode = patch.gameMode;
    }
    if (patch.runMainDish !== undefined) {
      this.lobby.runMainDish = patch.runMainDish;
    }
    if (patch.runMaxHearts === 1 || patch.runMaxHearts === 3) {
      this.lobby.runMaxHearts = patch.runMaxHearts;
    }
    this.emitChange();

    if (this.lobby.role !== 'host' || !this.lobby.roomCode) return;

    if (this.transport === 'firebase' && this.db && this.activeRoomPath) {
      update(ref(this.db, `${this.activeRoomPath}/meta`), {
        gameMode: this.lobby.gameMode,
        runMainDish: this.lobby.runMainDish,
        runMaxHearts: this.lobby.runMaxHearts,
      }).catch(() => {});
    } else if (this.transport === 'local') {
      this.postLocal({
        kind: 'config_changed',
        roomCode: this.lobby.roomCode,
        senderId: this.clientId,
        gameMode: this.lobby.gameMode,
        runMainDish: this.lobby.runMainDish,
        runMaxHearts: this.lobby.runMaxHearts,
      });
    }
  }

  startMatch(initialState: GameState): void {
    if (this.lobby.role !== 'host' || !this.lobby.roomCode) return;

    // Prevent stale clicks from previous shifts from firing on frame 0
    this.lastConsumedActionSeq = this.latestGuestPacket?.actionSeq ?? 0;
    this.lastConsumedDashSeq = this.latestGuestPacket?.dashSeq ?? 0;
    this.pendingSfx = [];

    this.lobby.status = 'playing';
    this.lobby.selectedLevelId = initialState.levelId;
    this.emitChange();

    this.captureSfx(initialState);
    const snapshot = this.buildOutgoingSnapshot(initialState);
    this.publishSeq += 1;
    this.lastPublishAt = this.now();
    this.lastPublishedPhase = initialState.phase;
    this.lastSentSnapshot = snapshot;

    if (this.transport === 'firebase' && this.db && this.activeRoomPath) {
      const envelope: FirebaseStateEnvelope = { seq: this.publishSeq, snapshot };
      set(ref(this.db, `${this.activeRoomPath}/state`), envelope).catch(() => {});
      update(ref(this.db, `${this.activeRoomPath}/meta`), {
        status: 'playing',
        selectedLevelId: initialState.levelId,
        gameMode: this.lobby.gameMode,
        runMainDish: this.lobby.runMainDish,
        runMaxHearts: this.lobby.runMaxHearts,
      }).catch(() => {});
    } else if (this.transport === 'local') {
      this.postLocal({
        kind: 'match_start',
        roomCode: this.lobby.roomCode,
        senderId: this.clientId,
        levelId: initialState.levelId,
        seq: this.publishSeq,
        state: snapshot,
      });
    }
  }

  publishState(state: GameState, sfxEvents?: readonly SfxType[]): void {
    if (this.lobby.role !== 'host' || !this.lobby.roomCode) return;

    this.captureSfx(state, sfxEvents);

    const now = this.now();
    const phaseChanged = this.lastPublishedPhase !== null && this.lastPublishedPhase !== state.phase;
    if (!phaseChanged && now - this.lastPublishAt < STATE_PUBLISH_INTERVAL_MS) {
      return;
    }

    const snapshot = this.buildOutgoingSnapshot(state);
    this.publishSeq += 1;
    this.lastPublishAt = now;
    this.lastPublishedPhase = state.phase;
    this.lastSentSnapshot = snapshot;

    if (this.transport === 'firebase' && this.db && this.activeRoomPath) {
      const envelope: FirebaseStateEnvelope = { seq: this.publishSeq, snapshot };
      set(ref(this.db, `${this.activeRoomPath}/state`), envelope).catch(() => {});
    } else if (this.transport === 'local') {
      this.postLocal({
        kind: 'state_sync',
        roomCode: this.lobby.roomCode,
        senderId: this.clientId,
        seq: this.publishSeq,
        state: snapshot,
      });
    }
  }

  sendGuestInput(input: PlayerInput): void {
    if (this.lobby.role !== 'guest' || !this.lobby.roomCode) return;

    if (input.actionPressed) {
      this.guestActionSeq += 1;
    }
    if (input.dashPressed) {
      this.guestDashSeq += 1;
    }

    const moveX = Math.round((Number.isFinite(input.moveX) ? input.moveX : 0) * 1000) / 1000;
    const moveZ = Math.round((Number.isFinite(input.moveZ) ? input.moveZ : 0) * 1000) / 1000;
    const actionHeld = Boolean(input.actionHeld);
    const now = this.now();

    const prev = this.lastSentInput;
    const seqChanged = !prev || this.guestActionSeq !== prev.actionSeq;
    const dashSeqChanged = !prev || this.guestDashSeq !== prev.dashSeq;
    const heldChanged = !prev || actionHeld !== prev.actionHeld;
    const moveChanged = !prev || Math.abs(moveX - prev.moveX) > 0.005 || Math.abs(moveZ - prev.moveZ) > 0.005;
    const stoppedNow = prev !== null && (prev.moveX !== 0 || prev.moveZ !== 0) && moveX === 0 && moveZ === 0;
    const startedNow = prev !== null && prev.moveX === 0 && prev.moveZ === 0 && (moveX !== 0 || moveZ !== 0);

    const immediate =
      input.actionPressed || input.dashPressed || seqChanged || dashSeqChanged || heldChanged || stoppedNow || startedNow;
    if (!immediate) {
      if (!moveChanged) return;
      if (now - this.lastInputSentAt < INPUT_SEND_INTERVAL_MS) return;
    }

    const packet: NetworkInputPacket = {
      moveX,
      moveZ,
      actionSeq: this.guestActionSeq,
      actionHeld,
      dashSeq: this.guestDashSeq,
      ts: now,
    };

    this.lastSentInput = {
      moveX,
      moveZ,
      actionHeld,
      actionSeq: this.guestActionSeq,
      dashSeq: this.guestDashSeq,
    };
    this.lastInputSentAt = now;

    if (this.transport === 'firebase' && this.db && this.activeRoomPath) {
      set(ref(this.db, `${this.activeRoomPath}/guestInput`), packet).catch(() => {});
    } else if (this.transport === 'local') {
      this.postLocal({
        kind: 'guest_input',
        roomCode: this.lobby.roomCode,
        senderId: this.clientId,
        packet,
      });
    }
  }

  consumeGuestInput(): PlayerInput {
    const pkt = this.latestGuestPacket;
    if (!pkt) {
      return { moveX: 0, moveZ: 0, actionPressed: false, actionHeld: false };
    }
    const actionPressed = pkt.actionSeq > this.lastConsumedActionSeq;
    if (actionPressed) {
      this.lastConsumedActionSeq = pkt.actionSeq;
    }
    const dashSeq = pkt.dashSeq ?? 0;
    const dashPressed = dashSeq > this.lastConsumedDashSeq;
    if (dashPressed) {
      this.lastConsumedDashSeq = dashSeq;
    }
    const out: PlayerInput = {
      moveX: pkt.moveX,
      moveZ: pkt.moveZ,
      actionPressed,
      actionHeld: pkt.actionHeld,
    };
    if (dashPressed) out.dashPressed = true;
    return out;
  }

  async leaveRoom(): Promise<void> {
    await this.cleanupConnections(true);
    this.resetSyncCounters();
    this.lobby = this.makeSoloLobby();
    this.emitChange();
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------
  private captureSfx(state: GameState, sfxEvents?: readonly SfxType[]): void {
    const src = sfxEvents ?? state.sfxQueue;
    if (!Array.isArray(src) || src.length === 0) return;
    for (let i = 0; i < src.length; i++) {
      this.pendingSfx.push(src[i]);
    }
    if (this.pendingSfx.length > 24) {
      this.pendingSfx.splice(0, this.pendingSfx.length - 24);
    }
  }

  private buildOutgoingSnapshot(state: GameState): GameState {
    const clean = sanitizeForFirebase(state);
    clean.sfxQueue = this.pendingSfx.splice(0, this.pendingSfx.length);
    return clean;
  }

  private resetSyncCounters(): void {
    this.lastPublishAt = 0;
    this.lastPublishedPhase = null;
    this.publishSeq = 0;
    this.lastReceivedStateSeq = 0;
    this.pendingSfx = [];
    this.guestActionSeq = 0;
    this.guestDashSeq = 0;
    this.lastInputSentAt = 0;
    this.lastSentInput = null;
    this.latestGuestPacket = null;
    this.lastConsumedActionSeq = 0;
    this.lastConsumedDashSeq = 0;
    this.localGuestPeerId = null;
    this.lastSentSnapshot = null;
  }

  private openLocalChannel(): void {
    this.closeLocalChannel();
    const ch = this.channelFactory(LOCAL_CHANNEL_NAME);
    ch.onmessage = (ev) => this.handleLocalMessage(ev.data as LocalMessage);
    this.channel = ch;
  }

  private closeLocalChannel(): void {
    if (this.pendingJoinTimer !== null) {
      clearTimeout(this.pendingJoinTimer);
      this.pendingJoinTimer = null;
    }
    this.pendingJoinResolve = null;
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }

  private postLocal(msg: LocalMessage): void {
    this.channel?.postMessage(msg);
  }

  private handleLocalMessage(msg: LocalMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.senderId === this.clientId) return;
    if (!this.lobby.roomCode || msg.roomCode !== this.lobby.roomCode) return;

    if (this.lobby.role === 'host') {
      switch (msg.kind) {
        case 'join_req': {
          if (this.lobby.guestConnected && this.localGuestPeerId && this.localGuestPeerId !== msg.senderId) {
            this.postLocal({
              kind: 'join_reject',
              roomCode: this.lobby.roomCode,
              senderId: this.clientId,
              targetId: msg.senderId,
              reason: 'Oda dolu',
            });
            return;
          }
          this.localGuestPeerId = msg.senderId;
          this.lobby.guestConnected = true;
          this.lobby.guestName = msg.guestName || 'Şef 2';
          if (this.lobby.status !== 'playing') {
            this.lobby.status = 'ready';
          }
          this.emitChange();

          this.postLocal({
            kind: 'join_ack',
            roomCode: this.lobby.roomCode,
            senderId: this.clientId,
            targetId: msg.senderId,
            hostName: this.lobby.hostName,
            selectedLevelId: this.lobby.selectedLevelId,
            gameMode: this.lobby.gameMode,
            runMainDish: this.lobby.runMainDish,
            runMaxHearts: this.lobby.runMaxHearts,
            roomStatus: this.lobby.status === 'playing' ? 'playing' : 'ready',
          });

          if (this.lobby.status === 'playing' && this.lastSentSnapshot) {
            this.postLocal({
              kind: 'state_sync',
              roomCode: this.lobby.roomCode,
              senderId: this.clientId,
              seq: this.publishSeq,
              state: this.lastSentSnapshot,
            });
          }
          return;
        }
        case 'guest_input': {
          this.latestGuestPacket = msg.packet;
          return;
        }
        case 'leave': {
          if (msg.role === 'guest' && (!this.localGuestPeerId || this.localGuestPeerId === msg.senderId)) {
            this.localGuestPeerId = null;
            this.lobby.guestConnected = false;
            this.lobby.guestName = null;
            this.lobby.status = this.lobby.status === 'playing' ? 'disconnected' : 'waiting';
            this.emitChange();
          }
          return;
        }
        default:
          return;
      }
    }

    if (this.lobby.role === 'guest') {
      switch (msg.kind) {
        case 'join_ack': {
          if (msg.targetId !== this.clientId) return;
          if (this.pendingJoinTimer !== null) {
            clearTimeout(this.pendingJoinTimer);
            this.pendingJoinTimer = null;
          }
          const done = this.pendingJoinResolve;
          this.pendingJoinResolve = null;

          this.lobby.hostName = msg.hostName || 'Şef 1';
          this.lobby.selectedLevelId = msg.selectedLevelId;
          this.lobby.gameMode = msg.gameMode === 'classic' ? 'classic' : 'roguelite';
          this.lobby.runMainDish = msg.runMainDish ?? 'steak';
          this.lobby.runMaxHearts = msg.runMaxHearts === 1 ? 1 : 3;
          this.lobby.guestConnected = true;
          this.lobby.status = msg.roomStatus === 'playing' ? 'playing' : 'ready';
          this.lobby.errorMessage = null;
          this.emitChange();
          done?.(true);
          return;
        }
        case 'join_reject': {
          if (msg.targetId !== this.clientId) return;
          if (this.pendingJoinTimer !== null) {
            clearTimeout(this.pendingJoinTimer);
            this.pendingJoinTimer = null;
          }
          const done = this.pendingJoinResolve;
          this.pendingJoinResolve = null;
          this.closeLocalChannel();
          this.lobby = {
            ...this.makeSoloLobby(),
            status: 'error',
            errorMessage: msg.reason || 'Odaya katılınamadı',
          };
          this.emitChange();
          done?.(false);
          return;
        }
        case 'level_changed': {
          this.lobby.selectedLevelId = msg.levelId;
          this.emitChange();
          return;
        }
        case 'config_changed': {
          this.lobby.gameMode = msg.gameMode === 'classic' ? 'classic' : 'roguelite';
          this.lobby.runMainDish = msg.runMainDish ?? this.lobby.runMainDish;
          this.lobby.runMaxHearts = msg.runMaxHearts === 1 ? 1 : 3;
          this.emitChange();
          return;
        }
        case 'match_start': {
          this.lobby.selectedLevelId = msg.levelId;
          this.lobby.status = 'playing';
          this.emitChange();
          this.emitRemoteState(msg.seq, msg.state);
          return;
        }
        case 'state_sync': {
          if (this.lobby.status !== 'playing') {
            this.lobby.status = 'playing';
            this.emitChange();
          }
          this.emitRemoteState(msg.seq, msg.state);
          return;
        }
        case 'leave': {
          if (msg.role === 'host') {
            this.lobby.status = 'disconnected';
            this.lobby.guestConnected = false;
            this.lobby.errorMessage = 'Oda kapatıldı';
            this.emitChange();
          }
          return;
        }
        default:
          return;
      }
    }
  }

  private async cleanupConnections(notifyPeers: boolean): Promise<void> {
    if (this.transport === 'local') {
      if (notifyPeers && this.channel && this.lobby.roomCode && (this.lobby.role === 'host' || this.lobby.role === 'guest')) {
        this.postLocal({
          kind: 'leave',
          roomCode: this.lobby.roomCode,
          senderId: this.clientId,
          role: this.lobby.role,
        });
      }
      this.closeLocalChannel();
      return;
    }

    // Firebase cleanup
    for (const unsub of this.fbUnsubs) {
      try {
        unsub();
      } catch {
        // ignore listener cleanup errors
      }
    }
    this.fbUnsubs = [];

    if (notifyPeers && this.db && this.activeRoomPath) {
      try {
        if (this.lobby.role === 'host') {
          await remove(ref(this.db, this.activeRoomPath));
        } else if (this.lobby.role === 'guest') {
          await set(ref(this.db, `${this.activeRoomPath}/guest`), null);
        }
      } catch {
        // ignore network errors during leave
      }
    }
    this.activeRoomPath = null;
  }
}
