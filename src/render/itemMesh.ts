import * as THREE from 'three';
import type {
  IngredientType,
  ItemState,
  PlateIngredient,
  PotItem,
  PrepState,
  RecipeId,
} from '../types/game';
import type { RenderAssets } from './materialPool';

export interface ItemVisual {
  group: THREE.Group;
  smokePuffs: THREE.Mesh[];
}

export function getItemVisualKey(item: ItemState | null): string {
  if (!item) return 'none';
  if (item.kind === 'ingredient') {
    return `ing:${item.ingredient}:${item.prep}`;
  }
  if (item.kind === 'pot') {
    return `pot:${item.ingredient}:${item.count}/${item.maxCount}:${item.prep}`;
  }
  const contentsKey = item.contents
    .map((c) => `${c.ingredient}-${c.prep}`)
    .sort()
    .join(',');
  return `plate:${item.dirty ? '1' : '0'}:${item.matchedRecipeId ?? ''}:${contentsKey}`;
}

export function createSmokePuffs(
  assets: RenderAssets,
  count = 4,
  material: THREE.Material = assets.smoke
): { group: THREE.Group; puffs: THREE.Mesh[] } {
  const group = new THREE.Group();
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const puff = new THREE.Mesh(assets.smokeCube, material);
    group.add(puff);
    puffs.push(puff);
  }
  return { group, puffs };
}

export function updateSmokePuffs(
  puffs: THREE.Mesh[],
  elapsedTime: number,
  baseY: number,
  spread = 0.085
): void {
  const count = puffs.length;
  for (let i = 0; i < count; i++) {
    const puff = puffs[i];
    const phase = (elapsedTime * 0.95 + i / count) % 1;
    const angle = i * 2.15 + elapsedTime * 1.6;
    const radius = spread * (0.35 + phase * 0.85);
    puff.position.set(
      Math.cos(angle) * radius,
      baseY + phase * 0.52,
      Math.sin(angle) * radius
    );
    const scale = Math.sin(phase * Math.PI) * 1.15 + 0.15;
    puff.scale.setScalar(scale);
    puff.rotation.set(phase * 1.8, angle, phase * 1.2);
  }
}

export function createPlateBaseMesh(
  dirty: boolean,
  assets: RenderAssets
): THREE.Group {
  const group = new THREE.Group();

  const disc = new THREE.Mesh(
    assets.plateDisc,
    dirty ? assets.plateDirty : assets.plateClean
  );
  disc.position.y = 0.022;
  group.add(disc);

  const inner = new THREE.Mesh(
    assets.plateInner,
    dirty ? assets.plateDirty : assets.plateRim
  );
  inner.position.y = 0.038;
  group.add(inner);

  if (dirty) {
    const stain1 = new THREE.Mesh(assets.unitCylinder12, assets.plateStain);
    stain1.scale.set(0.16, 0.008, 0.13);
    stain1.position.set(-0.05, 0.047, 0.04);
    stain1.rotation.y = 0.5;
    group.add(stain1);

    const stain2 = new THREE.Mesh(assets.unitCylinder12, assets.plateStain);
    stain2.scale.set(0.11, 0.008, 0.1);
    stain2.position.set(0.07, 0.047, -0.05);
    group.add(stain2);

    const stain3 = new THREE.Mesh(assets.unitBox, assets.plateStain);
    stain3.scale.set(0.09, 0.008, 0.04);
    stain3.position.set(0.03, 0.047, 0.09);
    stain3.rotation.y = -0.4;
    group.add(stain3);
  }

  return group;
}

function buildBurntLump(assets: RenderAssets): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(assets.unitCylinder12, assets.burnt);
  base.scale.set(0.32, 0.09, 0.3);
  base.position.y = 0.05;
  g.add(base);

  const crust1 = new THREE.Mesh(assets.unitBox, assets.burntCrust);
  crust1.scale.set(0.15, 0.08, 0.14);
  crust1.position.set(-0.05, 0.09, 0.03);
  crust1.rotation.set(0.2, 0.6, 0.15);
  g.add(crust1);

  const crust2 = new THREE.Mesh(assets.unitBox, assets.burnt);
  crust2.scale.set(0.14, 0.07, 0.13);
  crust2.position.set(0.06, 0.085, -0.03);
  crust2.rotation.set(-0.15, -0.4, 0.2);
  g.add(crust2);

  return g;
}

function buildLettuceMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  if (prep === 'burnt') return buildBurntLump(assets);
  const g = new THREE.Group();

  if (prep === 'raw') {
    const core = new THREE.Mesh(assets.unitSphere, assets.lettuceRaw);
    core.scale.set(0.32, 0.25, 0.32);
    core.position.y = 0.13;
    g.add(core);

    const leafAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
    for (let i = 0; i < leafAngles.length; i++) {
      const a = leafAngles[i];
      const leaf = new THREE.Mesh(
        assets.unitBox,
        i % 2 === 0 ? assets.lettuceLight : assets.lettuceChopped
      );
      leaf.scale.set(0.18, 0.14, 0.09);
      leaf.position.set(Math.cos(a) * 0.11, 0.12, Math.sin(a) * 0.11);
      leaf.rotation.set(0.35 * Math.sin(a), -a + Math.PI / 2, -0.35 * Math.cos(a));
      g.add(leaf);
    }
    return g;
  }

  // Chopped (or cooked fallback): crisp pile of bright shredded lettuce leaves
  const strips: [number, number, number, number, number][] = [
    [-0.08, 0.03, 0.04, 0.2, 0.3],
    [0.07, 0.035, -0.05, -0.6, 0.2],
    [0.01, 0.055, 0.02, 0.85, -0.25],
    [-0.06, 0.055, -0.06, 1.35, 0.15],
    [0.08, 0.05, 0.06, -1.1, -0.18],
    [0.0, 0.075, -0.01, 0.25, 0.12],
  ];
  for (let i = 0; i < strips.length; i++) {
    const [x, y, z, ry, rz] = strips[i];
    const strip = new THREE.Mesh(
      assets.unitBox,
      i % 2 === 0 ? assets.lettuceChopped : assets.lettuceLight
    );
    strip.scale.set(0.17, 0.028, 0.075);
    strip.position.set(x, y, z);
    strip.rotation.set(0.1, ry, rz);
    g.add(strip);
  }
  return g;
}

function buildTomatoMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  if (prep === 'burnt') return buildBurntLump(assets);
  const g = new THREE.Group();

  if (prep === 'raw') {
    const body = new THREE.Mesh(assets.unitSphere, assets.tomatoRaw);
    body.scale.set(0.3, 0.24, 0.3);
    body.position.y = 0.12;
    g.add(body);

    const stemA = new THREE.Mesh(assets.unitBox, assets.tomatoStem);
    stemA.scale.set(0.12, 0.025, 0.032);
    stemA.position.y = 0.245;
    g.add(stemA);

    const stemB = new THREE.Mesh(assets.unitBox, assets.tomatoStem);
    stemB.scale.set(0.032, 0.025, 0.12);
    stemB.position.y = 0.245;
    g.add(stemB);

    const stalk = new THREE.Mesh(assets.unitCylinder12, assets.tomatoStem);
    stalk.scale.set(0.028, 0.045, 0.028);
    stalk.position.y = 0.265;
    g.add(stalk);
    return g;
  }

  // Chopped: 3 fanned circular tomato slices
  const sliceOffsets: [number, number, number, number][] = [
    [-0.075, 0.022, 0.045, 0.08],
    [0.075, 0.028, 0.035, -0.07],
    [0.0, 0.042, -0.065, 0.05],
  ];
  for (const [x, y, z, tilt] of sliceOffsets) {
    const slice = new THREE.Mesh(assets.unitCylinder12, assets.tomatoChopped);
    slice.scale.set(0.17, 0.032, 0.17);
    slice.position.set(x, y, z);
    slice.rotation.z = tilt;
    g.add(slice);

    const inner = new THREE.Mesh(assets.unitCylinder12, assets.tomatoInner);
    inner.scale.set(0.11, 0.035, 0.11);
    inner.position.set(x, y + 0.002, z);
    inner.rotation.z = tilt;
    g.add(inner);
  }
  return g;
}

function buildMeatMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  if (prep === 'burnt') return buildBurntLump(assets);
  const g = new THREE.Group();

  if (prep === 'raw') {
    const steak = new THREE.Mesh(assets.unitCylinder12, assets.meatRaw);
    steak.scale.set(0.32, 0.1, 0.26);
    steak.position.y = 0.052;
    g.add(steak);

    const fat1 = new THREE.Mesh(assets.unitBox, assets.meatFat);
    fat1.scale.set(0.14, 0.015, 0.035);
    fat1.position.set(-0.04, 0.104, 0.03);
    fat1.rotation.y = 0.4;
    g.add(fat1);

    const fat2 = new THREE.Mesh(assets.unitBox, assets.meatFat);
    fat2.scale.set(0.1, 0.015, 0.028);
    fat2.position.set(0.05, 0.104, -0.04);
    fat2.rotation.y = -0.35;
    g.add(fat2);
    return g;
  }

  if (prep === 'chopped') {
    const rawPatty = new THREE.Mesh(assets.unitCylinder16, assets.meatChopped);
    rawPatty.scale.set(0.34, 0.075, 0.34);
    rawPatty.position.y = 0.04;
    g.add(rawPatty);

    const fleck = new THREE.Mesh(assets.unitBox, assets.meatFat);
    fleck.scale.set(0.08, 0.012, 0.04);
    fleck.position.set(0.03, 0.08, 0.02);
    fleck.rotation.y = 0.6;
    g.add(fleck);
    return g;
  }

  // Cooked: roasted brown burger patty with grill marks
  const patty = new THREE.Mesh(assets.unitCylinder16, assets.meatCooked);
  patty.scale.set(0.34, 0.078, 0.34);
  patty.position.y = 0.042;
  g.add(patty);

  for (let i = -1; i <= 1; i++) {
    const mark = new THREE.Mesh(assets.unitBox, assets.meatGrill);
    mark.scale.set(0.24, 0.01, 0.022);
    mark.position.set(0, 0.083, i * 0.068);
    mark.rotation.y = 0.25;
    g.add(mark);
  }
  return g;
}

function buildBunMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  if (prep === 'burnt') return buildBurntLump(assets);
  const g = new THREE.Group();

  const bottom = new THREE.Mesh(assets.unitCylinder16, assets.bunBottom);
  bottom.scale.set(0.34, 0.065, 0.34);
  bottom.position.y = 0.035;
  g.add(bottom);

  const dome = new THREE.Mesh(assets.unitSphere, assets.bunTop);
  dome.scale.set(0.35, 0.16, 0.35);
  dome.position.y = 0.095;
  g.add(dome);

  const seeds: [number, number, number][] = [
    [-0.06, 0.165, 0.04],
    [0.06, 0.162, 0.03],
    [0.0, 0.172, -0.05],
    [-0.03, 0.168, -0.02],
    [0.04, 0.16, -0.04],
  ];
  for (const [x, y, z] of seeds) {
    const seed = new THREE.Mesh(assets.unitBox, assets.bunSesame);
    seed.scale.set(0.028, 0.012, 0.016);
    seed.position.set(x, y, z);
    seed.rotation.y = x * 12;
    g.add(seed);
  }

  return g;
}

function buildCheeseMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  if (prep === 'burnt') return buildBurntLump(assets);
  const g = new THREE.Group();

  if (prep === 'raw') {
    // Bright yellow triangular cheese wedge
    const wedge = new THREE.Mesh(assets.cheeseWedge, assets.cheeseRaw);
    wedge.rotation.y = 0.35;
    g.add(wedge);

    // Subtle golden Swiss dimples on top
    const dimples: [number, number, number][] = [
      [-0.05, 0.132, 0.02],
      [0.03, 0.132, 0.06],
      [-0.08, 0.132, -0.05],
    ];
    for (const [dx, dy, dz] of dimples) {
      const hole = new THREE.Mesh(assets.unitCylinder12, assets.cheeseRind);
      hole.scale.set(0.048, 0.01, 0.048);
      hole.position.set(dx, dy, dz);
      g.add(hole);
    }
    return g;
  }

  // Chopped (or cooked fallback): neatly stacked & fanned yellow cheese squares
  const slices: [number, number, number, number][] = [
    [-0.04, 0.018, 0.03, 0.18],
    [0.04, 0.04, -0.02, -0.22],
    [0.0, 0.062, 0.01, 0.48],
  ];
  for (let i = 0; i < slices.length; i++) {
    const [sx, sy, sz, ry] = slices[i];
    const slice = new THREE.Mesh(
      assets.unitBox,
      i === 1 ? assets.cheeseMelted : assets.cheeseRaw
    );
    slice.scale.set(0.22, 0.024, 0.22);
    slice.position.set(sx, sy, sz);
    slice.rotation.y = ry;
    g.add(slice);
  }
  return g;
}

function buildDoughMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  const g = new THREE.Group();

  if (prep === 'burnt') {
    // Charred black pizza disc
    const charDisc = new THREE.Mesh(assets.unitCylinder16, assets.burnt);
    charDisc.scale.set(0.38, 0.04, 0.38);
    charDisc.position.y = 0.022;
    g.add(charDisc);

    const charSpot1 = new THREE.Mesh(assets.unitBox, assets.burntCrust);
    charSpot1.scale.set(0.14, 0.022, 0.1);
    charSpot1.position.set(-0.05, 0.044, 0.04);
    charSpot1.rotation.y = 0.5;
    g.add(charSpot1);

    const charSpot2 = new THREE.Mesh(assets.unitBox, assets.burntCrust);
    charSpot2.scale.set(0.11, 0.02, 0.12);
    charSpot2.position.set(0.06, 0.043, -0.05);
    charSpot2.rotation.y = -0.35;
    g.add(charSpot2);
    return g;
  }

  if (prep === 'raw') {
    // Plump floury cream dough ball
    const ball = new THREE.Mesh(assets.unitSphere, assets.doughRaw);
    ball.scale.set(0.32, 0.23, 0.32);
    ball.position.y = 0.11;
    g.add(ball);

    const puff = new THREE.Mesh(assets.unitSphere, assets.doughRaw);
    puff.scale.set(0.18, 0.12, 0.18);
    puff.position.set(0.04, 0.18, -0.03);
    g.add(puff);

    // Soft flour-dusted spots on top
    const flour1 = new THREE.Mesh(assets.unitCylinder12, assets.doughFlour);
    flour1.scale.set(0.14, 0.012, 0.11);
    flour1.position.set(-0.03, 0.222, 0.03);
    flour1.rotation.y = 0.4;
    g.add(flour1);

    const flour2 = new THREE.Mesh(assets.unitCylinder12, assets.doughFlour);
    flour2.scale.set(0.09, 0.01, 0.08);
    flour2.position.set(0.06, 0.21, -0.02);
    g.add(flour2);
    return g;
  }

  if (prep === 'chopped') {
    // Flat rolled dough disc ready to bake
    const disc = new THREE.Mesh(assets.unitCylinder16, assets.doughRaw);
    disc.scale.set(0.4, 0.032, 0.4);
    disc.position.y = 0.018;
    g.add(disc);

    const flourDust = new THREE.Mesh(assets.unitCylinder12, assets.doughFlour);
    flourDust.scale.set(0.18, 0.008, 0.15);
    flourDust.position.set(-0.03, 0.036, 0.02);
    g.add(flourDust);
    return g;
  }

  // Cooked: golden baked pizza crust with toasted raised outer edge
  const crustBase = new THREE.Mesh(assets.unitCylinder16, assets.doughCooked);
  crustBase.scale.set(0.41, 0.034, 0.41);
  crustBase.position.y = 0.019;
  g.add(crustBase);

  const rimSegments = 8;
  for (let i = 0; i < rimSegments; i++) {
    const a = (i / rimSegments) * Math.PI * 2;
    const seg = new THREE.Mesh(assets.unitBox, assets.doughCrustEdge);
    seg.scale.set(0.12, 0.044, 0.055);
    seg.position.set(Math.cos(a) * 0.185, 0.028, Math.sin(a) * 0.185);
    seg.rotation.y = -a + Math.PI * 0.5;
    g.add(seg);
  }

  return g;
}

type SteakDoneness = 'rare' | 'medium' | 'well';

function isSteakIngredient(ingredient: IngredientType): boolean {
  return (
    ingredient === 'steak' ||
    ingredient === 'steak_rare' ||
    ingredient === 'steak_medium' ||
    ingredient === 'steak_well'
  );
}

function isSteakRecipe(recipeId?: RecipeId): boolean {
  return (
    recipeId === 'steak' ||
    recipeId === 'steak_rare' ||
    recipeId === 'steak_medium' ||
    recipeId === 'steak_well'
  );
}

function getSteakDoneness(
  ingredient?: IngredientType,
  recipeId?: RecipeId
): SteakDoneness {
  if (ingredient === 'steak_rare' || recipeId === 'steak_rare') return 'rare';
  if (ingredient === 'steak_well' || recipeId === 'steak_well') return 'well';
  return 'medium';
}

