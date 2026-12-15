import * as THREE from 'three';
import type {
  ChefCustomization,
  CounterStyle,
  FloorTheme,
  GameState,
} from '../types/game';
import { ChefVisual } from './chefMesh';
import { CustomerVisual } from './customerMesh';
import {
  buildKitchen,
  COUNTER_TOP_Y,
  createDesignSelectionHighlight,
  createTargetHighlight,
  updateStationVisual,
  type StationVisual,
  type TargetHighlightVisual,
} from './kitchenBuilder';
import { RenderAssets } from './materialPool';

const CAMERA_FOV = 34;
const CAMERA_DIR_Y = 12.5;
const CAMERA_DIR_Z = 9.5;
const CAMERA_DIR_LEN = Math.hypot(CAMERA_DIR_Y, CAMERA_DIR_Z);
const BACK_Y = CAMERA_DIR_Y / CAMERA_DIR_LEN;
const BACK_Z = CAMERA_DIR_Z / CAMERA_DIR_LEN;
const UP_Y = BACK_Z;
const UP_Z = -BACK_Y;

const DEFAULT_CHEF_CUSTOMIZATIONS: [ChefCustomization, ChefCustomization] = [
  { color: 'coral', hat: 'toque' },
  { color: 'teal', hat: 'toque' },
];

