import * as THREE from 'three';
import type {
  ChefColorId,
  GameState,
  IngredientType,
  StationDirection,
  StationState,
  StationType,
} from '../types/game';
import {
  createCrateIconMesh,
  createItemVisual,
  createPlateBaseMesh,
  createSmokePuffs,
  getItemVisualKey,
  updateSmokePuffs,
  type ItemVisual,
} from './itemMesh';
import {
  CHEF_COLOR_HEX,
  type CounterPalette,
  type RenderAssets,
  type ThemePalette,
} from './materialPool';

export const COUNTER_TOP_Y = 0.84;
const MAX_STACK_PLATES = 8;

export interface StationVisual {
  id: string;
  gx: number;
  gz: number;
  type: StationType;
  crateIngredient?: IngredientType;
  group: THREE.Group;
  itemAnchor: THREE.Group;
  baseItemY: number;
  itemKey: string;
  itemVisual: ItemVisual | null;
  burnerMaterial?: THREE.MeshLambertMaterial;
  panGroup?: THREE.Group;
  warningSmokeGroup?: THREE.Group;
  warningSmokePuffs?: THREE.Mesh[];
  bubblesGroup?: THREE.Group;
  bubbles?: THREE.Mesh[];
  bubblesBaseY?: number;
  knifeGroup?: THREE.Group;
  plateStack?: THREE.Group[];
  bellGroup?: THREE.Group;
  conveyorBeltGroup?: THREE.Group;
  conveyorChevrons?: THREE.Group[];
  mixerHeadGroup?: THREE.Group;
  mixerHeadBaseY?: number;
  mixerBladeGroup?: THREE.Group;
  dishwasherLeds?: THREE.Mesh[];
  dishwasherGlass?: THREE.Mesh;
  safetyShieldRing?: THREE.Mesh;
  phoneHandsetGroup?: THREE.Group;
  phoneHandsetBaseY?: number;
}

export interface KitchenBuildResult {
  root: THREE.Group;
  stations: Map<string, StationVisual>;
  instancedMeshes: THREE.InstancedMesh[];
}

function addModularCabinet(
  group: THREE.Group,
  assets: RenderAssets,
  counterPalette: CounterPalette
): void {
  // Base toe-kick plinth
  const kick = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  kick.scale.set(0.9, 0.1, 0.9);
  kick.position.y = 0.05;
  group.add(kick);

  // Main modular cabinet body
  const body = new THREE.Mesh(assets.unitBox, counterPalette.cabinet);
  body.scale.set(0.96, 0.66, 0.96);
  body.position.y = 0.42;
  group.add(body);

  // Subtle decorative front/back panel trim
  const panel = new THREE.Mesh(assets.unitBox, counterPalette.trim);
  panel.scale.set(0.76, 0.44, 0.975);
  panel.position.y = 0.42;
  group.add(panel);

  // Counter top slab (top surface at y = 0.84)
  const top = new THREE.Mesh(assets.unitBox, counterPalette.top);
  top.scale.set(0.99, 0.1, 0.99);
  top.position.y = 0.79;
  group.add(top);
}

function buildCrateStation(
  station: StationState,
  group: THREE.Group,
  assets: RenderAssets
): number {
  const core = new THREE.Mesh(assets.unitBox, assets.woodCrate);
  core.scale.set(0.88, 0.76, 0.88);
  core.position.y = 0.38;
  group.add(core);

  // 4 corner posts
  const postOffsets: [number, number][] = [
    [-0.41, -0.41],
    [0.41, -0.41],
    [-0.41, 0.41],
    [0.41, 0.41],
  ];
  for (const [px, pz] of postOffsets) {
    const post = new THREE.Mesh(assets.unitBox, assets.woodDark);
    post.scale.set(0.11, 0.82, 0.11);
    post.position.set(px, 0.41, pz);
    group.add(post);
  }

  // Horizontal wooden slats around sides
  for (const sy of [0.16, 0.42, 0.68]) {
    const slatFB = new THREE.Mesh(assets.unitBox, assets.woodDark);
    slatFB.scale.set(0.94, 0.08, 0.91);
    slatFB.position.y = sy;
    group.add(slatFB);
  }

  // Top rim & light tray inset
  const topRim = new THREE.Mesh(assets.unitBox, assets.woodDark);
  topRim.scale.set(0.94, 0.06, 0.94);
  topRim.position.y = 0.8;
  group.add(topRim);

  const topInlay = new THREE.Mesh(assets.unitBox, assets.woodLight);
  topInlay.scale.set(0.76, 0.04, 0.76);
  topInlay.position.y = 0.82;
  group.add(topInlay);

  // Distinct miniature food icon preview on top of crate
  if (station.crateIngredient) {
    const icon = createCrateIconMesh(station.crateIngredient, assets);
    icon.position.set(0, 0.84, 0);
    group.add(icon);
  }

  return 0.86;
}

function buildCuttingBoardStation(
  group: THREE.Group,
  assets: RenderAssets,
  counterPalette: CounterPalette
): { baseItemY: number; knifeGroup: THREE.Group } {
  addModularCabinet(group, assets, counterPalette);

  // Wooden chopping board
  const board = new THREE.Mesh(assets.unitBox, assets.woodLight);
  board.scale.set(0.62, 0.042, 0.48);
  board.position.set(-0.04, COUNTER_TOP_Y + 0.021, 0.02);
  group.add(board);

  // Decorative wood grain stripe
  const stripe = new THREE.Mesh(assets.unitBox, assets.woodDark);
  stripe.scale.set(0.62, 0.044, 0.05);
  stripe.position.set(-0.04, COUNTER_TOP_Y + 0.021, -0.15);
  group.add(stripe);

  // Silver chef knife resting beside board (animates when chopping)
  const knifeGroup = new THREE.Group();
  knifeGroup.position.set(0.32, COUNTER_TOP_Y + 0.035, 0.04);

  const handle = new THREE.Mesh(assets.unitBox, assets.woodDark);
  handle.scale.set(0.05, 0.04, 0.14);
  handle.position.set(0, 0, 0.12);
  knifeGroup.add(handle);

  const blade = new THREE.Mesh(assets.unitBox, assets.steel);
  blade.scale.set(0.02, 0.055, 0.24);
  blade.position.set(0, 0.005, -0.06);
  knifeGroup.add(blade);

  group.add(knifeGroup);

  return { baseItemY: COUNTER_TOP_Y + 0.044, knifeGroup };
}

function buildStoveStation(
  group: THREE.Group,
  assets: RenderAssets
): {
  baseItemY: number;
  burnerMaterial: THREE.MeshLambertMaterial;
  panGroup: THREE.Group;
  warningSmokeGroup: THREE.Group;
  warningSmokePuffs: THREE.Mesh[];
} {
  // Charcoal stove appliance body
  const body = new THREE.Mesh(assets.unitBox, assets.applianceDark);
  body.scale.set(0.96, 0.78, 0.96);
  body.position.y = 0.39;
  group.add(body);

  // Metallic stovetop bezel
  const topPlate = new THREE.Mesh(assets.unitBox, assets.applianceTrim);
  topPlate.scale.set(0.96, 0.06, 0.96);
  topPlate.position.y = 0.81;
  group.add(topPlate);

  // Front oven door frame & handle
  const ovenDoor = new THREE.Mesh(assets.unitBox, assets.applianceTrim);
  ovenDoor.scale.set(0.74, 0.44, 0.035);
  ovenDoor.position.set(0, 0.34, 0.48);
  group.add(ovenDoor);

  const ovenWindow = new THREE.Mesh(assets.unitBox, assets.panIron);
  ovenWindow.scale.set(0.56, 0.24, 0.045);
  ovenWindow.position.set(0, 0.34, 0.482);
  group.add(ovenWindow);

  const ovenHandle = new THREE.Mesh(assets.unitBox, assets.steel);
  ovenHandle.scale.set(0.54, 0.035, 0.055);
  ovenHandle.position.set(0, 0.52, 0.505);
  group.add(ovenHandle);

  // Control knobs
  for (const kx of [-0.24, 0, 0.24]) {
    const knob = new THREE.Mesh(assets.unitCylinder12, assets.steel);
    knob.scale.set(0.065, 0.045, 0.065);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.69, 0.49);
    group.add(knob);
  }

  // Dedicated burner ring material for independent glow/warning pulse
  const burnerMaterial = assets.createDynamicBurnerMaterial();
  const burner = new THREE.Mesh(assets.unitCylinder16, burnerMaterial);
  burner.scale.set(0.56, 0.025, 0.56);
  burner.position.y = COUNTER_TOP_Y + 0.012;
  group.add(burner);

  // Black cast-iron frying pan (hidden automatically when a soup pot sits on this burner)
  const panGroup = new THREE.Group();
  const panOuter = new THREE.Mesh(assets.unitCylinder16, assets.panIron);
  panOuter.scale.set(0.52, 0.075, 0.52);
  panOuter.position.y = COUNTER_TOP_Y + 0.058;
  panGroup.add(panOuter);

  const panInner = new THREE.Mesh(assets.unitCylinder16, assets.applianceDark);
  panInner.scale.set(0.45, 0.02, 0.45);
  panInner.position.y = COUNTER_TOP_Y + 0.09;
  panGroup.add(panInner);

  const panHandle = new THREE.Mesh(assets.unitBox, assets.panIron);
  panHandle.scale.set(0.065, 0.035, 0.3);
  panHandle.position.set(0.24, COUNTER_TOP_Y + 0.095, 0.24);
  panHandle.rotation.y = Math.PI * 0.25;
  panGroup.add(panHandle);
  group.add(panGroup);

  // Rising warning smoke cubes (hidden unless isWarning)
  const smoke = createSmokePuffs(assets, 4);
  smoke.group.visible = false;
  group.add(smoke.group);

  return {
    baseItemY: COUNTER_TOP_Y + 0.095,
    burnerMaterial,
    panGroup,
    warningSmokeGroup: smoke.group,
    warningSmokePuffs: smoke.puffs,
  };
}