function buildSteakMesh(
  doneness: SteakDoneness,
  prep: PrepState,
  assets: RenderAssets
): THREE.Group {
  if (prep === 'burnt') return buildBurntLump(assets);
  const g = new THREE.Group();

  if (prep === 'raw' || prep === 'chopped') {
    const rawCut = new THREE.Mesh(assets.unitCylinder16, assets.meatRaw);
    rawCut.scale.set(0.38, 0.095, 0.26);
    rawCut.position.y = 0.048;
    g.add(rawCut);

    const marble = new THREE.Mesh(assets.unitBox, assets.meatFat);
    marble.scale.set(0.18, 0.012, 0.03);
    marble.position.set(-0.02, 0.098, 0.02);
    marble.rotation.y = 0.35;
    g.add(marble);
    return g;
  }

  if (doneness === 'rare') {
    // Rare: seared light-brown outer rim with an unmistakable juicy bright pink-red center
    const searedEdge = new THREE.Mesh(assets.unitCylinder16, assets.steakRareEdge);
    searedEdge.scale.set(0.41, 0.072, 0.28);
    searedEdge.position.y = 0.038;
    g.add(searedEdge);

    const pinkCenter = new THREE.Mesh(assets.unitCylinder16, assets.steakRareCenter);
    pinkCenter.scale.set(0.31, 0.08, 0.195);
    pinkCenter.position.y = 0.045;
    g.add(pinkCenter);

    // Subtle glossy rosy center highlight so rare reads clearly even from high isometric angle
    const juicyHighlight = new THREE.Mesh(
      assets.unitCylinder12,
      assets.steakRareHighlight
    );
    juicyHighlight.scale.set(0.17, 0.014, 0.095);
    juicyHighlight.position.set(-0.02, 0.084, -0.01);
    juicyHighlight.rotation.y = 0.2;
    g.add(juicyHighlight);

    // Light sear accents near the outer ends (leaving the bright pink center unobstructed)
    for (const sx of [-0.135, 0.135]) {
      const sear = new THREE.Mesh(assets.unitBox, assets.steakMediumEdge);
      sear.scale.set(0.02, 0.012, 0.14);
      sear.position.set(sx, 0.076, 0);
      sear.rotation.y = 0.38;
      g.add(sear);
    }

    return g;
  }

  if (doneness === 'well') {
    // Well-Done: deep dark-brown char-grilled steak with crisp dark grill marks & rosemary sprig
    const searedEdge = new THREE.Mesh(assets.unitCylinder16, assets.steakWellEdge);
    searedEdge.scale.set(0.4, 0.07, 0.265);
    searedEdge.position.y = 0.036;
    g.add(searedEdge);

    const steakTop = new THREE.Mesh(assets.unitCylinder16, assets.steakWellTop);
    steakTop.scale.set(0.36, 0.076, 0.235);
    steakTop.position.y = 0.042;
    g.add(steakTop);

    // Crisp dark char-grill crosshatch stripes
    const stripeXs = [-0.11, -0.037, 0.037, 0.11];
    for (const sx of stripeXs) {
      const stripe = new THREE.Mesh(assets.unitBox, assets.steakWellGrill);
      stripe.scale.set(0.024, 0.012, 0.18);
      stripe.position.set(sx, 0.084, 0);
      stripe.rotation.y = 0.45;
      g.add(stripe);
    }
    for (const sz of [-0.045, 0.045]) {
      const cross = new THREE.Mesh(assets.unitBox, assets.steakWellGrill);
      cross.scale.set(0.24, 0.011, 0.02);
      cross.position.set(0, 0.084, sz);
      cross.rotation.y = 0.45;
      g.add(cross);
    }

    // Fresh 3D rosemary sprig resting diagonally on top
    const sprig = new THREE.Group();
    sprig.position.set(0.01, 0.092, 0.0);
    sprig.rotation.y = -0.35;

    const stem = new THREE.Mesh(assets.unitBox, assets.rosemaryStem);
    stem.scale.set(0.21, 0.014, 0.016);
    sprig.add(stem);

    const needleXs = [-0.075, -0.035, 0.005, 0.045, 0.08];
    for (let i = 0; i < needleXs.length; i++) {
      const nx = needleXs[i];
      for (const side of [-1, 1]) {
        const needle = new THREE.Mesh(assets.unitBox, assets.rosemaryNeedle);
        needle.scale.set(0.048, 0.014, 0.016);
        needle.position.set(nx, 0.007, side * 0.022);
        needle.rotation.y = side * -0.68;
        needle.rotation.x = side * 0.18;
        sprig.add(needle);
      }
    }
    const tip = new THREE.Mesh(assets.unitBox, assets.rosemaryNeedle);
    tip.scale.set(0.044, 0.014, 0.018);
    tip.position.set(0.115, 0.008, 0);
    sprig.add(tip);

    g.add(sprig);
    return g;
  }

  // Medium (and legacy 'steak'): rich warm medium-brown seared steak with dark grill marks & golden butter pat
  const searedEdge = new THREE.Mesh(assets.unitCylinder16, assets.steakMediumEdge);
  searedEdge.scale.set(0.4, 0.072, 0.27);
  searedEdge.position.y = 0.038;
  g.add(searedEdge);

  const steakTop = new THREE.Mesh(assets.unitCylinder16, assets.steakMediumTop);
  steakTop.scale.set(0.36, 0.078, 0.24);
  steakTop.position.y = 0.044;
  g.add(steakTop);

  // Distinct dark diagonal grill stripes
  const stripeXs = [-0.105, -0.035, 0.035, 0.105];
  for (const sx of stripeXs) {
    const stripe = new THREE.Mesh(assets.unitBox, assets.meatGrill);
    stripe.scale.set(0.022, 0.012, 0.18);
    stripe.position.set(sx, 0.086, 0);
    stripe.rotation.y = 0.42;
    g.add(stripe);
  }

  // Melting golden butter pat on top
  const butterMelt = new THREE.Mesh(assets.unitCylinder12, assets.butterPat);
  butterMelt.scale.set(0.13, 0.009, 0.115);
  butterMelt.position.set(0.01, 0.088, 0.005);
  g.add(butterMelt);

  const butterCube = new THREE.Mesh(assets.unitBox, assets.butterPat);
  butterCube.scale.set(0.082, 0.03, 0.082);
  butterCube.position.set(0.01, 0.102, 0.005);
  butterCube.rotation.y = 0.35;
  g.add(butterCube);

  const herbDot1 = new THREE.Mesh(assets.unitBox, assets.herbSpeck);
  herbDot1.scale.set(0.02, 0.008, 0.02);
  herbDot1.position.set(-0.005, 0.119, 0.012);
  g.add(herbDot1);

  const herbDot2 = new THREE.Mesh(assets.unitBox, assets.herbSpeck);
  herbDot2.scale.set(0.018, 0.008, 0.018);
  herbDot2.position.set(0.024, 0.119, -0.01);
  g.add(herbDot2);

  return g;
}

