export type IngredientType = 'lettuce' | 'tomato' | 'meat' | 'bun';

export type PrepState = 'raw' | 'chopped' | 'cooked' | 'burnt';

export type RecipeId = 'salad' | 'burger';

export type StationType =
  | 'floor'
  | 'counter'
  | 'crate'
  | 'cutting_board'
  | 'stove'
  | 'sink'
  | 'plate_rack'
  | 'plate_return'
  | 'serving_window'
  | 'trash';

export type ActionContext =
  | 'NONE'
  | 'PICK_UP'
  | 'DROP'
  | 'CHOP'
  | 'COOK'
  | 'WASH'
  | 'SERVE'
  | 'TRASH'
  | 'PLATE';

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

export type ItemState = IngredientItem | PlateItem;

export interface StationState {
  id: string;
  gx: number;
  gz: number;
  type: StationType;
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
}

export interface OrderState {
  id: string;
  recipeId: RecipeId;
  timeLeft: number;
  maxTime: number;
  reward: number;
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

export interface PlayerInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  actionPressed: boolean; // Rising edge (tap)
  actionHeld: boolean; // Continuous hold (chop / wash)
}

export interface RecipeDefinition {
  id: RecipeId;
  name: string;
  ingredients: PlateIngredient[];
  reward: number;
  timeLimit: number;
}

export interface GameState {
  gridWidth: number;
  gridHeight: number;
  phase: 'menu' | 'playing' | 'ended';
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
  pendingPlateReturns: PendingPlateReturn[];
  events: GameEvent[];
}