function getConveyorRotationY(dir: StationDirection = 0): number {
  switch (dir) {
    case 1:
      return -Math.PI * 0.5; // +Z (South)
    case 2:
      return Math.PI; // -X (West)
    case 3:
      return Math.PI * 0.5; // -Z (North)
    case 0:
    default:
      return 0; // +X (East)
  }
}

function buildConveyorStation(
  station: StationState,
  group: THREE.Group,
  assets: RenderAssets
): {
  baseItemY: number;
  conveyorBeltGroup: THREE.Group;
  conveyorChevrons: THREE.Group[];
} {
  // Toe-kick base plinth
  const kick = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  kick.scale.set(0.9, 0.08, 0.9);
  kick.position.y = 0.04;
  group.add(kick);

  // Industrial steel base cabinet
  const body = new THREE.Mesh(assets.unitBox, assets.conveyorSteel);
  body.scale.set(0.94, 0.64, 0.94);
  body.position.y = 0.4;
  group.add(body);

  // Upper dark steel collar bezel
  const collar = new THREE.Mesh(assets.unitBox, assets.steelDark);
  collar.scale.set(0.96, 0.07, 0.96);
  collar.position.y = 0.74;
  group.add(collar);

  // Industrial front/side service plate trim
  const servicePlate = new THREE.Mesh(assets.unitBox, assets.steelDark);
  servicePlate.scale.set(0.7, 0.34, 0.96);
  servicePlate.position.y = 0.38;
  group.add(servicePlate);

  // Directional belt assembly (local +X is forward along station.dir)
  const conveyorBeltGroup = new THREE.Group();
  conveyorBeltGroup.rotation.y = getConveyorRotationY(station.dir ?? 0);

  // Dark rubber belt bed (top surface at y = 0.83)
  const beltBed = new THREE.Mesh(assets.unitBox, assets.conveyorBelt);
  beltBed.scale.set(0.9, 0.06, 0.66);
  beltBed.position.y = 0.8;
  conveyorBeltGroup.add(beltBed);

  // Metallic side guide rails
  for (const rz of [-0.39, 0.39]) {
    const rail = new THREE.Mesh(assets.unitBox, assets.steel);
    rail.scale.set(0.96, 0.11, 0.1);
    rail.position.set(0, 0.815, rz);
    conveyorBeltGroup.add(rail);
  }

  // End steel belt rollers
  for (const rx of [-0.45, 0.45]) {
    const roller = new THREE.Mesh(assets.unitCylinder12, assets.steelDark);
    roller.scale.set(0.08, 0.68, 0.08);
    roller.rotation.x = Math.PI * 0.5;
    roller.position.set(rx, 0.79, 0);
    conveyorBeltGroup.add(roller);
  }

  // 3 bright yellow chevron/arrow bars pointing toward local +X
  const conveyorChevrons: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const chevron = new THREE.Group();
    chevron.position.set(-0.22 + i * 0.22, 0.838, 0);

    const upperArm = new THREE.Mesh(assets.unitBox, assets.conveyorChevron);
    upperArm.scale.set(0.19, 0.016, 0.055);
    upperArm.position.set(0, 0, -0.064);
    upperArm.rotation.y = -Math.PI * 0.25;
    chevron.add(upperArm);

    const lowerArm = new THREE.Mesh(assets.unitBox, assets.conveyorChevron);
    lowerArm.scale.set(0.19, 0.016, 0.055);
    lowerArm.position.set(0, 0, 0.064);
    lowerArm.rotation.y = Math.PI * 0.25;
    chevron.add(lowerArm);

    conveyorBeltGroup.add(chevron);
    conveyorChevrons.push(chevron);
  }

  group.add(conveyorBeltGroup);

  return {
    baseItemY: COUNTER_TOP_Y + 0.01,
    conveyorBeltGroup,
    conveyorChevrons,
  };
}

function buildMixerStation(
  group: THREE.Group,
  assets: RenderAssets
): {
  baseItemY: number;
  mixerHeadGroup: THREE.Group;
  mixerHeadBaseY: number;
  mixerBladeGroup: THREE.Group;
} {
  // Base toe-kick plinth
  const kick = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  kick.scale.set(0.9, 0.1, 0.9);
  kick.position.y = 0.05;
  group.add(kick);

  // Sleek white/cream appliance cabinet body
  const body = new THREE.Mesh(assets.unitBox, assets.mixerWhite);
  body.scale.set(0.96, 0.66, 0.96);
  body.position.y = 0.42;
  group.add(body);

  // Front decorative panel + cobalt control band
  const frontPanel = new THREE.Mesh(assets.unitBox, assets.cabinetTrim);
  frontPanel.scale.set(0.76, 0.34, 0.025);
  frontPanel.position.set(0, 0.32, 0.48);
  group.add(frontPanel);

  const cobaltBand = new THREE.Mesh(assets.unitBox, assets.mixerCobalt);
  cobaltBand.scale.set(0.82, 0.11, 0.032);
  cobaltBand.position.set(0, 0.64, 0.48);
  group.add(cobaltBand);

  const dial = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  dial.scale.set(0.068, 0.04, 0.068);
  dial.rotation.x = Math.PI * 0.5;
  dial.position.set(0.26, 0.64, 0.495);
  group.add(dial);

  // Brushed stainless countertop slab (top at y = 0.84)
  const topSlab = new THREE.Mesh(assets.unitBox, assets.steel);
  topSlab.scale.set(0.99, 0.08, 0.99);
  topSlab.position.y = 0.8;
  group.add(topSlab);

  // Stand-mixer cobalt pedestal baseplate
  const pedestal = new THREE.Mesh(assets.unitBox, assets.mixerCobaltDark);
  pedestal.scale.set(0.36, 0.045, 0.56);
  pedestal.position.set(0, 0.862, -0.07);
  group.add(pedestal);

  // Stainless steel mixing bowl
  const bowlOuter = new THREE.Mesh(assets.unitCylinder16, assets.steel);
  bowlOuter.scale.set(0.48, 0.21, 0.48);
  bowlOuter.position.set(0, 0.965, 0.03);
  group.add(bowlOuter);

  const bowlInner = new THREE.Mesh(assets.unitCylinder16, assets.steelDark);
  bowlInner.scale.set(0.41, 0.02, 0.41);
  bowlInner.position.set(0, 1.062, 0.03);
  group.add(bowlInner);

  const bowlRim = new THREE.Mesh(assets.unitCylinder16, assets.steel);
  bowlRim.scale.set(0.51, 0.024, 0.51);
  bowlRim.position.set(0, 1.06, 0.03);
  group.add(bowlRim);

  // Curved cobalt-blue stand-mixer back arm
  const backNeck = new THREE.Mesh(assets.unitBox, assets.mixerCobalt);
  backNeck.scale.set(0.19, 0.4, 0.2);
  backNeck.position.set(0, 1.06, -0.3);
  backNeck.rotation.x = 0.14;
  group.add(backNeck);

  const elbow = new THREE.Mesh(assets.unitCylinder12, assets.mixerCobaltDark);
  elbow.scale.set(0.2, 0.2, 0.2);
  elbow.rotation.z = Math.PI * 0.5;
  elbow.position.set(0, 1.24, -0.24);
  group.add(elbow);

  // Overhead stand-mixer head (vibrates subtly when active)
  const mixerHeadBaseY = 1.27;
  const mixerHeadGroup = new THREE.Group();
  mixerHeadGroup.position.set(0, mixerHeadBaseY, -0.08);

  const motorBody = new THREE.Mesh(assets.unitBox, assets.mixerCobalt);
  motorBody.scale.set(0.24, 0.17, 0.46);
  mixerHeadGroup.add(motorBody);

  const motorNose = new THREE.Mesh(assets.unitCylinder12, assets.mixerCobalt);
  motorNose.scale.set(0.23, 0.17, 0.23);
  motorNose.position.set(0, 0, 0.2);
  mixerHeadGroup.add(motorNose);

  const chromeTrim = new THREE.Mesh(assets.unitBox, assets.steel);
  chromeTrim.scale.set(0.256, 0.036, 0.42);
  chromeTrim.position.set(0, -0.01, -0.01);
  mixerHeadGroup.add(chromeTrim);

  const rearCap = new THREE.Mesh(assets.unitBox, assets.steel);
  rearCap.scale.set(0.15, 0.11, 0.045);
  rearCap.position.set(0, 0, -0.235);
  mixerHeadGroup.add(rearCap);

  const chuck = new THREE.Mesh(assets.unitCylinder12, assets.steelDark);
  chuck.scale.set(0.075, 0.07, 0.075);
  chuck.position.set(0, -0.105, 0.11);
  mixerHeadGroup.add(chuck);

  group.add(mixerHeadGroup);

  // Silver spinning blade assembly inside the bowl
  const mixerBladeGroup = new THREE.Group();
  mixerBladeGroup.position.set(0, 1.09, 0.03);

  const spindle = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  spindle.scale.set(0.036, 0.14, 0.036);
  spindle.position.y = 0.03;
  mixerBladeGroup.add(spindle);

  const bladeX = new THREE.Mesh(assets.unitBox, assets.steel);
  bladeX.scale.set(0.3, 0.022, 0.055);
  bladeX.position.y = -0.01;
  mixerBladeGroup.add(bladeX);

  const bladeZ = new THREE.Mesh(assets.unitBox, assets.steel);
  bladeZ.scale.set(0.055, 0.022, 0.3);
  bladeZ.position.y = -0.01;
  mixerBladeGroup.add(bladeZ);

  for (const bx of [-0.135, 0.135]) {
    const tip = new THREE.Mesh(assets.unitBox, assets.steel);
    tip.scale.set(0.034, 0.068, 0.034);
    tip.position.set(bx, 0.02, 0);
    mixerBladeGroup.add(tip);
  }

  group.add(mixerBladeGroup);

  return {
    baseItemY: COUNTER_TOP_Y + 0.16,
    mixerHeadGroup,
    mixerHeadBaseY,
    mixerBladeGroup,
  };
}