function buildPieMesh(prep: PrepState, assets: RenderAssets): THREE.Group {
  const g = new THREE.Group();

  // Aluminum baking tin base
  const tinBase = new THREE.Mesh(
    assets.unitCylinder16,
    prep === 'burnt' ? assets.steelDark : assets.pieTin
  );
  tinBase.scale.set(0.39, 0.056, 0.39);
  tinBase.position.y = 0.03;
  g.add(tinBase);

  const tinLip = new THREE.Mesh(
    assets.unitCylinder16,
    prep === 'burnt' ? assets.steelDark : assets.steel
  );
  tinLip.scale.set(0.425, 0.016, 0.425);
  tinLip.position.y = 0.058;
  g.add(tinLip);

  if (prep === 'burnt') {
    // Charred dark-black meat pie in tin
    const charDome = new THREE.Mesh(assets.unitCylinder16, assets.burnt);
    charDome.scale.set(0.36, 0.072, 0.36);
    charDome.position.y = 0.082;
    g.add(charDome);

    const charChunk1 = new THREE.Mesh(assets.unitBox, assets.burntCrust);
    charChunk1.scale.set(0.15, 0.032, 0.12);
    charChunk1.position.set(-0.04, 0.122, 0.03);
    charChunk1.rotation.set(0.12, 0.55, 0.1);
    g.add(charChunk1);

    const charChunk2 = new THREE.Mesh(assets.unitBox, assets.burnt);
    charChunk2.scale.set(0.13, 0.028, 0.11);
    charChunk2.position.set(0.06, 0.12, -0.04);
    charChunk2.rotation.set(-0.1, -0.4, 0.14);
    g.add(charChunk2);

    return g;
  }

  if (prep === 'raw' || prep === 'chopped') {
    // Pale fluted cream dough crust in tin with visible minced meat filling in the center
    const doughBase = new THREE.Mesh(assets.unitCylinder16, assets.pieDoughRaw);
    doughBase.scale.set(0.365, 0.048, 0.365);
    doughBase.position.y = 0.064;
    g.add(doughBase);

    // Fluted raw pale dough scallops around the rim
    const fluteCount = 10;
    for (let i = 0; i < fluteCount; i++) {
      const a = (i / fluteCount) * Math.PI * 2;
      const scallop = new THREE.Mesh(assets.unitSphere, assets.pieDoughRaw);
      scallop.scale.set(0.072, 0.044, 0.072);
      scallop.position.set(Math.cos(a) * 0.168, 0.088, Math.sin(a) * 0.168);
      g.add(scallop);
    }

    // Visible minced meat filling nestled in the open center
    const meatFilling = new THREE.Mesh(assets.unitCylinder16, assets.pieFillingRaw);
    meatFilling.scale.set(0.28, 0.045, 0.28);
    meatFilling.position.y = 0.082;
    g.add(meatFilling);

    // Textured savory minced-meat chunks & herb flecks on the raw filling
    const bits: [number, number, number, boolean][] = [
      [-0.055, 0.106, 0.04, false],
      [0.06, 0.108, -0.03, false],
      [-0.015, 0.11, -0.06, false],
      [0.035, 0.106, 0.055, false],
      [-0.02, 0.108, 0.01, true],
      [0.045, 0.107, -0.005, true],
    ];
    for (let i = 0; i < bits.length; i++) {
      const [bx, by, bz, isHerb] = bits[i];
      const bit = new THREE.Mesh(
        assets.unitBox,
        isHerb ? assets.herbSpeck : i % 2 === 0 ? assets.meatRaw : assets.meatFat
      );
      bit.scale.set(isHerb ? 0.026 : 0.052, 0.018, isHerb ? 0.022 : 0.044);
      bit.position.set(bx, by, bz);
      bit.rotation.y = i * 0.85;
      g.add(bit);
    }

    return g;
  }

  // Cooked: golden-brown baked fluted meat pie with a neat lattice/vent top
  const pieBody = new THREE.Mesh(assets.unitCylinder16, assets.pieCrustBaked);
  pieBody.scale.set(0.365, 0.074, 0.365);
  pieBody.position.y = 0.082;
  g.add(pieBody);

  // Fluted crimped golden-amber outer crust ring
  const fluteCount = 10;
  for (let i = 0; i < fluteCount; i++) {
    const a = (i / fluteCount) * Math.PI * 2;
    const crimp = new THREE.Mesh(assets.unitSphere, assets.pieCrustEdge);
    crimp.scale.set(0.074, 0.046, 0.074);
    crimp.position.set(Math.cos(a) * 0.168, 0.108, Math.sin(a) * 0.168);
    g.add(crimp);
  }

  // Warm recessed dark meat gravy visible beneath the crisp lattice top
  const fillingPeek = new THREE.Mesh(assets.unitCylinder16, assets.pieFillingPeek);
  fillingPeek.scale.set(0.245, 0.014, 0.245);
  fillingPeek.position.y = 0.118;
  g.add(fillingPeek);

  // Neat criss-cross golden baked lattice strips across the top
  for (const offset of [-0.055, 0.055]) {
    const stripX = new THREE.Mesh(assets.unitBox, assets.pieCrustEdge);
    stripX.scale.set(0.26, 0.022, 0.036);
    stripX.position.set(0, 0.129, offset);
    g.add(stripX);

    const stripZ = new THREE.Mesh(assets.unitBox, assets.pieCrustBaked);
    stripZ.scale.set(0.036, 0.024, 0.26);
    stripZ.position.set(offset, 0.131, 0);
    g.add(stripZ);
  }

  return g;
}

function buildIngredientMesh(
  ingredient: IngredientType,
  prep: PrepState,
  assets: RenderAssets
): THREE.Group {
  switch (ingredient) {
    case 'lettuce':
      return buildLettuceMesh(prep, assets);
    case 'tomato':
      return buildTomatoMesh(prep, assets);
    case 'meat':
      return buildMeatMesh(prep, assets);
    case 'bun':
      return buildBunMesh(prep, assets);
    case 'cheese':
      return buildCheeseMesh(prep, assets);
    case 'dough':
      return buildDoughMesh(prep, assets);
    case 'steak_rare':
      return buildSteakMesh('rare', prep, assets);
    case 'steak_medium':
    case 'steak':
      return buildSteakMesh('medium', prep, assets);
    case 'steak_well':
      return buildSteakMesh('well', prep, assets);
    case 'pie':
      return buildPieMesh(prep, assets);
  }
}

