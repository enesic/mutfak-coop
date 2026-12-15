export type IngredientType =
  | 'lettuce'
  | 'tomato'
  | 'meat'
  | 'bun'
  | 'cheese'
  | 'dough'
  | 'steak_rare'
  | 'steak_medium'
  | 'steak_well'
  | 'steak'
  | 'pie';

export type PrepState = 'raw' | 'chopped' | 'cooked' | 'burnt';

export type RecipeId =
  | 'salad'
  | 'burger'
  | 'soup'
  | 'cheeseburger'
  | 'steak'
  | 'steak_rare'
  | 'steak_medium'
  | 'steak_well'
  | 'pizza'
  | 'pie';

export type UpgradeId =
  | 'fast_stove'
  | 'sharp_knife'
  | 'turbo_sink'
  | 'extra_time'
  | 'non_slip_shoes';

export type ApplianceId = 'conveyor' | 'mixer' | 'dishwasher' | 'safety_hob';

export type StationDirection = 0 | 1 | 2 | 3; // 0: +X (East), 1: +Z (South), 2: -X (West), 3: -Z (North)

export type StationType =
  | 'floor'
  | 'dining_floor'
  | 'counter'
  | 'crate'
  | 'cutting_board'
  | 'stove'
  | 'safety_hob'
  | 'mixer'
  | 'dishwasher'
  | 'conveyor'
  | 'sink'
  | 'plate_rack'
  | 'plate_return'
  | 'serving_window'
  | 'trash'
  | 'table'
  | 'door'
  | 'plant'
  | 'booking_desk';

export type ActionContext =
  | 'NONE'
  | 'PICK_UP'
  | 'DROP'
  | 'CHOP'
  | 'COOK'
  | 'WASH'
  | 'SERVE'
  | 'TRASH'
  | 'PLATE'
  | 'TAKE_ORDER'
  | 'CALL_CUSTOMER'
  | 'CLEAN';

export interface IngredientItem {
  kind: 'ingredient';
  ingredient: IngredientType;
  prep: PrepState;
}

export interface PlateIngredient {
  ingredient: IngredientType;
  prep: PrepState;
}

export interface PlateItem {
  kind: 'plate';
  dirty: boolean;
  contents: PlateIngredient[];
  matchedRecipeId?: RecipeId;
}

export interface PotItem {
  kind: 'pot';
  ingredient: 'tomato';
  count: number; // 0..3 chopped tomatoes
  maxCount: number; // 3
  prep: 'raw' | 'cooked' | 'burnt';
}

export type ItemState = IngredientItem | PlateItem | PotItem;

export interface StationState {
  id: string;
  gx: number;
  gz: number;
  type: StationType;
  dir?: StationDirection; // Used by conveyor (0=+X, 1=+Z, 2=-X, 3=-Z)
  crateIngredient?: IngredientType;
  item: ItemState | null;
  plateCount: number; // Used by plate_rack and plate_return
  progress: number; // 0..1 for chopping, cooking, washing
  burnProgress: number; // 0..1 after cooking completes on stove; >= 1 turns item burnt
  isWarning: boolean; // True when stove item is cooked and counting down to burn
  isActive: boolean; // True while actively being chopped/washed/cooked
}

export interface PlayerState {
  id: string;
  name: string;
  colorIndex: 0 | 1; // 0 = Coral (P1), 1 = Teal (P2)
  x: number;
  z: number;
  rotY: number;
  isMoving: boolean;
  carrying: ItemState | null;
  targetStationId: string | null;
  actionContext: ActionContext;
  isWorking: boolean;
  dashTimer?: number;
  dashCooldown?: number;
}

export interface OrderState {
  id: string;
  recipeId: RecipeId;
  timeLeft: number;
  maxTime: number;
  reward: number;
  customerId?: string;
  tableStationId?: string;
}

export type CustomerPhase = 'entering' | 'seated_ordering' | 'seated_waiting' | 'eating' | 'leaving';

export interface CustomerState {
  id: string;
  colorIndex: number; // 0..5 jacket color
  phase: CustomerPhase;
  tableStationId: string;
  x: number;
  z: number;
  rotY: number;
  recipeId: RecipeId;
  patience: number;
  maxPatience: number;
  eatProgress: number; // 0..1 while eating
}

export interface PendingPlateReturn {
  id: string;
  timeLeft: number;
}

export interface GameEvent {
  id: string;
  type: 'order_served' | 'order_expired' | 'item_burnt' | 'plate_washed' | 'wrong_dish';
  text: string;
  x?: number;
  z?: number;
  createdAt: number;
}

export type SfxType =
  | 'pickup'
  | 'drop'
  | 'chop'
  | 'cook_done'
  | 'burn_warn'
  | 'burn'
  | 'wash_done'
  | 'serve_ok'
  | 'serve_wrong'
  | 'order_expired'
  | 'shift_end'
  | 'dash';

export interface PlayerInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  actionPressed: boolean; // Rising edge (tap)
  actionHeld: boolean; // Continuous hold (chop / wash)
  dashPressed?: boolean; // Rising edge (tap dash)
}