export class KitchenSceneManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sceneBackground: THREE.Color;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly assets: RenderAssets;

  private gridWidth: number;
  private gridHeight: number;
  private levelId: number;
  private theme: FloorTheme;
  private counterStyle: CounterStyle;
  private isRunActive: boolean;
  private lastStationCount = 0;

  private kitchenRoot: THREE.Group | null = null;
  private instancedMeshes: THREE.InstancedMesh[] = [];
  private stations = new Map<string, StationVisual>();
  private stationSignatures = new Map<string, string>();
  private chefs = new Map<string, ChefVisual>();
  private customers = new Map<string, CustomerVisual>();
  private messMeshes = new Map<string, THREE.Group>();
  private highlights = new Map<string, TargetHighlightVisual>();
  private readonly designHighlight: THREE.Group;
  private designSelection: { gx: number; gz: number } | null = null;

  private readonly activePlayerIds = new Set<string>();
  private readonly activeCustomerIds = new Set<string>();
  private readonly activeMessIds = new Set<string>();
  private readonly targetedStations = new Set<string>();
  private readonly scratchVec = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickNdc = new THREE.Vector2();
  private readonly pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4);
  private readonly pickHit = new THREE.Vector3();

  private viewportWidth = 1;
  private viewportHeight = 1;
  private elapsedTime = 0;
  private lastOrdersCompleted = 0;
  private bellBounceTimer = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, initialState: GameState) {
    this.canvas = canvas;
    this.gridWidth = initialState.gridWidth;
    this.gridHeight = initialState.gridHeight;
    this.levelId = initialState.levelId;
    this.theme = initialState.theme;
    this.counterStyle = initialState.counterStyle ?? 'oak';
    this.isRunActive = Boolean(initialState.run?.active);
    this.lastOrdersCompleted = initialState.ordersCompleted;

    // Strict 60 FPS Android WebView renderer configuration
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.sceneBackground = new THREE.Color('#2b2118');
    this.scene.background = this.sceneBackground;

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, 0.5, 90);

    // Lightweight 2-light setup (1 HemisphereLight + 1 warm DirectionalLight, no shadows)
    const hemiLight = new THREE.HemisphereLight(0xfff6e8, 0x5c4636, 1.2);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff0d4, 1.05);
    dirLight.position.set(10, 18, 12);
    dirLight.castShadow = false;
    this.scene.add(dirLight);

    this.assets = new RenderAssets();

    this.designHighlight = createDesignSelectionHighlight(this.assets);
    this.scene.add(this.designHighlight);

    this.rebuildKitchen(initialState);
    this.resize();
    this.sync(initialState, 0);
  }

  private getStationSignature(s: GameState['stations'][number]): string {
    return `${s.type}:${s.crateIngredient ?? ''}:${s.dir ?? 0}:${s.gx},${s.gz}`;
  }

  private hasLayoutChanged(state: GameState): boolean {
    const nextCounterStyle = state.counterStyle ?? 'oak';
    const nextRunActive = Boolean(state.run?.active);
    if (
      state.levelId !== this.levelId ||
      nextRunActive !== this.isRunActive ||
      state.theme !== this.theme ||
      nextCounterStyle !== this.counterStyle ||
      state.gridWidth !== this.gridWidth ||
      state.gridHeight !== this.gridHeight ||
      state.stations.length !== this.lastStationCount
    ) {
      return true;
    }
    for (const s of state.stations) {
      if (this.stationSignatures.get(s.id) !== this.getStationSignature(s)) {
        return true;
      }
    }
    return false;
  }

  private clearKitchenResources(): void {
    for (const visual of this.stations.values()) {
      if (visual.burnerMaterial) {
        this.assets.releaseDynamicMaterial(visual.burnerMaterial);
      }
    }
    for (const im of this.instancedMeshes) {
      im.dispose();
    }
    this.instancedMeshes = [];
    if (this.kitchenRoot) {
      this.scene.remove(this.kitchenRoot);
      this.kitchenRoot = null;
    }
    this.stations.clear();
    this.stationSignatures.clear();
  }

  private rebuildKitchen(state: GameState): void {
    const nextRunActive = Boolean(state.run?.active);
    const modeOrLevelChanged =
      state.levelId !== this.levelId || nextRunActive !== this.isRunActive;

    this.clearKitchenResources();

    this.gridWidth = state.gridWidth;
    this.gridHeight = state.gridHeight;
    this.levelId = state.levelId;
    this.theme = state.theme;
    this.counterStyle = state.counterStyle ?? 'oak';
    this.isRunActive = nextRunActive;
    this.lastStationCount = state.stations.length;
    if (modeOrLevelChanged) {
      this.lastOrdersCompleted = state.ordersCompleted;
      this.bellBounceTimer = 0;
    }
    for (const s of state.stations) {
      this.stationSignatures.set(s.id, this.getStationSignature(s));
    }

    const palette = this.assets.getThemePalette(state.theme);
    this.sceneBackground.setHex(palette.backdropHex);

    const built = buildKitchen(state, this.assets);
    this.kitchenRoot = built.root;
    this.stations = built.stations;
    this.instancedMeshes = built.instancedMeshes;
    this.scene.add(this.kitchenRoot);

    this.updateCameraFraming();
    this.positionDesignSelection();
  }

  private getStationAt(gx: number, gz: number): StationVisual | undefined {
    for (const st of this.stations.values()) {
      if (st.gx === gx && st.gz === gz) return st;
    }
    return undefined;
  }

  private positionDesignSelection(): void {
    if (!this.designSelection) {
      this.designHighlight.visible = false;
      return;
    }
    const { gx, gz } = this.designSelection;
    if (gx < 0 || gx >= this.gridWidth || gz < 0 || gz >= this.gridHeight) {
      this.designHighlight.visible = false;
      return;
    }
    const st = this.getStationAt(gx, gz);
    const y = st
      ? st.type === 'table'
        ? 0.8
        : st.type === 'door'
          ? 0.04
          : COUNTER_TOP_Y + 0.03
      : 0.025;
    this.designHighlight.position.set(gx + 0.5, y, gz + 0.5);
    this.designHighlight.visible = true;
  }

  public setDesignSelection(tile: { gx: number; gz: number } | null): void {
    this.designSelection = tile ? { gx: tile.gx, gz: tile.gz } : null;
    this.positionDesignSelection();
  }

  public pickTileAt(
    clientX: number,
    clientY: number
  ): { gx: number; gz: number } | null {
    if (this.disposed) return null;

    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pickNdc.set(ndcX, ndcY);

    this.raycaster.setFromCamera(this.pickNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.pickPlane, this.pickHit);
    if (!hit) return null;

    const gx = Math.floor(hit.x);
    const gz = Math.floor(hit.z);
    if (gx < 0 || gx >= this.gridWidth || gz < 0 || gz >= this.gridHeight) {
      return null;
    }

    return { gx, gz };
  }

  private updateCameraFraming(): void {
    const aspect = Math.max(0.3, this.viewportWidth / Math.max(1, this.viewportHeight));
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Target slightly north of geometric center so 12x9 restaurant + customer thought bubbles sit comfortably beneath top HUD
    const targetX = this.gridWidth * 0.5;
    const targetY = 0.25;
    const targetZ = this.gridHeight * 0.5 - 0.24;

    const halfVRad = THREE.MathUtils.degToRad(CAMERA_FOV * 0.5);
    const tanV = Math.tan(halfVRad);
    const tanH = tanV * aspect;

    const isPortrait = aspect < 1;
    const fillX = isPortrait ? 0.92 : 0.86;
    const maxTopNDC = isPortrait ? 0.7 : 0.72;
    const maxBottomNDC = isPortrait ? 0.8 : 0.84;

    const minX = -0.32;
    const maxX = this.gridWidth + 0.32;
    const minY = -0.28;
    const maxY = 1.78;
    const minZ = -0.36;
    const maxZ = this.gridHeight + 0.32;

    let requiredDist = 14.5;
    const xs = [minX, maxX];
    const ys = [minY, maxY];
    const zs = [minZ, maxZ];

    for (const x of xs) {
      for (const y of ys) {
        for (const z of zs) {
          const rx = x - targetX;
          const ry = y - targetY;
          const rz = z - targetZ;

          const backDot = ry * BACK_Y + rz * BACK_Z;
          const cy = ry * UP_Y + rz * UP_Z;

          const distX = backDot + Math.abs(rx) / (tanH * fillX);
          const distY =
            cy >= 0
              ? backDot + cy / (tanV * maxTopNDC)
              : backDot + -cy / (tanV * maxBottomNDC);

          if (distX > requiredDist) requiredDist = distX;
          if (distY > requiredDist) requiredDist = distY;
        }
      }
    }

    this.camera.position.set(
      targetX,
      targetY + BACK_Y * requiredDist,
      targetZ + BACK_Z * requiredDist
    );
    this.camera.lookAt(targetX, targetY, targetZ);
    this.camera.updateMatrixWorld();
  }

  public resize(): void {
    if (this.disposed) return;

    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(
      1,
      Math.round(rect.width || this.canvas.clientWidth || window.innerWidth || 1)
    );
    const height = Math.max(
      1,
      Math.round(rect.height || this.canvas.clientHeight || window.innerHeight || 1)
    );

    this.viewportWidth = width;
    this.viewportHeight = height;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(width, height, false);
    this.updateCameraFraming();
  }

  public sync(state: GameState, dt: number): void {
    if (this.disposed) return;

    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsedTime += safeDt;

    // Rebuild static kitchen when level, theme, counterStyle, or custom layout swaps occur
    if (this.hasLayoutChanged(state)) {
      this.rebuildKitchen(state);
    }

    // Trigger golden service bell bounce when an order completes
    if (state.ordersCompleted > this.lastOrdersCompleted) {
      this.bellBounceTimer = 0.42;
    }
    this.lastOrdersCompleted = state.ordersCompleted;
    if (this.bellBounceTimer > 0) {
      this.bellBounceTimer = Math.max(0, this.bellBounceTimer - safeDt);
    }
    const bellBounce = this.bellBounceTimer / 0.42;
    const isPhoneRinging = Boolean(
      state.run?.active &&
        state.phase === 'playing' &&
        state.run.customersSpawned < state.run.customersTotal
    );

    // 1. Update stations
    for (const station of state.stations) {
      const visual = this.stations.get(station.id);
      if (visual) {
        updateStationVisual(
          visual,
          station,
          this.assets,
          this.elapsedTime,
          bellBounce,
          isPhoneRinging
        );
      }
    }

    // 2. Sync players, live chef customizations & color-matched target station highlights
    this.activePlayerIds.clear();
    this.targetedStations.clear();
    const pulse = Math.sin(this.elapsedTime * 7.5);
    const chefCustoms = state.chefCustomizations ?? DEFAULT_CHEF_CUSTOMIZATIONS;

    for (const playerId of Object.keys(state.players)) {
      const player = state.players[playerId];
      this.activePlayerIds.add(playerId);

      const custom =
        chefCustoms[player.colorIndex] ??
        DEFAULT_CHEF_CUSTOMIZATIONS[player.colorIndex];

      let chef = this.chefs.get(playerId);
      if (!chef || chef.colorIndex !== player.colorIndex) {
        if (chef) {
          this.scene.remove(chef.root);
        }
        chef = new ChefVisual(player.colorIndex, this.assets, custom);
        this.chefs.set(playerId, chef);
        this.scene.add(chef.root);
      } else {
        chef.applyCustomization(custom);
      }
      chef.sync(player, safeDt, this.elapsedTime);

      // Color-matched tile frame around player.targetStationId
      let highlight = this.highlights.get(playerId);
      if (!highlight || highlight.chefColor !== custom.color) {
        if (highlight) {
          this.scene.remove(highlight.group);
          highlight.frameMat.dispose();
          highlight.tintMat.dispose();
        }
        highlight = createTargetHighlight(this.assets, custom.color);
        this.highlights.set(playerId, highlight);
        this.scene.add(highlight.group);
      }

      const targetVisual = player.targetStationId
        ? this.stations.get(player.targetStationId)
        : undefined;

      if (targetVisual) {
        const sharedTarget = this.targetedStations.has(targetVisual.id);
        this.targetedStations.add(targetVisual.id);

        const surfaceY =
          targetVisual.type === 'table' ? targetVisual.baseItemY : COUNTER_TOP_Y;
        highlight.group.visible = true;
        highlight.group.position.set(
          targetVisual.gx + 0.5,
          surfaceY + (sharedTarget ? 0.042 : 0.015),
          targetVisual.gz + 0.5
        );
        const s = (sharedTarget ? 1.045 : 1.0) + pulse * 0.015;
        highlight.group.scale.set(s, 1, s);
        highlight.frameMat.opacity = 0.86 + pulse * 0.12;
        highlight.tintMat.opacity = (sharedTarget ? 0.11 : 0.16) + pulse * 0.05;
      } else {
        highlight.group.visible = false;
      }
    }

    // Remove chefs/highlights for players that left
    for (const [id, chef] of this.chefs.entries()) {
      if (!this.activePlayerIds.has(id)) {
        this.scene.remove(chef.root);
        this.chefs.delete(id);
      }
    }
    for (const [id, hl] of this.highlights.entries()) {
      if (!this.activePlayerIds.has(id)) {
        this.scene.remove(hl.group);
        hl.frameMat.dispose();
        hl.tintMat.dispose();
        this.highlights.delete(id);
      }
    }

    // 2.5. Sync 3D walking & seated dining room customers
    this.activeCustomerIds.clear();
    const stateCustomers = state.customers ?? [];
    for (const customer of stateCustomers) {
      this.activeCustomerIds.add(customer.id);
      let visual = this.customers.get(customer.id);
      if (!visual || visual.colorIndex !== customer.colorIndex) {
        if (visual) {
          this.scene.remove(visual.root);
        }
        visual = new CustomerVisual(customer.colorIndex, this.assets);
        this.customers.set(customer.id, visual);
        this.scene.add(visual.root);
      }
      visual.sync(customer, safeDt, this.elapsedTime);
    }

    for (const [id, visual] of this.customers.entries()) {
      if (!this.activeCustomerIds.has(id)) {
        this.scene.remove(visual.root);
        this.customers.delete(id);
      }
    }

    // 2.6. Sync 3D floor mess puddles & mop shrink animation
    this.activeMessIds.clear();
    const stateMesses = state.messes ?? [];
    for (const mess of stateMesses) {
      this.activeMessIds.add(mess.id);
      let group = this.messMeshes.get(mess.id);
      if (!group) {
        group = this.createMessCluster(mess.id);
        this.messMeshes.set(mess.id, group);
        this.scene.add(group);
      }

      group.position.set(mess.gx + 0.5, 0.024, mess.gz + 0.5);

      const progress = Math.min(Math.max(mess.progress, 0), 1);
      const baseScale = 1 - progress * 0.75;
      const baseRotY = (group.userData.baseRotY as number) ?? 0;
      const phase = (group.userData.phase as number) ?? 0;

      if (progress > 0.001) {
        const wobble = Math.sin(this.elapsedTime * 22 + phase) * 0.055;
        group.scale.set(baseScale * (1 + wobble), 1, baseScale * (1 - wobble));
        group.rotation.y = baseRotY + Math.sin(this.elapsedTime * 16 + phase) * 0.14;
      } else {
        group.scale.set(1, 1, 1);
        group.rotation.y = baseRotY;
      }
    }

    for (const [id, group] of this.messMeshes.entries()) {
      if (!this.activeMessIds.has(id)) {
        this.scene.remove(group);
        this.messMeshes.delete(id);
      }
    }

    // 3. Animate design mode selection highlight
    if (this.designSelection && this.designHighlight.visible) {
      const designPulse = Math.sin(this.elapsedTime * 6.5);
      const scale = 1.02 + designPulse * 0.025;
      this.designHighlight.scale.set(scale, 1, scale);
      this.assets.designSelectFrame.opacity = 0.84 + designPulse * 0.14;
      this.assets.designSelectTint.opacity = 0.22 + designPulse * 0.08;
    }

    // 4. Render frame
    this.renderer.render(this.scene, this.camera);
  }

  private createMessCluster(messId: string): THREE.Group {
    let hash = 0;
    for (let i = 0; i < messId.length; i++) {
      hash = (hash * 31 + messId.charCodeAt(i)) | 0;
    }
    const seed = Math.abs(hash);
    const baseRotY = (seed % 360) * (Math.PI / 180);
    const phase = (seed % 100) * 0.0628;

    const group = new THREE.Group();
    group.userData.baseRotY = baseRotY;
    group.userData.phase = phase;
    group.rotation.y = baseRotY;

    // 1 central splash disc
    const mainSplash = new THREE.Mesh(this.assets.messDiscGeo, this.assets.messPuddle);
    mainSplash.scale.set(1.08, 1, 0.92);
    group.add(mainSplash);

    // Subtle wet sheen highlight on the central splash
    const sheen = new THREE.Mesh(this.assets.messDiscGeo, this.assets.messHighlight);
    sheen.position.set(-0.06, 0.003, -0.05);
    sheen.scale.set(0.58, 1, 0.44);
    sheen.rotation.y = 0.4;
    group.add(sheen);

    // 2 smaller offset droplet discs
    const dropA = new THREE.Mesh(this.assets.messDiscGeo, this.assets.messPuddle);
    dropA.position.set(0.26, 0.001, 0.16);
    dropA.scale.set(0.42, 1, 0.36);
    dropA.rotation.y = -0.3;
    group.add(dropA);

    const dropB = new THREE.Mesh(this.assets.messDiscGeo, this.assets.messPuddle);
    dropB.position.set(-0.24, 0.002, 0.19);
    dropB.scale.set(0.32, 1, 0.28);
    dropB.rotation.y = 0.6;
    group.add(dropB);

    // 2 tiny biscuit crumb cubes
    const crumbA = new THREE.Mesh(this.assets.unitBox, this.assets.messCrumb);
    crumbA.position.set(0.11, 0.018, -0.14);
    crumbA.scale.set(0.062, 0.036, 0.052);
    crumbA.rotation.y = 0.55;
    group.add(crumbA);

    const crumbB = new THREE.Mesh(this.assets.unitBox, this.assets.messCrumb);
    crumbB.position.set(-0.15, 0.015, 0.09);
    crumbB.scale.set(0.048, 0.03, 0.046);
    crumbB.rotation.y = -0.75;
    group.add(crumbB);

    return group;
  }

  public projectToScreen(
    worldX: number,
    worldY: number,
    worldZ: number
  ): { x: number; y: number; visible: boolean } {
    this.scratchVec.set(worldX, worldY, worldZ).project(this.camera);

    const visible =
      this.scratchVec.z >= -1 &&
      this.scratchVec.z <= 1 &&
      this.scratchVec.x >= -1.15 &&
      this.scratchVec.x <= 1.15 &&
      this.scratchVec.y >= -1.15 &&
      this.scratchVec.y <= 1.15;

    return {
      x: (this.scratchVec.x * 0.5 + 0.5) * this.viewportWidth,
      y: (-this.scratchVec.y * 0.5 + 0.5) * this.viewportHeight,
      visible,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.clearKitchenResources();
    this.scene.remove(this.designHighlight);
    for (const chef of this.chefs.values()) {
      this.scene.remove(chef.root);
    }
    for (const customer of this.customers.values()) {
      this.scene.remove(customer.root);
    }
    for (const messGroup of this.messMeshes.values()) {
      this.scene.remove(messGroup);
    }
    for (const hl of this.highlights.values()) {
      this.scene.remove(hl.group);
      hl.frameMat.dispose();
      hl.tintMat.dispose();
    }

    this.stations.clear();
    this.stationSignatures.clear();
    this.chefs.clear();
    this.customers.clear();
    this.messMeshes.clear();
    this.highlights.clear();

    this.assets.dispose();
    this.renderer.dispose();
  }
}