function buildPotVisual(pot: PotItem, assets: RenderAssets): ItemVisual {
  const group = new THREE.Group();

  // Dark steel pot cylinder
  const body = new THREE.Mesh(assets.unitCylinder16, assets.potBody);
  body.scale.set(0.44, 0.25, 0.44);
  body.position.y = 0.13;
  group.add(body);

  // Thin bright metal upper rim
  const rim = new THREE.Mesh(assets.unitCylinder16, assets.potRim);
  rim.scale.set(0.47, 0.03, 0.47);
  rim.position.y = 0.252;
  group.add(rim);

  // Dark recessed interior cavity
  const inner = new THREE.Mesh(assets.unitCylinder16, assets.potInner);
  inner.scale.set(0.39, 0.024, 0.39);
  inner.position.y = 0.256;
  group.add(inner);

  // Two side handles
  for (const side of [-1, 1]) {
    const handleBar = new THREE.Mesh(assets.unitBox, assets.potRim);
    handleBar.scale.set(0.08, 0.03, 0.14);
    handleBar.position.set(side * 0.25, 0.21, 0);
    group.add(handleBar);
  }

  let smokePuffs: THREE.Mesh[] = [];

  // Pot contents (rising red tomato/soup level for count 1..3)
  if (pot.count > 0) {
    const ratio = Math.min(1, pot.count / Math.max(1, pot.maxCount));
    const liquidTopY = 0.12 + ratio * 0.135;

    if (pot.prep === 'burnt') {
      const charSurface = new THREE.Mesh(assets.unitCylinder16, assets.burnt);
      charSurface.scale.set(0.38, 0.04, 0.38);
      charSurface.position.y = liquidTopY;
      group.add(charSurface);

      const lump = new THREE.Mesh(assets.unitBox, assets.burntCrust);
      lump.scale.set(0.16, 0.04, 0.15);
      lump.position.set(0.03, liquidTopY + 0.02, -0.02);
      lump.rotation.y = 0.5;
      group.add(lump);

      const smoke = createSmokePuffs(assets, 4, assets.smoke);
      group.add(smoke.group);
      smokePuffs = smoke.puffs;
    } else if (pot.prep === 'cooked') {
      // Rich glossy tomato soup + white steam cubes
      const soup = new THREE.Mesh(assets.unitCylinder16, assets.soupCooked);
      soup.scale.set(0.385, 0.04, 0.385);
      soup.position.y = 0.252;
      group.add(soup);

      const swirl = new THREE.Mesh(assets.unitCylinder12, assets.tomatoInner);
      swirl.scale.set(0.14, 0.01, 0.14);
      swirl.position.set(-0.04, 0.273, 0.03);
      group.add(swirl);

      const steam = createSmokePuffs(assets, 4, assets.steam);
      group.add(steam.group);
      smokePuffs = steam.puffs;
    } else {
      // Raw chopped tomatoes inside pot (visible fill height + count chunks)
      const base = new THREE.Mesh(assets.unitCylinder16, assets.soupRaw);
      base.scale.set(0.375, 0.035, 0.375);
      base.position.y = liquidTopY;
      group.add(base);

      const chunkCoords: [number, number][] = [
        [-0.07, 0.05],
        [0.07, 0.04],
        [0.0, -0.07],
      ];
      const shownChunks = Math.min(pot.count, chunkCoords.length);
      for (let i = 0; i < shownChunks; i++) {
        const [cx, cz] = chunkCoords[i];
        const chunk = new THREE.Mesh(assets.unitCylinder12, assets.tomatoChopped);
        chunk.scale.set(0.13, 0.026, 0.13);
        chunk.position.set(cx, liquidTopY + 0.022, cz);
        group.add(chunk);

        const seed = new THREE.Mesh(assets.unitCylinder12, assets.tomatoInner);
        seed.scale.set(0.08, 0.028, 0.08);
        seed.position.set(cx, liquidTopY + 0.024, cz);
        group.add(seed);
      }
    }
  }

  return { group, smokePuffs };
}

function buildPlatedBurger(
  contents: PlateIngredient[],
  assets: RenderAssets
): THREE.Group {
  const stack = new THREE.Group();
  let curY = 0.044;

  const hasBun = contents.some((c) => c.ingredient === 'bun');
  const lettuce = contents.find((c) => c.ingredient === 'lettuce');
  const meat = contents.find((c) => c.ingredient === 'meat');
  const cheese = contents.find((c) => c.ingredient === 'cheese');
  const tomato = contents.find((c) => c.ingredient === 'tomato');
  const bun = contents.find((c) => c.ingredient === 'bun');

  const bunBurnt = bun?.prep === 'burnt';

  if (hasBun) {
    const bottomBun = new THREE.Mesh(
      assets.unitCylinder16,
      bunBurnt ? assets.burnt : assets.bunBottom
    );
    bottomBun.scale.set(0.35, 0.055, 0.35);
    bottomBun.position.y = curY + 0.027;
    stack.add(bottomBun);
    curY += 0.056;
  }

  if (lettuce) {
    const lettuceMat =
      lettuce.prep === 'burnt' ? assets.burnt : assets.lettuceChopped;
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI * 0.5) + 0.3;
      const leaf = new THREE.Mesh(assets.unitBox, lettuceMat);
      leaf.scale.set(0.24, 0.024, 0.16);
      leaf.position.set(Math.cos(a) * 0.055, curY + 0.012, Math.sin(a) * 0.055);
      leaf.rotation.y = a;
      stack.add(leaf);
    }
    curY += 0.028;
  }

  if (meat) {
    const mat =
      meat.prep === 'burnt'
        ? assets.burnt
        : meat.prep === 'cooked'
          ? assets.meatCooked
          : assets.meatChopped;
    const patty = new THREE.Mesh(assets.unitCylinder16, mat);
    patty.scale.set(0.36, 0.068, 0.36);
    patty.position.y = curY + 0.034;
    stack.add(patty);
    curY += 0.068;
  }

  if (cheese) {
    // Golden melted cheese slice rotated 45 deg so corners peek out cleanly
    const slice = new THREE.Mesh(
      assets.unitBox,
      cheese.prep === 'burnt' ? assets.burnt : assets.cheeseMelted
    );
    slice.scale.set(0.34, 0.024, 0.34);
    slice.position.y = curY + 0.012;
    slice.rotation.y = Math.PI * 0.25;
    stack.add(slice);
    curY += 0.024;
  }

  if (tomato) {
    const slice = new THREE.Mesh(
      assets.unitCylinder12,
      tomato.prep === 'burnt' ? assets.burnt : assets.tomatoChopped
    );
    slice.scale.set(0.3, 0.03, 0.3);
    slice.position.y = curY + 0.015;
    stack.add(slice);
    curY += 0.03;
  }

  if (hasBun) {
    const topDome = new THREE.Mesh(
      assets.unitSphere,
      bunBurnt ? assets.burnt : assets.bunTop
    );
    topDome.scale.set(0.36, 0.15, 0.36);
    topDome.position.y = curY + 0.04;
    stack.add(topDome);

    if (!bunBurnt) {
      const seeds: [number, number, number][] = [
        [-0.06, 0.105, 0.04],
        [0.055, 0.102, 0.03],
        [0.0, 0.112, -0.05],
        [-0.02, 0.11, -0.01],
      ];
      for (const [x, dy, z] of seeds) {
        const seed = new THREE.Mesh(assets.unitBox, assets.bunSesame);
        seed.scale.set(0.026, 0.01, 0.015);
        seed.position.set(x, curY + dy, z);
        seed.rotation.y = x * 14;
        stack.add(seed);
      }
    }
  }

  return stack;
}