function buildDishwasherStation(
  group: THREE.Group,
  assets: RenderAssets
): {
  baseItemY: number;
  dishwasherLeds: THREE.Mesh[];
  dishwasherGlass: THREE.Mesh;
  bubblesGroup: THREE.Group;
  bubbles: THREE.Mesh[];
} {
  // Base plinth
  const kick = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  kick.scale.set(0.92, 0.08, 0.92);
  kick.position.y = 0.04;
  group.add(kick);

  // Brushed silver/white front-loading dishwasher cabinet
  const body = new THREE.Mesh(assets.unitBox, assets.dishwasherBody);
  body.scale.set(0.96, 0.72, 0.96);
  body.position.y = 0.44;
  group.add(body);

  // Top brushed stainless countertop lid (top at y = 0.84)
  const topLid = new THREE.Mesh(assets.unitBox, assets.steel);
  topLid.scale.set(0.98, 0.06, 0.98);
  topLid.position.y = 0.81;
  group.add(topLid);

  // Rear top steam vent grate
  const vent = new THREE.Mesh(assets.unitBox, assets.steelDark);
  vent.scale.set(0.56, 0.014, 0.1);
  vent.position.set(0, 0.845, -0.32);
  group.add(vent);

  // Front loading door bezel & handle
  const doorFrame = new THREE.Mesh(assets.unitBox, assets.steel);
  doorFrame.scale.set(0.82, 0.5, 0.035);
  doorFrame.position.set(0, 0.35, 0.475);
  group.add(doorFrame);

  // Dark-blue tinted front glass window
  const dishwasherGlass = new THREE.Mesh(assets.unitBox, assets.dishwasherGlass);
  dishwasherGlass.scale.set(0.64, 0.32, 0.042);
  dishwasherGlass.position.set(0, 0.33, 0.48);
  group.add(dishwasherGlass);

  const doorHandle = new THREE.Mesh(assets.unitBox, assets.steelDark);
  doorHandle.scale.set(0.56, 0.035, 0.052);
  doorHandle.position.set(0, 0.56, 0.505);
  group.add(doorHandle);

  // Top front control panel fascia + rotary dial + status LEDs
  const controlPanel = new THREE.Mesh(assets.unitBox, assets.applianceDark);
  controlPanel.scale.set(0.86, 0.11, 0.035);
  controlPanel.position.set(0, 0.7, 0.48);
  group.add(controlPanel);

  const dial = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  dial.scale.set(0.075, 0.045, 0.075);
  dial.rotation.x = Math.PI * 0.5;
  dial.position.set(-0.26, 0.7, 0.495);
  group.add(dial);

  const dishwasherLeds: THREE.Mesh[] = [];
  for (const lx of [0.0, 0.13, 0.26]) {
    const led = new THREE.Mesh(assets.unitBox, assets.dishwasherLedIdle);
    led.scale.set(0.065, 0.038, 0.02);
    led.position.set(lx, 0.7, 0.502);
    group.add(led);
    dishwasherLeds.push(led);
  }

  // Top-edge status indicator bar so active green/cyan LED pops from isometric angle
  const topLed = new THREE.Mesh(assets.unitBox, assets.dishwasherLedIdle);
  topLed.scale.set(0.3, 0.02, 0.055);
  topLed.position.set(0.22, 0.845, 0.41);
  group.add(topLed);
  dishwasherLeds.push(topLed);

  // Animated soap bubbles rising on top when actively washing
  const bubblesGroup = new THREE.Group();
  bubblesGroup.visible = false;
  const bubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(assets.bubbleSphere, assets.bubble);
    bubblesGroup.add(b);
    bubbles.push(b);
  }
  group.add(bubblesGroup);

  return {
    baseItemY: COUNTER_TOP_Y + 0.01,
    dishwasherLeds,
    dishwasherGlass,
    bubblesGroup,
    bubbles,
  };
}

function buildSafetyHobStation(
  group: THREE.Group,
  assets: RenderAssets
): {
  baseItemY: number;
  burnerMaterial: THREE.MeshLambertMaterial;
  panGroup: THREE.Group;
  safetyShieldRing: THREE.Mesh;
} {
  // Distinct royal-blue enamel safety hob body
  const body = new THREE.Mesh(assets.unitBox, assets.safetyHobBlue);
  body.scale.set(0.96, 0.78, 0.96);
  body.position.y = 0.39;
  group.add(body);

  // Brushed-steel stovetop bezel
  const topPlate = new THREE.Mesh(assets.unitBox, assets.safetyHobTrim);
  topPlate.scale.set(0.96, 0.06, 0.96);
  topPlate.position.y = 0.81;
  group.add(topPlate);

  // Front brushed-steel panel door & royal-blue inset
  const ovenDoor = new THREE.Mesh(assets.unitBox, assets.steel);
  ovenDoor.scale.set(0.74, 0.44, 0.035);
  ovenDoor.position.set(0, 0.34, 0.48);
  group.add(ovenDoor);

  const ovenWindow = new THREE.Mesh(assets.unitBox, assets.safetyHobDark);
  ovenWindow.scale.set(0.56, 0.24, 0.045);
  ovenWindow.position.set(0, 0.34, 0.482);
  group.add(ovenWindow);

  const ovenHandle = new THREE.Mesh(assets.unitBox, assets.steel);
  ovenHandle.scale.set(0.54, 0.035, 0.055);
  ovenHandle.position.set(0, 0.52, 0.505);
  group.add(ovenHandle);

  // Brushed-steel control knobs + front cyan safety badge strip
  for (const kx of [-0.24, 0, 0.24]) {
    const knob = new THREE.Mesh(assets.unitCylinder12, assets.steel);
    knob.scale.set(0.065, 0.045, 0.065);
    knob.rotation.x = Math.PI * 0.5;
    knob.position.set(kx, 0.69, 0.49);
    group.add(knob);
  }

  const safetyBadge = new THREE.Mesh(assets.unitBox, assets.safetyShieldRing);
  safetyBadge.scale.set(0.24, 0.026, 0.025);
  safetyBadge.position.set(0, 0.76, 0.49);
  group.add(safetyBadge);

  // Dedicated induction burner disc
  const burnerMaterial = assets.createDynamicBurnerMaterial();
  const burner = new THREE.Mesh(assets.unitCylinder16, burnerMaterial);
  burner.scale.set(0.54, 0.025, 0.54);
  burner.position.y = COUNTER_TOP_Y + 0.012;
  group.add(burner);

  // Glowing cool-cyan/blue safety shield ring framing the burner
  const safetyShieldRing = new THREE.Mesh(
    assets.safetyRingGeo,
    assets.safetyShieldRing
  );
  safetyShieldRing.position.y = COUNTER_TOP_Y + 0.03;
  group.add(safetyShieldRing);

  // Cast-iron frying pan (hidden automatically when a PotItem sits on top)
  const panGroup = new THREE.Group();
  const panOuter = new THREE.Mesh(assets.unitCylinder16, assets.panIron);
  panOuter.scale.set(0.52, 0.075, 0.52);
  panOuter.position.y = COUNTER_TOP_Y + 0.058;
  panGroup.add(panOuter);

  const panInner = new THREE.Mesh(assets.unitCylinder16, assets.applianceDark);
  panInner.scale.set(0.45, 0.02, 0.45);
  panInner.position.y = COUNTER_TOP_Y + 0.09;
  panGroup.add(panInner);

  const panHandle = new THREE.Mesh(assets.unitBox, assets.panIron);
  panHandle.scale.set(0.065, 0.035, 0.3);
  panHandle.position.set(0.24, COUNTER_TOP_Y + 0.095, 0.24);
  panHandle.rotation.y = Math.PI * 0.25;
  panGroup.add(panHandle);
  group.add(panGroup);

  return {
    baseItemY: COUNTER_TOP_Y + 0.095,
    burnerMaterial,
    panGroup,
    safetyShieldRing,
  };
}

function buildSinkStation(
  group: THREE.Group,
  assets: RenderAssets,
  counterPalette: CounterPalette
): {
  baseItemY: number;
  bubblesGroup: THREE.Group;
  bubbles: THREE.Mesh[];
} {
  // Modular cabinet base matching counter style
  const kick = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  kick.scale.set(0.9, 0.1, 0.9);
  kick.position.y = 0.05;
  group.add(kick);

  const body = new THREE.Mesh(assets.unitBox, counterPalette.cabinet);
  body.scale.set(0.96, 0.64, 0.96);
  body.position.y = 0.41;
  group.add(body);

  // Recessed stainless basin bottom
  const basinFloor = new THREE.Mesh(assets.unitBox, assets.steelDark);
  basinFloor.scale.set(0.76, 0.06, 0.68);
  basinFloor.position.set(0, 0.72, 0.04);
  group.add(basinFloor);

  // 4 stainless counter top bezel borders forming recessed sink
  const rimBack = new THREE.Mesh(assets.unitBox, assets.steel);
  rimBack.scale.set(0.98, 0.11, 0.22);
  rimBack.position.set(0, 0.785, -0.38);
  group.add(rimBack);

  const rimFront = new THREE.Mesh(assets.unitBox, assets.steel);
  rimFront.scale.set(0.98, 0.11, 0.14);
  rimFront.position.set(0, 0.785, 0.42);
  group.add(rimFront);

  const rimLeft = new THREE.Mesh(assets.unitBox, assets.steel);
  rimLeft.scale.set(0.14, 0.11, 0.72);
  rimLeft.position.set(-0.42, 0.785, 0.04);
  group.add(rimLeft);

  const rimRight = new THREE.Mesh(assets.unitBox, assets.steel);
  rimRight.scale.set(0.14, 0.11, 0.72);
  rimRight.position.set(0.42, 0.785, 0.04);
  group.add(rimRight);

  // Light-blue water surface
  const water = new THREE.Mesh(assets.unitBox, assets.water);
  water.scale.set(0.7, 0.025, 0.62);
  water.position.set(0, 0.775, 0.04);
  group.add(water);

  // Curved stainless faucet at the back
  const faucetBase = new THREE.Mesh(assets.unitCylinder12, assets.steelDark);
  faucetBase.scale.set(0.1, 0.05, 0.1);
  faucetBase.position.set(0, 0.86, -0.38);
  group.add(faucetBase);

  const faucetPost = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  faucetPost.scale.set(0.055, 0.24, 0.055);
  faucetPost.position.set(0, 0.99, -0.38);
  group.add(faucetPost);

  const faucetArch = new THREE.Mesh(assets.unitBox, assets.steel);
  faucetArch.scale.set(0.052, 0.052, 0.22);
  faucetArch.position.set(0, 1.1, -0.29);
  group.add(faucetArch);

  const faucetNozzle = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  faucetNozzle.scale.set(0.05, 0.08, 0.05);
  faucetNozzle.position.set(0, 1.06, -0.19);
  group.add(faucetNozzle);

  // Small tap handles
  for (const tx of [-0.14, 0.14]) {
    const tap = new THREE.Mesh(assets.unitCylinder12, assets.steel);
    tap.scale.set(0.05, 0.06, 0.05);
    tap.position.set(tx, 0.87, -0.38);
    group.add(tap);
  }

  // Animated soap bubbles (visible only when station.isActive)
  const bubblesGroup = new THREE.Group();
  bubblesGroup.visible = false;
  const bubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(assets.bubbleSphere, assets.bubble);
    bubblesGroup.add(b);
    bubbles.push(b);
  }
  group.add(bubblesGroup);

  return {
    baseItemY: 0.79,
    bubblesGroup,
    bubbles,
  };
}