export interface RecipeDefinition {
  id: RecipeId;
  name: string;
  ingredients: PlateIngredient[];
  reward: number;
  timeLimit: number;
  usesPot?: boolean;
}

export type FloorTheme = 'bistro' | 'terracotta' | 'diner' | 'sage' | 'royal';

export type CounterStyle = 'oak' | 'walnut' | 'marble' | 'mint';

export type ChefColorId = 'coral' | 'teal' | 'lavender' | 'gold' | 'forest' | 'rose';

export type ChefHatStyle = 'toque' | 'bandana' | 'crown';

export interface ChefCustomization {
  color: ChefColorId;
  hat: ChefHatStyle;
}

export interface RestaurantCustomization {
  restaurantName: string;
  themeOverride: FloorTheme | 'level';
  counterStyle: CounterStyle;
  chefs: [ChefCustomization, ChefCustomization];
  customLayouts: Record<number, string[]>;
}

export interface LevelDefinition {
  id: number;
  name: string;
  subtitle: string;
  theme: FloorTheme;
  dayDuration: number;
  allowedRecipes: RecipeId[];
  starThresholds: [number, number, number];
  /** 7 rows x 10 cols compact map codes */
  layout: string[];
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  costs: [number, number, number];
  effectLabels: [string, string, string];
}

export interface ApplianceDefinition {
  id: ApplianceId;
  name: string;
  description: string;
  cost: number;
}

export interface PlayerProgress {
  coins: number;
  unlockedLevel: number;
  levelStars: Record<number, number>;
  upgrades: Record<UpgradeId, number>;
  ownedAppliances: Record<ApplianceId, number>;
  soundEnabled: boolean;
  customization: RestaurantCustomization;
}

export type BlueprintKind =
  | ApplianceId
  | 'extra_table'
  | 'extra_stove'
  | 'extra_board'
  | 'extra_plates';

export interface BlueprintOffer {
  id: string;
  kind: BlueprintKind;
  name: string;
  description: string;
  cost: number;
  purchased: boolean;
}

export type RunMainDish = 'steak' | 'salad' | 'burger' | 'pizza' | 'soup' | 'pie';

export type RunCardId =
  | 'rush_hour'
  | 'impatient_guests'
  | 'messy_eaters'
  | 'generous_tips'
  | 'side_salad'
  | 'side_soup'
  | 'fast_eaters'
  | 'double_booking';

export interface RunCardDefinition {
  id: RunCardId;
  title: string;
  subtitle: string;
  category: 'menu' | 'rule';
  badge: string;
}

export interface MessState {
  id: string;
  gx: number;
  gz: number;
  progress: number; // 0..1 while being mopped
}

export interface RunState {
  active: boolean;
  day: number; // 1..15
  maxDays: number; // 15
  mainDish: RunMainDish;
  hearts: number;
  maxHearts: number; // 1 (Classic PlateUp!) or 3 (Cozy Co-op)
  customersTotal: number;
  customersSpawned: number;
  customersServed: number;
  runCoins: number;
  blueprints: BlueprintOffer[];
  cabinetBlueprint: BlueprintOffer | null;
  rerollCost: number;
  pendingPlacement: BlueprintKind | null;
  activeCards: RunCardId[];
  pendingCards: RunCardId[];
}

export interface GameState {
  gridWidth: number;
  gridHeight: number;
  levelId: number;
  levelName: string;
  restaurantName: string;
  theme: FloorTheme;
  counterStyle: CounterStyle;
  chefCustomizations: [ChefCustomization, ChefCustomization];
  allowedRecipes: RecipeId[];
  starThresholds: [number, number, number];
  earnedStars: number;
  upgrades: Record<UpgradeId, number>;
  phase: 'menu' | 'prep' | 'playing' | 'card_pick' | 'ended' | 'gameover' | 'franchise';
  run?: RunState;
  elapsedTime: number;
  timeRemaining: number;
  dayDuration: number;
  score: number;
  tips: number;
  combo: number;
  ordersCompleted: number;
  ordersFailed: number;
  players: Record<string, PlayerState>;
  stations: StationState[];
  orders: OrderState[];
  customers: CustomerState[];
  messes: MessState[];
  pendingPlateReturns: PendingPlateReturn[];
  events: GameEvent[];
  sfxQueue: SfxType[];
}

export type CoopRole = 'solo' | 'host' | 'guest';

export type CoopTransportMode = 'firebase' | 'local';

export type RoomStatus = 'idle' | 'connecting' | 'waiting' | 'ready' | 'playing' | 'disconnected' | 'error';

export interface NetworkInputPacket {
  moveX: number;
  moveZ: number;
  actionSeq: number; // Increments on every actionPressed so edge taps are never missed
  actionHeld: boolean;
  dashSeq?: number; // Increments on every dashPressed
  ts: number;
}

export interface CoopLobbyState {
  role: CoopRole;
  transport: CoopTransportMode;
  status: RoomStatus;
  roomCode: string | null;
  hostName: string;
  guestName: string | null;
  guestConnected: boolean;
  selectedLevelId: number;
  gameMode: 'classic' | 'roguelite';
  runMainDish: RunMainDish;
  runMaxHearts: 1 | 3;
  errorMessage: string | null;
}