function buildPlatedSoup(assets: RenderAssets, burnt: boolean): THREE.Group {
  const bowlGroup = new THREE.Group();
  const baseY = 0.042;

  // White ceramic soup bowl resting on the plate
  const bowl = new THREE.Mesh(assets.unitCylinder16, assets.soupBowl);
  bowl.scale.set(0.38, 0.125, 0.38);
  bowl.position.y = baseY + 0.062;
  bowlGroup.add(bowl);

  // Subtle decorative rim stripe
  const band = new THREE.Mesh(assets.unitCylinder16, assets.soupBowlTrim);
  band.scale.set(0.39, 0.02, 0.39);
  band.position.y = baseY + 0.095;
  bowlGroup.add(band);

  // Vibrant red tomato soup surface
  const soup = new THREE.Mesh(
    assets.unitCylinder16,
    burnt ? assets.burnt : assets.soupCooked
  );
  soup.scale.set(0.33, 0.024, 0.33);
  soup.position.y = baseY + 0.122;
  bowlGroup.add(soup);

  if (!burnt) {
    // Tiny fresh green basil/parsley leaves floating on top
    const leaf1 = new THREE.Mesh(assets.unitBox, assets.soupGarnish);
    leaf1.scale.set(0.075, 0.014, 0.04);
    leaf1.position.set(-0.025, baseY + 0.138, 0.01);
    leaf1.rotation.y = 0.55;
    bowlGroup.add(leaf1);

    const leaf2 = new THREE.Mesh(assets.unitBox, assets.soupGarnish);
    leaf2.scale.set(0.06, 0.014, 0.036);
    leaf2.position.set(0.03, baseY + 0.138, -0.02);
    leaf2.rotation.y = -0.65;
    bowlGroup.add(leaf2);
  }

  return bowlGroup;
}

function buildPlatedSalad(
  contents: PlateIngredient[],
  assets: RenderAssets
): THREE.Group {
  const salad = new THREE.Group();
  const baseY = 0.042;

  const lettuce = contents.find((c) => c.ingredient === 'lettuce');
  const tomato = contents.find((c) => c.ingredient === 'tomato');

  if (lettuce) {
    const bed = buildLettuceMesh(lettuce.prep, assets);
    bed.position.y = baseY;
    bed.scale.set(1.22, 1.05, 1.22);
    salad.add(bed);
  }

  if (tomato) {
    const tom = buildTomatoMesh(tomato.prep, assets);
    tom.position.y = lettuce ? baseY + 0.055 : baseY;
    tom.scale.set(1.05, 1.0, 1.05);
    salad.add(tom);
  }

  // Render any extra non-salad ingredients cleanly on top if somehow mixed
  for (const c of contents) {
    if (c.ingredient !== 'lettuce' && c.ingredient !== 'tomato') {
      const extra = buildIngredientMesh(c.ingredient, c.prep, assets);
      extra.position.set(0, baseY + 0.06, 0);
      extra.scale.setScalar(0.85);
      salad.add(extra);
    }
  }

  return salad;
}

function buildPlatedSteak(
  contents: PlateIngredient[],
  matchedRecipeId: RecipeId | undefined,
  assets: RenderAssets
): THREE.Group {
  const plated = new THREE.Group();
  const baseY = 0.044;

  const steakEntry = contents.find((c) => isSteakIngredient(c.ingredient));
  const prep: PrepState = steakEntry?.prep ?? 'cooked';
  const doneness = getSteakDoneness(steakEntry?.ingredient, matchedRecipeId);

  const steakMesh = buildSteakMesh(doneness, prep, assets);
  steakMesh.position.set(-0.015, baseY, 0.01);
  steakMesh.rotation.y = 0.2;
  steakMesh.scale.setScalar(1.06);
  plated.add(steakMesh);

  if (prep !== 'burnt') {
    // Fresh green parsley garnish sprig on the side of the plate
    const garnishPositions: [number, number, number, number][] = [
      [0.145, baseY + 0.02, -0.09, 0.45],
      [0.175, baseY + 0.026, -0.055, -0.5],
      [0.13, baseY + 0.028, -0.045, 1.15],
    ];
    for (const [gx, gy, gz, ry] of garnishPositions) {
      const leaf = new THREE.Mesh(assets.unitBox, assets.herbSpeck);
      leaf.scale.set(0.052, 0.016, 0.032);
      leaf.position.set(gx, gy, gz);
      leaf.rotation.set(0.18, ry, 0.12);
      plated.add(leaf);
    }
  }

  return plated;
}

function buildPlatedPie(
  contents: PlateIngredient[],
  assets: RenderAssets
): THREE.Group {
  const plated = new THREE.Group();
  const baseY = 0.044;

  const pieEntry = contents.find((c) => c.ingredient === 'pie');
  const prep: PrepState = pieEntry?.prep ?? 'cooked';

  const pieMesh = buildPieMesh(prep, assets);
  pieMesh.position.set(0, baseY, 0);
  pieMesh.scale.setScalar(1.02);
  plated.add(pieMesh);

  if (prep === 'cooked') {
    // Subtle parsley leaf garnish on the plate rim
    const leaf = new THREE.Mesh(assets.unitBox, assets.herbSpeck);
    leaf.scale.set(0.048, 0.014, 0.028);
    leaf.position.set(0.17, baseY + 0.022, -0.11);
    leaf.rotation.set(0.15, 0.55, 0.1);
    plated.add(leaf);
  }

  return plated;
}