function buildPlateStation(
  dirty: boolean,
  group: THREE.Group,
  assets: RenderAssets,
  counterPalette: CounterPalette
): { baseItemY: number; plateStack: THREE.Group[] } {
  addModularCabinet(group, assets, counterPalette);

  // Subtle counter mat so rack vs return is readable even when empty
  const mat = new THREE.Mesh(
    assets.unitBox,
    dirty ? assets.returnAccentAmber : assets.rackAccentBlue
  );
  mat.scale.set(0.68, 0.018, 0.68);
  mat.position.y = COUNTER_TOP_Y + 0.009;
  group.add(mat);

  const plateStack: THREE.Group[] = [];
  for (let i = 0; i < MAX_STACK_PLATES; i++) {
    const plate = createPlateBaseMesh(dirty, assets);
    plate.position.set(
      dirty ? ((i % 2) * 2 - 1) * 0.015 : 0,
      COUNTER_TOP_Y + 0.018 + i * 0.048,
      dirty ? (((i + 1) % 2) * 2 - 1) * 0.012 : 0
    );
    plate.rotation.y = dirty ? i * 0.85 : 0;
    plate.visible = false;
    group.add(plate);
    plateStack.push(plate);
  }

  return { baseItemY: COUNTER_TOP_Y + 0.02, plateStack };
}

function buildServingWindowStation(
  group: THREE.Group,
  assets: RenderAssets,
  palette: ThemePalette,
  counterPalette: CounterPalette
): { baseItemY: number; bellGroup: THREE.Group } {
  addModularCabinet(group, assets, counterPalette);

  // Brass serving pass trim along front/back edge
  const shelfTrim = new THREE.Mesh(assets.unitBox, assets.brassGold);
  shelfTrim.scale.set(0.99, 0.03, 0.06);
  shelfTrim.position.set(0, COUNTER_TOP_Y - 0.01, 0.47);
  group.add(shelfTrim);

  // Side wooden posts supporting the PlateUp!-style striped awning
  for (const px of [-0.44, 0.44]) {
    const post = new THREE.Mesh(assets.unitBox, assets.woodDark);
    post.scale.set(0.08, 0.74, 0.08);
    post.position.set(px, COUNTER_TOP_Y + 0.37, -0.4);
    group.add(post);
  }

  // Slanted Theme-Colored Striped Awning
  const awning = new THREE.Group();
  awning.position.set(0, COUNTER_TOP_Y + 0.72, -0.22);
  awning.rotation.x = 0.28;

  const stripeCount = 5;
  const stripeWidth = 0.98 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const stripeMat =
      i % 2 === 0 ? palette.awningPrimary : palette.awningSecondary;
    const stripe = new THREE.Mesh(assets.unitBox, stripeMat);
    stripe.scale.set(stripeWidth, 0.075, 0.46);
    stripe.position.x = -0.49 + stripeWidth * (i + 0.5);
    awning.add(stripe);

    // Cute scalloped front valence drop
    const lip = new THREE.Mesh(assets.unitBox, stripeMat);
    lip.scale.set(stripeWidth, 0.1, 0.05);
    lip.position.set(-0.49 + stripeWidth * (i + 0.5), -0.05, 0.21);
    awning.add(lip);
  }
  group.add(awning);

  // Golden Service Bell on the right corner
  const bellGroup = new THREE.Group();
  bellGroup.position.set(0.32, COUNTER_TOP_Y, 0.26);

  const bellBase = new THREE.Mesh(assets.unitCylinder12, assets.panIron);
  bellBase.scale.set(0.18, 0.025, 0.18);
  bellBase.position.y = 0.012;
  bellGroup.add(bellBase);

  const bellDome = new THREE.Mesh(assets.unitSphere, assets.brassGold);
  bellDome.scale.set(0.16, 0.13, 0.16);
  bellDome.position.y = 0.045;
  bellGroup.add(bellDome);

  const bellButton = new THREE.Mesh(assets.unitCylinder12, assets.brassGold);
  bellButton.scale.set(0.045, 0.035, 0.045);
  bellButton.position.y = 0.12;
  bellGroup.add(bellButton);

  group.add(bellGroup);

  return { baseItemY: COUNTER_TOP_Y, bellGroup };
}

function buildTrashStation(group: THREE.Group, assets: RenderAssets): number {
  // Compact dark charcoal bin body
  const bin = new THREE.Mesh(assets.unitBox, assets.applianceDark);
  bin.scale.set(0.76, 0.68, 0.76);
  bin.position.y = 0.34;
  group.add(bin);

  // Upper collar rim
  const collar = new THREE.Mesh(assets.unitBox, assets.applianceTrim);
  collar.scale.set(0.84, 0.08, 0.84);
  collar.position.y = 0.7;
  group.add(collar);

  // Silver foot pedal
  const pedal = new THREE.Mesh(assets.unitBox, assets.steel);
  pedal.scale.set(0.24, 0.045, 0.1);
  pedal.position.set(0, 0.04, 0.41);
  group.add(pedal);

  // Red flip lid
  const lid = new THREE.Mesh(assets.unitBox, assets.trashLidRed);
  lid.scale.set(0.82, 0.09, 0.82);
  lid.position.set(0, 0.785, -0.01);
  lid.rotation.x = -0.08;
  group.add(lid);

  const lidHandle = new THREE.Mesh(assets.unitBox, assets.applianceDark);
  lidHandle.scale.set(0.28, 0.035, 0.06);
  lidHandle.position.set(0, 0.85, 0.24);
  group.add(lidHandle);

  return 0.84;
}

function buildTableStation(
  group: THREE.Group,
  assets: RenderAssets,
  palette: ThemePalette
): number {
  // 4 sturdy wooden dining table legs
  const legOffsets: [number, number][] = [
    [-0.34, -0.34],
    [0.34, -0.34],
    [-0.34, 0.34],
    [0.34, 0.34],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(assets.unitBox, assets.tableWood);
    leg.scale.set(0.085, 0.7, 0.085);
    leg.position.set(lx, 0.35, lz);
    group.add(leg);
  }

  // Under-table wooden apron & tabletop slab
  const apron = new THREE.Mesh(assets.unitBox, assets.tableWood);
  apron.scale.set(0.76, 0.075, 0.76);
  apron.position.y = 0.67;
  group.add(apron);

  const topSlab = new THREE.Mesh(assets.unitBox, assets.tableWood);
  topSlab.scale.set(0.88, 0.06, 0.88);
  topSlab.position.y = 0.73;
  group.add(topSlab);

  // Crisp white draped tablecloth (top at y = 0.774)
  const clothTop = new THREE.Mesh(assets.unitBox, assets.tableClothWhite);
  clothTop.scale.set(0.9, 0.014, 0.9);
  clothTop.position.y = 0.767;
  group.add(clothTop);

  // Soft overhanging tablecloth skirts on all 4 edges
  const skirtFB: [number, number][] = [
    [0, -0.445],
    [0, 0.445],
  ];
  for (const [sx, sz] of skirtFB) {
    const skirt = new THREE.Mesh(assets.unitBox, assets.tableClothWhite);
    skirt.scale.set(0.9, 0.13, 0.02);
    skirt.position.set(sx, 0.705, sz);
    group.add(skirt);
  }
  const skirtLR: [number, number][] = [
    [-0.445, 0],
    [0.445, 0],
  ];
  for (const [sx, sz] of skirtLR) {
    const skirt = new THREE.Mesh(assets.unitBox, assets.tableClothWhite);
    skirt.scale.set(0.02, 0.13, 0.9);
    skirt.position.set(sx, 0.705, sz);
    group.add(skirt);
  }

  // Theme-accented tablecloth runner (top at y = 0.78)
  const runnerTop = new THREE.Mesh(assets.unitBox, palette.awningPrimary);
  runnerTop.scale.set(0.36, 0.01, 0.915);
  runnerTop.position.y = 0.775;
  group.add(runnerTop);

  for (const rz of [-0.455, 0.455]) {
    const flap = new THREE.Mesh(assets.unitBox, palette.awningPrimary);
    flap.scale.set(0.36, 0.165, 0.022);
    flap.position.set(0, 0.698, rz);
    group.add(flap);
  }

  // 2 cute salt & pepper shakers tucked on the back-right corner (clear of plates)
  const saltBody = new THREE.Mesh(assets.unitCylinder12, assets.saltWhite);
  saltBody.scale.set(0.052, 0.088, 0.052);
  saltBody.position.set(0.31, 0.824, -0.3);
  group.add(saltBody);

  const saltCap = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  saltCap.scale.set(0.044, 0.02, 0.044);
  saltCap.position.set(0.31, 0.875, -0.3);
  group.add(saltCap);

  const pepperBody = new THREE.Mesh(assets.unitCylinder12, assets.pepperDark);
  pepperBody.scale.set(0.052, 0.088, 0.052);
  pepperBody.position.set(0.36, 0.824, -0.21);
  group.add(pepperBody);

  const pepperCap = new THREE.Mesh(assets.unitCylinder12, assets.steel);
  pepperCap.scale.set(0.044, 0.02, 0.044);
  pepperCap.position.set(0.36, 0.875, -0.21);
  group.add(pepperCap);

  // Wooden dining chair on the NORTH side aligned with customer seat (local z = -0.80, backrest facing north)
  const chairZ = -0.8;
  const chairLegs: [number, number][] = [
    [-0.16, chairZ - 0.15],
    [0.16, chairZ - 0.15],
    [-0.16, chairZ + 0.15],
    [0.16, chairZ + 0.15],
  ];
  for (const [cx, cz] of chairLegs) {
    const leg = new THREE.Mesh(assets.unitBox, assets.chairWood);
    leg.scale.set(0.062, 0.39, 0.062);
    leg.position.set(cx, 0.195, cz);
    group.add(leg);
  }

  const chairSeat = new THREE.Mesh(assets.unitBox, assets.chairWood);
  chairSeat.scale.set(0.42, 0.05, 0.38);
  chairSeat.position.set(0, 0.4, chairZ);
  group.add(chairSeat);

  const cushion = new THREE.Mesh(assets.unitBox, assets.chairCushion);
  cushion.scale.set(0.35, 0.032, 0.32);
  cushion.position.set(0, 0.436, chairZ + 0.01);
  group.add(cushion);

  // Backrest posts & slats on the north edge of the chair
  const backZ = chairZ - 0.18;
  for (const bx of [-0.16, 0.16]) {
    const post = new THREE.Mesh(assets.unitBox, assets.chairWood);
    post.scale.set(0.06, 0.48, 0.058);
    post.position.set(bx, 0.65, backZ);
    group.add(post);
  }

  const topSlat = new THREE.Mesh(assets.unitBox, assets.chairWood);
  topSlat.scale.set(0.38, 0.095, 0.044);
  topSlat.position.set(0, 0.81, backZ);
  group.add(topSlat);

  const midSlat = new THREE.Mesh(assets.unitBox, assets.chairWood);
  midSlat.scale.set(0.34, 0.075, 0.04);
  midSlat.position.set(0, 0.64, backZ);
  group.add(midSlat);

  return 0.78;
}

function buildDoorStation(
  group: THREE.Group,
  assets: RenderAssets,
  palette: ThemePalette
): number {
  const frameZ = -0.42;

  // Left & right wooden entrance doorframe posts
  for (const px of [-0.45, 0.45]) {
    const post = new THREE.Mesh(assets.unitBox, assets.doorFrameWood);
    post.scale.set(0.11, 1.44, 0.14);
    post.position.set(px, 0.72, frameZ);
    group.add(post);
  }

  // Top header lintel beam
  const lintel = new THREE.Mesh(assets.unitBox, assets.doorFrameWood);
  lintel.scale.set(1.04, 0.14, 0.18);
  lintel.position.set(0, 1.46, frameZ);
  group.add(lintel);

  // Swung-open decorative entrance door leaves with tiny brass handles
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(assets.unitBox, assets.doorPanelWood);
    leaf.scale.set(0.05, 1.32, 0.24);
    leaf.position.set(side * 0.39, 0.68, frameZ + 0.13);
    leaf.rotation.y = side * 0.28;
    group.add(leaf);

    const knob = new THREE.Mesh(assets.unitSphere, assets.brassGold);
    knob.scale.set(0.055, 0.055, 0.055);
    knob.position.set(side * 0.34, 0.66, frameZ + 0.22);
    group.add(knob);
  }

  // Subtle theme-accented top welcome sign trim
  const signBoard = new THREE.Mesh(assets.unitBox, palette.awningPrimary);
  signBoard.scale.set(0.76, 0.15, 0.055);
  signBoard.position.set(0, 1.56, frameZ + 0.08);
  group.add(signBoard);

  const signTrimTop = new THREE.Mesh(assets.unitBox, assets.brassGold);
  signTrimTop.scale.set(0.82, 0.03, 0.068);
  signTrimTop.position.set(0, 1.64, frameZ + 0.08);
  group.add(signTrimTop);

  const signTrimBot = new THREE.Mesh(assets.unitBox, assets.brassGold);
  signTrimBot.scale.set(0.82, 0.026, 0.068);
  signTrimBot.position.set(0, 1.485, frameZ + 0.08);
  group.add(signTrimBot);

  // Welcome doormat flat on floor
  const matBorder = new THREE.Mesh(assets.unitBox, assets.doormatBorder);
  matBorder.scale.set(0.74, 0.018, 0.46);
  matBorder.position.set(0, 0.01, -0.02);
  group.add(matBorder);

  const matCoir = new THREE.Mesh(assets.unitBox, assets.doormatCoir);
  matCoir.scale.set(0.64, 0.022, 0.36);
  matCoir.position.set(0, 0.012, -0.02);
  group.add(matCoir);

  const matStripe = new THREE.Mesh(assets.unitBox, assets.awningCream);
  matStripe.scale.set(0.42, 0.025, 0.055);
  matStripe.position.set(0, 0.013, -0.02);
  group.add(matStripe);

  return 0.04;
}

function buildPlantStation(group: THREE.Group, assets: RenderAssets): number {
  // Low-poly terracotta pot
  const potBody = new THREE.Mesh(assets.unitCylinder12, assets.terracotta);
  potBody.scale.set(0.48, 0.34, 0.48);
  potBody.position.y = 0.17;
  group.add(potBody);

  const potRim = new THREE.Mesh(assets.unitCylinder12, assets.terracottaRim);
  potRim.scale.set(0.56, 0.09, 0.56);
  potRim.position.y = 0.36;
  group.add(potRim);

  const soil = new THREE.Mesh(assets.unitCylinder12, assets.soilDark);
  soil.scale.set(0.46, 0.03, 0.46);
  soil.position.y = 0.398;
  group.add(soil);

  // Woody central stem
  const stem = new THREE.Mesh(assets.unitBox, assets.woodDark);
  stem.scale.set(0.075, 0.34, 0.075);
  stem.position.y = 0.55;
  group.add(stem);

  // Tier 1: lush dark-green base foliage cubes/octahedrons
  const tier1: [number, number, number, number][] = [
    [-0.14, 0.56, 0.12, 0.35],
    [0.15, 0.55, 0.11, -0.55],
    [-0.13, 0.57, -0.13, 0.9],
    [0.14, 0.56, -0.12, -0.25],
  ];
  for (let i = 0; i < tier1.length; i++) {
    const [fx, fy, fz, ry] = tier1[i];
    const leaf = new THREE.Mesh(
      i % 2 === 0 ? assets.unitOctahedron : assets.unitBox,
      i % 2 === 0 ? assets.foliageDark : assets.foliageMid
    );
    leaf.scale.set(0.28, 0.24, 0.28);
    leaf.position.set(fx, fy, fz);
    leaf.rotation.set(0.22, ry, 0.18);
    group.add(leaf);
  }

  // Tier 2: main lush mid-green canopy
  const midCore = new THREE.Mesh(assets.unitOctahedron, assets.foliageMid);
  midCore.scale.set(0.5, 0.42, 0.5);
  midCore.position.y = 0.76;
  midCore.rotation.y = 0.4;
  group.add(midCore);

  const midPuffs: [number, number, number, number][] = [
    [-0.15, 0.77, 0.04, 0.6],
    [0.15, 0.78, -0.05, -0.4],
    [0.02, 0.76, 0.16, 1.1],
  ];
  for (let i = 0; i < midPuffs.length; i++) {
    const [px, py, pz, ry] = midPuffs[i];
    const puff = new THREE.Mesh(
      assets.unitOctahedron,
      i === 1 ? assets.foliageLight : assets.foliageDark
    );
    puff.scale.set(0.26, 0.24, 0.26);
    puff.position.set(px, py, pz);
    puff.rotation.set(0.15, ry, -0.15);
    group.add(puff);
  }

  // Tier 3: bright sunlit crown octahedron
  const crown = new THREE.Mesh(assets.unitOctahedron, assets.foliageLight);
  crown.scale.set(0.32, 0.28, 0.32);
  crown.position.set(0, 0.98, 0);
  crown.rotation.set(0.1, 0.75, 0.1);
  group.add(crown);

  return 0.9;
}