function buildPlatedPizza(
  contents: PlateIngredient[],
  isCompletePizza: boolean,
  assets: RenderAssets
): THREE.Group {
  const pizza = new THREE.Group();
  const baseY = 0.044;

  const hasBurnt = contents.some((c) => c.prep === 'burnt');
  if (hasBurnt) {
    const charred = buildDoughMesh('burnt', assets);
    charred.position.y = baseY;
    pizza.add(charred);
    return pizza;
  }

  // Round golden pizza crust
  const crust = buildDoughMesh('cooked', assets);
  crust.position.y = baseY;
  crust.scale.set(1.08, 1.0, 1.08);
  pizza.add(crust);

  const hasTomato = isCompletePizza || contents.some((c) => c.ingredient === 'tomato');
  const hasCheese = isCompletePizza || contents.some((c) => c.ingredient === 'cheese');

  if (hasTomato) {
    // Rich red tomato sauce layer
    const sauce = new THREE.Mesh(assets.unitCylinder16, assets.pizzaSauce);
    sauce.scale.set(0.36, 0.014, 0.36);
    sauce.position.y = baseY + 0.038;
    pizza.add(sauce);
  }

  if (hasCheese) {
    // Melted golden cheese layer
    const cheese = new THREE.Mesh(assets.unitCylinder16, assets.pizzaCheese);
    cheese.scale.set(0.325, 0.014, 0.325);
    cheese.position.y = baseY + (hasTomato ? 0.047 : 0.039);
    pizza.add(cheese);
  }

  if (isCompletePizza || (hasTomato && hasCheese)) {
    // Savory red pepperoni slices
    const pepperonis: [number, number][] = [
      [-0.085, -0.055],
      [0.08, -0.06],
      [0.0, 0.01],
      [-0.07, 0.085],
      [0.075, 0.075],
    ];
    for (const [px, pz] of pepperonis) {
      const pep = new THREE.Mesh(assets.unitCylinder12, assets.pepperoni);
      pep.scale.set(0.068, 0.012, 0.068);
      pep.position.set(px, baseY + 0.057, pz);
      pizza.add(pep);
    }

    // Crisp green basil dots/leaves
    const basils: [number, number, number][] = [
      [-0.015, -0.085, 0.4],
      [-0.1, 0.025, -0.6],
      [0.095, 0.01, 0.9],
      [0.01, 0.095, -0.3],
    ];
    for (const [bx, bz, ry] of basils) {
      const leaf = new THREE.Mesh(assets.unitBox, assets.herbSpeck);
      leaf.scale.set(0.042, 0.01, 0.024);
      leaf.position.set(bx, baseY + 0.061, bz);
      leaf.rotation.y = ry;
      pizza.add(leaf);
    }
  }

  return pizza;
}

export function createItemVisual(
  item: ItemState,
  assets: RenderAssets
): ItemVisual {
  if (item.kind === 'pot') {
    return buildPotVisual(item, assets);
  }

  const group = new THREE.Group();
  let hasBurnt = false;
  let hasSteam = false;

  if (item.kind === 'ingredient') {
    const mesh = buildIngredientMesh(item.ingredient, item.prep, assets);
    group.add(mesh);
    hasBurnt = item.prep === 'burnt';
    hasSteam = item.ingredient === 'pie' && item.prep === 'cooked';
  } else {
    const plateBase = createPlateBaseMesh(item.dirty, assets);
    group.add(plateBase);

    if (item.contents.length > 0) {
      hasBurnt = item.contents.some((c) => c.prep === 'burnt');
      const hasBun = item.contents.some((c) => c.ingredient === 'bun');
      const hasSteak = item.contents.some((c) => isSteakIngredient(c.ingredient));
      const hasPie = item.contents.some((c) => c.ingredient === 'pie');
      const hasDough = item.contents.some((c) => c.ingredient === 'dough');
      const isSoup =
        item.matchedRecipeId === 'soup' ||
        (item.contents.length === 1 &&
          item.contents[0].ingredient === 'tomato' &&
          item.contents[0].prep === 'cooked');

      if (isSoup) {
        group.add(buildPlatedSoup(assets, hasBurnt));
        hasSteam = !hasBurnt;
      } else if (item.matchedRecipeId === 'pie' || hasPie) {
        group.add(buildPlatedPie(item.contents, assets));
        hasSteam =
          !hasBurnt &&
          (item.matchedRecipeId === 'pie' ||
            item.contents.some((c) => c.ingredient === 'pie' && c.prep === 'cooked'));
      } else if (isSteakRecipe(item.matchedRecipeId) || hasSteak) {
        group.add(buildPlatedSteak(item.contents, item.matchedRecipeId, assets));
        hasSteam = !hasBurnt;
      } else if (item.matchedRecipeId === 'pizza' || hasDough) {
        const isCompletePizza = item.matchedRecipeId === 'pizza';
        group.add(buildPlatedPizza(item.contents, isCompletePizza, assets));
        hasSteam = isCompletePizza && !hasBurnt;
      } else if (
        item.matchedRecipeId === 'burger' ||
        item.matchedRecipeId === 'cheeseburger' ||
        hasBun
      ) {
        group.add(buildPlatedBurger(item.contents, assets));
      } else if (
        item.matchedRecipeId === 'salad' ||
        item.contents.every(
          (c) => c.ingredient === 'lettuce' || c.ingredient === 'tomato'
        )
      ) {
        group.add(buildPlatedSalad(item.contents, assets));
      } else {
        // Generic clean arrangement for partial non-bun combos
        const count = item.contents.length;
        for (let i = 0; i < count; i++) {
          const entry = item.contents[i];
          const sub = buildIngredientMesh(entry.ingredient, entry.prep, assets);
          const offset = count === 1 ? 0 : (i - (count - 1) / 2) * 0.14;
          sub.position.set(offset, 0.044 + i * 0.02, 0);
          sub.scale.setScalar(count === 1 ? 0.96 : 0.8);
          group.add(sub);
        }
      }
    }
  }

  let smokePuffs: THREE.Mesh[] = [];
  if (hasBurnt) {
    const smoke = createSmokePuffs(assets, 4, assets.smoke);
    group.add(smoke.group);
    smokePuffs = smoke.puffs;
  } else if (hasSteam) {
    const steam = createSmokePuffs(assets, 3, assets.steam);
    group.add(steam.group);
    smokePuffs = steam.puffs;
  }

  return { group, smokePuffs };
}

export function createCrateIconMesh(
  ingredient: IngredientType,
  assets: RenderAssets
): THREE.Group {
  const icon = buildIngredientMesh(ingredient, 'raw', assets);
  icon.scale.setScalar(1.12);
  return icon;
}