function buildBookingDeskStation(
  group: THREE.Group,
  assets: RenderAssets
): {
  baseItemY: number;
  phoneHandsetGroup: THREE.Group;
  phoneHandsetBaseY: number;
} {
  // Toe-kick base plinth
  const kick = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  kick.scale.set(0.9, 0.09, 0.9);
  kick.position.y = 0.045;
  group.add(kick);

  // Warm wood reception desk cabinet body
  const body = new THREE.Mesh(assets.unitBox, assets.bookingWood);
  body.scale.set(0.94, 0.68, 0.92);
  body.position.y = 0.42;
  group.add(body);

  // Recessed darker wood front/back decorative panel
  const insetPanel = new THREE.Mesh(assets.unitBox, assets.bookingPanel);
  insetPanel.scale.set(0.76, 0.48, 0.94);
  insetPanel.position.y = 0.43;
  group.add(insetPanel);

  // Crisp front & back brass-trim frame bars
  for (const by of [0.66, 0.2]) {
    const hTrim = new THREE.Mesh(assets.unitBox, assets.brassGold);
    hTrim.scale.set(0.79, 0.032, 0.955);
    hTrim.position.y = by;
    group.add(hTrim);
  }
  for (const bx of [-0.378, 0.378]) {
    const vTrim = new THREE.Mesh(assets.unitBox, assets.brassGold);
    vTrim.scale.set(0.032, 0.49, 0.955);
    vTrim.position.set(bx, 0.43, 0);
    group.add(vTrim);
  }

  // Front brass reception nameplate plaque
  const nameplate = new THREE.Mesh(assets.unitBox, assets.brassGold);
  nameplate.scale.set(0.3, 0.075, 0.028);
  nameplate.position.set(0, 0.56, 0.48);
  group.add(nameplate);

  // Warm polished reception desktop slab (top at COUNTER_TOP_Y = 0.84)
  const topSlab = new THREE.Mesh(assets.unitBox, assets.bookingTop);
  topSlab.scale.set(0.98, 0.08, 0.96);
  topSlab.position.y = 0.8;
  group.add(topSlab);

  // Low back wooden desk lip with thin brass rail along north edge
  const backLedge = new THREE.Mesh(assets.unitBox, assets.bookingWood);
  backLedge.scale.set(0.96, 0.075, 0.06);
  backLedge.position.set(0, COUNTER_TOP_Y + 0.035, -0.44);
  group.add(backLedge);

  const backBrass = new THREE.Mesh(assets.unitBox, assets.brassGold);
  backBrass.scale.set(0.96, 0.02, 0.068);
  backBrass.position.set(0, COUNTER_TOP_Y + 0.08, -0.44);
  group.add(backBrass);

  // Small open reservation ledger book on the left side of the desk
  const ledgerGroup = new THREE.Group();
  ledgerGroup.position.set(-0.22, COUNTER_TOP_Y, 0.08);
  ledgerGroup.rotation.y = 0.14;

  const cover = new THREE.Mesh(assets.unitBox, assets.ledgerCover);
  cover.scale.set(0.35, 0.016, 0.26);
  cover.position.y = 0.008;
  ledgerGroup.add(cover);

  const spine = new THREE.Mesh(assets.unitBox, assets.woodDark);
  spine.scale.set(0.018, 0.024, 0.25);
  spine.position.y = 0.016;
  ledgerGroup.add(spine);

  for (const side of [-1, 1]) {
    const page = new THREE.Mesh(assets.unitBox, assets.ledgerPage);
    page.scale.set(0.15, 0.02, 0.23);
    page.position.set(side * 0.08, 0.02, 0);
    page.rotation.z = side * -0.06;
    ledgerGroup.add(page);

    for (const lz of [-0.06, 0, 0.06]) {
      const ink = new THREE.Mesh(assets.unitBox, assets.ledgerInk);
      ink.scale.set(0.095, 0.005, 0.016);
      ink.position.set(side * 0.08, 0.032, lz);
      ink.rotation.z = side * -0.06;
      ledgerGroup.add(ink);
    }
  }

  // Tiny brass fountain pen tucked beside the open ledger
  const pen = new THREE.Mesh(assets.unitCylinder12, assets.brassGold);
  pen.scale.set(0.02, 0.17, 0.02);
  pen.rotation.x = Math.PI * 0.5;
  pen.rotation.z = 0.25;
  pen.position.set(-0.04, 0.02, 0.18);
  ledgerGroup.add(pen);

  group.add(ledgerGroup);

  // Charming retro forest-green / gold rotary desk telephone on the right side
  const phoneGroup = new THREE.Group();
  phoneGroup.position.set(0.2, COUNTER_TOP_Y, 0.02);
  phoneGroup.rotation.y = -0.22;

  // Gold base trim & stepped forest-green housing
  const phoneTrim = new THREE.Mesh(assets.unitBox, assets.brassGold);
  phoneTrim.scale.set(0.29, 0.016, 0.26);
  phoneTrim.position.y = 0.008;
  phoneGroup.add(phoneTrim);

  const phoneBase = new THREE.Mesh(assets.unitBox, assets.phoneGreen);
  phoneBase.scale.set(0.27, 0.048, 0.24);
  phoneBase.position.y = 0.036;
  phoneGroup.add(phoneBase);

  const phoneBody = new THREE.Mesh(assets.unitBox, assets.phoneGreen);
  phoneBody.scale.set(0.22, 0.095, 0.19);
  phoneBody.position.set(0, 0.092, -0.01);
  phoneBody.rotation.x = 0.1;
  phoneGroup.add(phoneBody);

  // Front rotary dial angled upward toward the isometric camera
  const dialGroup = new THREE.Group();
  dialGroup.position.set(0, 0.092, 0.095);
  dialGroup.rotation.x = -0.58;

  const dialBezel = new THREE.Mesh(assets.unitCylinder16, assets.brassGold);
  dialBezel.scale.set(0.145, 0.014, 0.145);
  dialBezel.rotation.x = Math.PI * 0.5;
  dialGroup.add(dialBezel);

  const dialFace = new THREE.Mesh(assets.unitCylinder16, assets.phoneDial);
  dialFace.scale.set(0.118, 0.018, 0.118);
  dialFace.rotation.x = Math.PI * 0.5;
  dialGroup.add(dialFace);

  const dialHub = new THREE.Mesh(assets.unitCylinder12, assets.brassGold);
  dialHub.scale.set(0.044, 0.026, 0.044);
  dialHub.rotation.x = Math.PI * 0.5;
  dialGroup.add(dialHub);

  phoneGroup.add(dialGroup);

  // Two gold brass cradle forks supporting the handset
  for (const fx of [-0.072, 0.072]) {
    const fork = new THREE.Mesh(assets.unitBox, assets.brassGold);
    fork.scale.set(0.026, 0.068, 0.034);
    fork.position.set(fx, 0.155, -0.02);
    phoneGroup.add(fork);
  }

  // Retro handset group (bounces and jitters when the phone is ringing!)
  const phoneHandsetBaseY = 0.196;
  const phoneHandsetGroup = new THREE.Group();
  phoneHandsetGroup.position.set(0, phoneHandsetBaseY, -0.02);

  const handsetBar = new THREE.Mesh(assets.unitBox, assets.phoneGreen);
  handsetBar.scale.set(0.24, 0.042, 0.048);
  phoneHandsetGroup.add(handsetBar);

  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(assets.unitCylinder12, assets.phoneGreenDark);
    cup.scale.set(0.078, 0.056, 0.078);
    cup.position.set(side * 0.125, -0.014, 0);
    cup.rotation.z = side * -0.26;
    phoneHandsetGroup.add(cup);

    const cupGold = new THREE.Mesh(assets.unitCylinder12, assets.brassGold);
    cupGold.scale.set(0.082, 0.015, 0.082);
    cupGold.position.set(side * 0.13, -0.032, 0);
    cupGold.rotation.z = side * -0.26;
    phoneHandsetGroup.add(cupGold);
  }

  phoneGroup.add(phoneHandsetGroup);
  group.add(phoneGroup);

  return {
    baseItemY: COUNTER_TOP_Y,
    phoneHandsetGroup,
    phoneHandsetBaseY,
  };
}

export function buildKitchen(
  state: GameState,
  assets: RenderAssets
): KitchenBuildResult {
  const root = new THREE.Group();
  const { gridWidth, gridHeight } = state;
  const palette = assets.getThemePalette(state.theme);
  const counterPalette = assets.getCounterPalette(state.counterStyle);

  // Classify each grid tile as Dining Room (warm oak parquet) vs Kitchen (checkered tiles)
  const isDiningGrid = new Uint8Array(gridWidth * gridHeight);
  for (const s of state.stations) {
    if (
      s.gx >= 0 &&
      s.gx < gridWidth &&
      s.gz >= 0 &&
      s.gz < gridHeight &&
      (s.type === 'dining_floor' ||
        s.type === 'table' ||
        s.type === 'door' ||
        s.type === 'plant')
    ) {
      isDiningGrid[s.gz * gridWidth + s.gx] = 1;
    }
  }
  // Booking desk blends into whichever room (dining parquet vs kitchen tile) surrounds it
  for (const s of state.stations) {
    if (
      s.type === 'booking_desk' &&
      s.gx >= 0 &&
      s.gx < gridWidth &&
      s.gz >= 0 &&
      s.gz < gridHeight
    ) {
      let diningNeighbors = 0;
      const dirs: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dz] of dirs) {
        const nx = s.gx + dx;
        const nz = s.gz + dz;
        if (
          nx >= 0 &&
          nx < gridWidth &&
          nz >= 0 &&
          nz < gridHeight &&
          isDiningGrid[nz * gridWidth + nx] === 1
        ) {
          diningNeighbors++;
        }
      }
      if (diningNeighbors >= 2 || s.gz <= 2) {
        isDiningGrid[s.gz * gridWidth + s.gx] = 1;
      }
    }
  }

  let kitchenLightCount = 0;
  let kitchenDarkCount = 0;
  let diningLightCount = 0;
  let diningDarkCount = 0;

  for (let gz = 0; gz < gridHeight; gz++) {
    for (let gx = 0; gx < gridWidth; gx++) {
      const isDining = isDiningGrid[gz * gridWidth + gx] === 1;
      const even = (gx + gz) % 2 === 0;
      if (isDining) {
        if (even) diningLightCount += 2;
        else diningDarkCount += 2;
      } else {
        if (even) kitchenLightCount++;
        else kitchenDarkCount++;
      }
    }
  }

  const dummy = new THREE.Object3D();

  // Checkered Kitchen Floor (2 draw calls total)
  const lightMesh =
    kitchenLightCount > 0
      ? new THREE.InstancedMesh(assets.floorTile, palette.floorLight, kitchenLightCount)
      : null;
  const darkMesh =
    kitchenDarkCount > 0
      ? new THREE.InstancedMesh(assets.floorTile, palette.floorDark, kitchenDarkCount)
      : null;

  // Warm Oak Wooden Parquet Dining Room Floor (2 draw calls total!)
  const diningLightMesh =
    diningLightCount > 0
      ? new THREE.InstancedMesh(
          assets.diningPlank,
          assets.diningFloorLight,
          diningLightCount
        )
      : null;
  const diningDarkMesh =
    diningDarkCount > 0
      ? new THREE.InstancedMesh(
          assets.diningPlank,
          assets.diningFloorDark,
          diningDarkCount
        )
      : null;

  let li = 0;
  let di = 0;
  let dli = 0;
  let ddi = 0;

  for (let gz = 0; gz < gridHeight; gz++) {
    for (let gx = 0; gx < gridWidth; gx++) {
      const isDining = isDiningGrid[gz * gridWidth + gx] === 1;
      const even = (gx + gz) % 2 === 0;

      if (isDining) {
        if (even && diningLightMesh) {
          // 2 horizontal warm oak planks per even parquet square
          dummy.rotation.set(0, 0, 0);
          dummy.position.set(gx + 0.5, -0.06, gz + 0.25);
          dummy.updateMatrix();
          diningLightMesh.setMatrixAt(dli++, dummy.matrix);

          dummy.position.set(gx + 0.5, -0.06, gz + 0.75);
          dummy.updateMatrix();
          diningLightMesh.setMatrixAt(dli++, dummy.matrix);
        } else if (!even && diningDarkMesh) {
          // 2 vertical warm oak planks per odd parquet square
          dummy.rotation.set(0, Math.PI * 0.5, 0);
          dummy.position.set(gx + 0.25, -0.06, gz + 0.5);
          dummy.updateMatrix();
          diningDarkMesh.setMatrixAt(ddi++, dummy.matrix);

          dummy.position.set(gx + 0.75, -0.06, gz + 0.5);
          dummy.updateMatrix();
          diningDarkMesh.setMatrixAt(ddi++, dummy.matrix);
        }
      } else {
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(gx + 0.5, -0.06, gz + 0.5);
        dummy.updateMatrix();
        if (even && lightMesh) {
          lightMesh.setMatrixAt(li++, dummy.matrix);
        } else if (!even && darkMesh) {
          darkMesh.setMatrixAt(di++, dummy.matrix);
        }
      }
    }
  }

  const instancedMeshes: THREE.InstancedMesh[] = [];
  if (lightMesh) {
    lightMesh.instanceMatrix.needsUpdate = true;
    root.add(lightMesh);
    instancedMeshes.push(lightMesh);
  }
  if (darkMesh) {
    darkMesh.instanceMatrix.needsUpdate = true;
    root.add(darkMesh);
    instancedMeshes.push(darkMesh);
  }
  if (diningLightMesh) {
    diningLightMesh.instanceMatrix.needsUpdate = true;
    root.add(diningLightMesh);
    instancedMeshes.push(diningLightMesh);
  }
  if (diningDarkMesh) {
    diningDarkMesh.instanceMatrix.needsUpdate = true;
    root.add(diningDarkMesh);
    instancedMeshes.push(diningDarkMesh);
  }

  // Cozy diorama walnut plinth & theme-tinted border trim beneath the kitchen
  const plinthTrim = new THREE.Mesh(assets.unitBox, palette.plinthTrim);
  plinthTrim.scale.set(gridWidth + 0.24, 0.12, gridHeight + 0.24);
  plinthTrim.position.set(gridWidth / 2, -0.1, gridHeight / 2);
  root.add(plinthTrim);

  const plinthBase = new THREE.Mesh(assets.unitBox, assets.plinthDark);
  plinthBase.scale.set(gridWidth + 0.44, 0.24, gridHeight + 0.44);
  plinthBase.position.set(gridWidth / 2, -0.25, gridHeight / 2);
  root.add(plinthBase);

  // Build every non-floor station
  const stations = new Map<string, StationVisual>();

  for (const station of state.stations) {
    if (station.type === 'floor' || station.type === 'dining_floor') continue;

    const group = new THREE.Group();
    group.position.set(station.gx + 0.5, 0, station.gz + 0.5);

    const visual: StationVisual = {
      id: station.id,
      gx: station.gx,
      gz: station.gz,
      type: station.type,
      crateIngredient: station.crateIngredient,
      group,
      itemAnchor: new THREE.Group(),
      baseItemY: COUNTER_TOP_Y,
      itemKey: 'none',
      itemVisual: null,
    };

    switch (station.type) {
      case 'counter':
        addModularCabinet(group, assets, counterPalette);
        visual.baseItemY = COUNTER_TOP_Y;
        break;
      case 'crate':
        visual.baseItemY = buildCrateStation(station, group, assets);
        break;
      case 'cutting_board': {
        const res = buildCuttingBoardStation(group, assets, counterPalette);
        visual.baseItemY = res.baseItemY;
        visual.knifeGroup = res.knifeGroup;
        break;
      }
      case 'stove': {
        const res = buildStoveStation(group, assets);
        visual.baseItemY = res.baseItemY;
        visual.burnerMaterial = res.burnerMaterial;
        visual.panGroup = res.panGroup;
        visual.warningSmokeGroup = res.warningSmokeGroup;
        visual.warningSmokePuffs = res.warningSmokePuffs;
        break;
      }
      case 'safety_hob': {
        const res = buildSafetyHobStation(group, assets);
        visual.baseItemY = res.baseItemY;
        visual.burnerMaterial = res.burnerMaterial;
        visual.panGroup = res.panGroup;
        visual.safetyShieldRing = res.safetyShieldRing;
        break;
      }
      case 'conveyor': {
        const res = buildConveyorStation(station, group, assets);
        visual.baseItemY = res.baseItemY;
        visual.conveyorBeltGroup = res.conveyorBeltGroup;
        visual.conveyorChevrons = res.conveyorChevrons;
        break;
      }
      case 'mixer': {
        const res = buildMixerStation(group, assets);
        visual.baseItemY = res.baseItemY;
        visual.mixerHeadGroup = res.mixerHeadGroup;
        visual.mixerHeadBaseY = res.mixerHeadBaseY;
        visual.mixerBladeGroup = res.mixerBladeGroup;
        break;
      }
      case 'dishwasher': {
        const res = buildDishwasherStation(group, assets);
        visual.baseItemY = res.baseItemY;
        visual.dishwasherLeds = res.dishwasherLeds;
        visual.dishwasherGlass = res.dishwasherGlass;
        visual.bubblesGroup = res.bubblesGroup;
        visual.bubbles = res.bubbles;
        visual.bubblesBaseY = COUNTER_TOP_Y + 0.03;
        break;
      }
      case 'sink': {
        const res = buildSinkStation(group, assets, counterPalette);
        visual.baseItemY = res.baseItemY;
        visual.bubblesGroup = res.bubblesGroup;
        visual.bubbles = res.bubbles;
        visual.bubblesBaseY = 0.79;
        break;
      }
      case 'plate_rack': {
        const res = buildPlateStation(false, group, assets, counterPalette);
        visual.baseItemY = res.baseItemY;
        visual.plateStack = res.plateStack;
        break;
      }
      case 'plate_return': {
        const res = buildPlateStation(true, group, assets, counterPalette);
        visual.baseItemY = res.baseItemY;
        visual.plateStack = res.plateStack;
        break;
      }
      case 'serving_window': {
        const res = buildServingWindowStation(
          group,
          assets,
          palette,
          counterPalette
        );
        visual.baseItemY = res.baseItemY;
        visual.bellGroup = res.bellGroup;
        break;
      }
      case 'trash':
        visual.baseItemY = buildTrashStation(group, assets);
        break;
      case 'table':
        visual.baseItemY = buildTableStation(group, assets, palette);
        break;
      case 'door':
        visual.baseItemY = buildDoorStation(group, assets, palette);
        break;
      case 'plant':
        visual.baseItemY = buildPlantStation(group, assets);
        break;
      case 'booking_desk': {
        const res = buildBookingDeskStation(group, assets);
        visual.baseItemY = res.baseItemY;
        visual.phoneHandsetGroup = res.phoneHandsetGroup;
        visual.phoneHandsetBaseY = res.phoneHandsetBaseY;
        break;
      }
    }

    visual.itemAnchor.position.y = visual.baseItemY;
    group.add(visual.itemAnchor);
    root.add(group);
    stations.set(station.id, visual);
  }

  return { root, stations, instancedMeshes };
}

export function updateStationVisual(
  visual: StationVisual,
  station: StationState,
  assets: RenderAssets,
  elapsedTime: number,
  bellBounce: number,
  isPhoneRinging = false
): void {
  // 1. Plate stacks (plate_rack / plate_return)
  if (visual.plateStack) {
    const visiblePlates = Math.min(station.plateCount, visual.plateStack.length);
    for (let i = 0; i < visual.plateStack.length; i++) {
      visual.plateStack[i].visible = i < visiblePlates;
    }
    visual.itemAnchor.position.y = visual.baseItemY + visiblePlates * 0.048;
  }

  // 2. Stove burner emissive glow, frying pan vs pot seating, & red warning pulse + smoke
  if (visual.panGroup) {
    const hasPot = station.item?.kind === 'pot';
    visual.panGroup.visible = !hasPot;
    visual.itemAnchor.position.y = hasPot
      ? COUNTER_TOP_Y + 0.025
      : visual.baseItemY;
  }

  if (visual.burnerMaterial) {
    if (visual.type === 'safety_hob') {
      if (station.isActive) {
        const shimmer = 0.85 + 0.15 * Math.sin(elapsedTime * 7);
        visual.burnerMaterial.color.setHex(0x2ec8ff);
        visual.burnerMaterial.emissive.setRGB(
          0.12 * shimmer,
          0.58 * shimmer,
          0.95 * shimmer
        );
      } else {
        visual.burnerMaterial.color.setHex(0x1b2b42);
        visual.burnerMaterial.emissive.setHex(0x000000);
      }
    } else if (station.isWarning) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 14);
      visual.burnerMaterial.color.setRGB(0.65 + pulse * 0.35, 0.12, 0.08);
      visual.burnerMaterial.emissive.setRGB(0.95 * (0.45 + 0.55 * pulse), 0.08, 0.04);
    } else if (station.isActive) {
      const shimmer = 0.85 + 0.15 * Math.sin(elapsedTime * 8);
      visual.burnerMaterial.color.setHex(0xd95b1e);
      visual.burnerMaterial.emissive.setRGB(0.9 * shimmer, 0.32 * shimmer, 0.04);
    } else {
      visual.burnerMaterial.color.setHex(0x2b2222);
      visual.burnerMaterial.emissive.setHex(0x000000);
    }
  }

  // 2.5. Safety hob cool-cyan shield ring gentle pulse when cooking
  if (visual.safetyShieldRing) {
    const ringScale = station.isActive
      ? 1 + Math.sin(elapsedTime * 5.5) * 0.032
      : 1;
    visual.safetyShieldRing.scale.set(ringScale, 1, ringScale);
  }

  // 2.6. Conveyor animated chevron belt & item glide along station.dir
  if (visual.conveyorBeltGroup && visual.conveyorChevrons) {
    const dir = station.dir ?? 0;
    visual.conveyorBeltGroup.rotation.y = getConveyorRotationY(dir);

    const span = 0.66;
    const count = visual.conveyorChevrons.length;
    for (let i = 0; i < count; i++) {
      const chevron = visual.conveyorChevrons[i];
      const phase = (elapsedTime * 0.72 + i / count) % 1;
      chevron.position.x = -span * 0.5 + phase * span;
      const edgeFade = Math.min(1, Math.min(phase, 1 - phase) * 6);
      chevron.scale.set(0.65 + 0.35 * edgeFade, 1, 0.75 + 0.25 * edgeFade);
    }

    if (station.item && station.progress > 0) {
      const glide = Math.min(1, Math.max(0, station.progress)) * 0.28;
      visual.itemAnchor.position.x = dir === 0 ? glide : dir === 2 ? -glide : 0;
      visual.itemAnchor.position.z = dir === 1 ? glide : dir === 3 ? -glide : 0;
    } else {
      visual.itemAnchor.position.x = 0;
      visual.itemAnchor.position.z = 0;
    }
  }

  // 2.7. Auto-Mixer fast spinning blade & subtle head vibration wobble
  if (visual.mixerBladeGroup && visual.mixerHeadGroup) {
    const baseHeadY = visual.mixerHeadBaseY ?? 1.27;
    if (station.isActive) {
      visual.mixerBladeGroup.rotation.y = elapsedTime * 22;
      visual.mixerHeadGroup.position.x = Math.sin(elapsedTime * 54) * 0.012;
      visual.mixerHeadGroup.position.y =
        baseHeadY + Math.cos(elapsedTime * 66) * 0.008;
      visual.mixerHeadGroup.rotation.z = Math.sin(elapsedTime * 48) * 0.035;
    } else {
      visual.mixerHeadGroup.position.x = 0;
      visual.mixerHeadGroup.position.y = baseHeadY;
      visual.mixerHeadGroup.rotation.z = 0;
    }
  }

  // 2.8. Dishwasher LEDs & glass wash glow
  if (visual.dishwasherLeds) {
    const ledMat = station.isActive
      ? assets.dishwasherLedActive
      : assets.dishwasherLedIdle;
    for (const led of visual.dishwasherLeds) {
      if (led.material !== ledMat) {
        led.material = ledMat;
      }
    }
  }
  if (visual.dishwasherGlass) {
    const glassMat = station.isActive
      ? assets.dishwasherGlassActive
      : assets.dishwasherGlass;
    if (visual.dishwasherGlass.material !== glassMat) {
      visual.dishwasherGlass.material = glassMat;
    }
  }

  if (visual.warningSmokeGroup && visual.warningSmokePuffs) {
    visual.warningSmokeGroup.visible = station.isWarning;
    if (station.isWarning) {
      const warnBaseY =
        station.item?.kind === 'pot'
          ? COUNTER_TOP_Y + 0.3
          : COUNTER_TOP_Y + 0.22;
      updateSmokePuffs(
        visual.warningSmokePuffs,
        elapsedTime * 1.2,
        warnBaseY,
        0.12
      );
    }
  }

  // 3. Sink & Dishwasher animated soap bubbles when actively washing
  if (visual.bubblesGroup && visual.bubbles) {
    visual.bubblesGroup.visible = station.isActive;
    if (station.isActive) {
      const count = visual.bubbles.length;
      const baseY = visual.bubblesBaseY ?? 0.79;
      for (let i = 0; i < count; i++) {
        const b = visual.bubbles[i];
        const phase = (elapsedTime * 1.45 + i / count) % 1;
        const angle = i * 1.05 + elapsedTime * 1.8;
        const r = 0.14 + (i % 2) * 0.09;
        b.position.set(
          Math.cos(angle) * r,
          baseY + phase * 0.28,
          0.04 + Math.sin(angle) * r * 0.8
        );
        const s = Math.sin(phase * Math.PI) * 1.15 + 0.15;
        b.scale.setScalar(s);
      }
    }
  }

  // 4. Cutting board knife lively chopping animation when actively chopping
  if (visual.knifeGroup) {
    if (station.isActive) {
      const chop = Math.sin(elapsedTime * 22);
      visual.knifeGroup.position.set(0.06, COUNTER_TOP_Y + 0.12 + Math.abs(chop) * 0.08, 0.02);
      visual.knifeGroup.rotation.set(chop * 0.35, 0.2, 0.12);
    } else {
      visual.knifeGroup.position.set(0.32, COUNTER_TOP_Y + 0.035, 0.04);
      visual.knifeGroup.rotation.set(0, 0, 0);
    }
  }

  // 5. Serving window service bell happy bounce
  if (visual.bellGroup) {
    const bounceY = bellBounce > 0 ? Math.sin(bellBounce * Math.PI) * 0.1 : 0;
    const scale = 1 + (bellBounce > 0 ? Math.sin(bellBounce * Math.PI) * 0.15 : 0);
    visual.bellGroup.position.y = COUNTER_TOP_Y + bounceY;
    visual.bellGroup.scale.setScalar(scale);
  }

  // 5.5. Booking desk retro rotary telephone handset subtle ringing bounce
  if (visual.phoneHandsetGroup) {
    const baseY = visual.phoneHandsetBaseY ?? 0.196;
    if (isPhoneRinging) {
      // Classic double-trill desk telephone ring cycle ("ring-ring ... pause")
      const cycle = elapsedTime % 1.6;
      const inRingBurst = cycle < 0.34 || (cycle >= 0.46 && cycle < 0.8);
      if (inRingBurst) {
        const hop = Math.abs(Math.sin(elapsedTime * 38));
        visual.phoneHandsetGroup.position.y = baseY + 0.018 + hop * 0.026;
        visual.phoneHandsetGroup.rotation.z = Math.sin(elapsedTime * 48) * 0.16;
        visual.phoneHandsetGroup.rotation.x = Math.sin(elapsedTime * 34) * 0.06;
      } else {
        visual.phoneHandsetGroup.position.y = baseY;
        visual.phoneHandsetGroup.rotation.set(0, 0, 0);
      }
    } else {
      visual.phoneHandsetGroup.position.y = baseY;
      visual.phoneHandsetGroup.rotation.set(0, 0, 0);
    }
  }

  // 6. Station item visual (rebuild only on state key change)
  const nextKey = getItemVisualKey(station.item);
  if (nextKey !== visual.itemKey) {
    visual.itemKey = nextKey;
    if (visual.itemVisual) {
      visual.itemAnchor.remove(visual.itemVisual.group);
      visual.itemVisual = null;
    }
    if (station.item) {
      visual.itemVisual = createItemVisual(station.item, assets);
      visual.itemAnchor.add(visual.itemVisual.group);
    }
  }

  if (visual.itemVisual && visual.itemVisual.smokePuffs.length > 0) {
    const puffBaseY = station.item?.kind === 'pot' ? 0.27 : 0.16;
    updateSmokePuffs(visual.itemVisual.smokePuffs, elapsedTime, puffBaseY);
  }
}

export interface TargetHighlightVisual {
  group: THREE.Group;
  chefColor: ChefColorId;
  frameMat: THREE.MeshBasicMaterial;
  tintMat: THREE.MeshBasicMaterial;
}

export function createTargetHighlight(
  assets: RenderAssets,
  chefColor: ChefColorId = 'coral'
): TargetHighlightVisual {
  const frameColor = CHEF_COLOR_HEX[chefColor] ?? 0xff8b6b;
  const tintColor = chefColor === 'coral' ? 0xffd166 : frameColor;

  const frameMat = new THREE.MeshBasicMaterial({
    color: frameColor,
    transparent: true,
    opacity: 0.94,
  });
  const tintMat = new THREE.MeshBasicMaterial({
    color: tintColor,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });

  const group = new THREE.Group();

  const north = new THREE.Mesh(assets.highlightEdgeX, frameMat);
  north.position.set(0, 0.02, -0.485);
  group.add(north);

  const south = new THREE.Mesh(assets.highlightEdgeX, frameMat);
  south.position.set(0, 0.02, 0.485);
  group.add(south);

  const west = new THREE.Mesh(assets.highlightEdgeZ, frameMat);
  west.position.set(-0.485, 0.02, 0);
  group.add(west);

  const east = new THREE.Mesh(assets.highlightEdgeZ, frameMat);
  east.position.set(0.485, 0.02, 0);
  group.add(east);

  const tint = new THREE.Mesh(assets.highlightFill, tintMat);
  tint.position.y = 0.015;
  group.add(tint);

  group.visible = false;
  return { group, chefColor, frameMat, tintMat };
}

export function createDesignSelectionHighlight(
  assets: RenderAssets
): THREE.Group {
  const group = new THREE.Group();

  const north = new THREE.Mesh(assets.highlightEdgeX, assets.designSelectFrame);
  north.position.set(0, 0.03, -0.485);
  north.scale.set(1.02, 1.5, 1.35);
  group.add(north);

  const south = new THREE.Mesh(assets.highlightEdgeX, assets.designSelectFrame);
  south.position.set(0, 0.03, 0.485);
  south.scale.set(1.02, 1.5, 1.35);
  group.add(south);

  const west = new THREE.Mesh(assets.highlightEdgeZ, assets.designSelectFrame);
  west.position.set(-0.485, 0.03, 0);
  west.scale.set(1.35, 1.5, 1.02);
  group.add(west);

  const east = new THREE.Mesh(assets.highlightEdgeZ, assets.designSelectFrame);
  east.position.set(0.485, 0.03, 0);
  east.scale.set(1.35, 1.5, 1.02);
  group.add(east);

  // Golden corner pegs for high contrast on both dark and light tiles
  const corners: [number, number][] = [
    [-0.48, -0.48],
    [0.48, -0.48],
    [-0.48, 0.48],
    [0.48, 0.48],
  ];
  for (const [cx, cz] of corners) {
    const peg = new THREE.Mesh(assets.unitBox, assets.crownGold);
    peg.scale.set(0.11, 0.09, 0.11);
    peg.position.set(cx, 0.055, cz);
    group.add(peg);
  }

  const tint = new THREE.Mesh(assets.highlightFill, assets.designSelectTint);
  tint.position.y = 0.02;
  group.add(tint);

  group.visible = false;
  return group;
}
