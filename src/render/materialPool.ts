import * as THREE from 'three';
import type { ChefColorId, CounterStyle, FloorTheme } from '../types/game';

export interface ThemePalette {
  floorLight: THREE.MeshLambertMaterial;
  floorDark: THREE.MeshLambertMaterial;
  awningPrimary: THREE.MeshLambertMaterial;
  awningSecondary: THREE.MeshLambertMaterial;
  plinthTrim: THREE.MeshLambertMaterial;
  backdropHex: number;
}

export interface CounterPalette {
  cabinet: THREE.MeshLambertMaterial;
  trim: THREE.MeshLambertMaterial;
  top: THREE.MeshLambertMaterial;
}

export const CHEF_COLOR_HEX: Record<ChefColorId, number> = {
  coral: 0xff6b5b,
  teal: 0x2ec4b6,
  lavender: 0x9b72cf,
  gold: 0xe9b44c,
  forest: 0x3fa34d,
  rose: 0xe76f9a,
};

function createBlobShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half - 2);
    grad.addColorStop(0, 'rgba(28, 18, 10, 0.72)');
    grad.addColorStop(0.55, 'rgba(28, 18, 10, 0.36)');
    grad.addColorStop(1, 'rgba(28, 18, 10, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createCheeseWedgeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.15, -0.12);
  shape.lineTo(0.16, -0.12);
  shape.lineTo(-0.15, 0.14);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.0, 0);
  geo.computeVertexNormals();
  return geo;
}

export class RenderAssets {
  private readonly trackedGeometries: THREE.BufferGeometry[] = [];
  private readonly trackedMaterials: THREE.Material[] = [];
  private readonly trackedTextures: THREE.Texture[] = [];
  private readonly themePalettes: Record<FloorTheme, ThemePalette>;
  private readonly counterPalettes: Record<CounterStyle, CounterPalette>;
  private readonly chefColorMaterials: Record<ChefColorId, THREE.MeshLambertMaterial>;

  // Shared Geometries
  public readonly unitBox: THREE.BoxGeometry;
  public readonly floorTile: THREE.BoxGeometry;
  public readonly diningPlank: THREE.BoxGeometry;
  public readonly unitCylinder12: THREE.CylinderGeometry;
  public readonly unitCylinder16: THREE.CylinderGeometry;
  public readonly unitSphere: THREE.SphereGeometry;
  public readonly unitOctahedron: THREE.OctahedronGeometry;
  public readonly blobShadowPlane: THREE.PlaneGeometry;
  public readonly plateDisc: THREE.CylinderGeometry;
  public readonly plateInner: THREE.CylinderGeometry;
  public readonly cheeseWedge: THREE.ExtrudeGeometry;
  public readonly smokeCube: THREE.BoxGeometry;
  public readonly bubbleSphere: THREE.SphereGeometry;
  public readonly safetyRingGeo: THREE.TorusGeometry;
  public readonly highlightEdgeX: THREE.BoxGeometry;
  public readonly highlightEdgeZ: THREE.BoxGeometry;
  public readonly highlightFill: THREE.PlaneGeometry;
  public readonly messDiscGeo: THREE.CircleGeometry;

  // Shared Materials
  public readonly floorLight: THREE.MeshLambertMaterial;
  public readonly floorDark: THREE.MeshLambertMaterial;
  public readonly diningFloorLight: THREE.MeshLambertMaterial;
  public readonly diningFloorDark: THREE.MeshLambertMaterial;
  public readonly plinthDark: THREE.MeshLambertMaterial;
  public readonly plinthTrim: THREE.MeshLambertMaterial;

  // Dining Room Props (Table, Chair, Door, Plant)
  public readonly tableClothWhite: THREE.MeshLambertMaterial;
  public readonly tableWood: THREE.MeshLambertMaterial;
  public readonly chairWood: THREE.MeshLambertMaterial;
  public readonly chairCushion: THREE.MeshLambertMaterial;
  public readonly saltWhite: THREE.MeshLambertMaterial;
  public readonly pepperDark: THREE.MeshLambertMaterial;
  public readonly doorFrameWood: THREE.MeshLambertMaterial;
  public readonly doorPanelWood: THREE.MeshLambertMaterial;
  public readonly doormatCoir: THREE.MeshLambertMaterial;
  public readonly doormatBorder: THREE.MeshLambertMaterial;
  public readonly terracotta: THREE.MeshLambertMaterial;
  public readonly terracottaRim: THREE.MeshLambertMaterial;
  public readonly soilDark: THREE.MeshLambertMaterial;
  public readonly foliageDark: THREE.MeshLambertMaterial;
  public readonly foliageMid: THREE.MeshLambertMaterial;
  public readonly foliageLight: THREE.MeshLambertMaterial;

  public readonly cabinetCream: THREE.MeshLambertMaterial;
  public readonly cabinetTrim: THREE.MeshLambertMaterial;
  public readonly woodOak: THREE.MeshLambertMaterial;
  public readonly woodDark: THREE.MeshLambertMaterial;
  public readonly woodLight: THREE.MeshLambertMaterial;
  public readonly woodCrate: THREE.MeshLambertMaterial;

  public readonly applianceDark: THREE.MeshLambertMaterial;
  public readonly applianceTrim: THREE.MeshLambertMaterial;
  public readonly panIron: THREE.MeshLambertMaterial;
  public readonly steel: THREE.MeshLambertMaterial;
  public readonly steelDark: THREE.MeshLambertMaterial;
  public readonly conveyorSteel: THREE.MeshLambertMaterial;
  public readonly conveyorBelt: THREE.MeshLambertMaterial;
  public readonly conveyorChevron: THREE.MeshLambertMaterial;
  public readonly mixerWhite: THREE.MeshLambertMaterial;
  public readonly mixerCobalt: THREE.MeshLambertMaterial;
  public readonly mixerCobaltDark: THREE.MeshLambertMaterial;
  public readonly dishwasherBody: THREE.MeshLambertMaterial;
  public readonly dishwasherGlass: THREE.MeshLambertMaterial;
  public readonly dishwasherGlassActive: THREE.MeshLambertMaterial;
  public readonly dishwasherLedIdle: THREE.MeshLambertMaterial;
  public readonly dishwasherLedActive: THREE.MeshLambertMaterial;
  public readonly safetyHobBlue: THREE.MeshLambertMaterial;
  public readonly safetyHobDark: THREE.MeshLambertMaterial;
  public readonly safetyHobTrim: THREE.MeshLambertMaterial;
  public readonly safetyShieldRing: THREE.MeshLambertMaterial;
  public readonly water: THREE.MeshLambertMaterial;
  public readonly bubble: THREE.MeshBasicMaterial;
  public readonly dashDust: THREE.MeshBasicMaterial;

  public readonly awningRed: THREE.MeshLambertMaterial;
  public readonly awningCream: THREE.MeshLambertMaterial;
  public readonly brassGold: THREE.MeshLambertMaterial;
  public readonly trashLidRed: THREE.MeshLambertMaterial;
  public readonly rackAccentBlue: THREE.MeshLambertMaterial;
  public readonly returnAccentAmber: THREE.MeshLambertMaterial;

  // Booking Desk & Retro Forest-Green Rotary Telephone
  public readonly bookingWood: THREE.MeshLambertMaterial;
  public readonly bookingTop: THREE.MeshLambertMaterial;
  public readonly bookingPanel: THREE.MeshLambertMaterial;
  public readonly ledgerCover: THREE.MeshLambertMaterial;
  public readonly ledgerPage: THREE.MeshLambertMaterial;
  public readonly ledgerInk: THREE.MeshLambertMaterial;
  public readonly phoneGreen: THREE.MeshLambertMaterial;
  public readonly phoneGreenDark: THREE.MeshLambertMaterial;
  public readonly phoneDial: THREE.MeshLambertMaterial;

  public readonly plateClean: THREE.MeshLambertMaterial;
  public readonly plateRim: THREE.MeshLambertMaterial;
  public readonly plateDirty: THREE.MeshLambertMaterial;
  public readonly plateStain: THREE.MeshLambertMaterial;

  public readonly potBody: THREE.MeshLambertMaterial;
  public readonly potInner: THREE.MeshLambertMaterial;
  public readonly potRim: THREE.MeshLambertMaterial;
  public readonly soupRaw: THREE.MeshLambertMaterial;
  public readonly soupCooked: THREE.MeshLambertMaterial;
  public readonly soupGarnish: THREE.MeshLambertMaterial;
  public readonly soupBowl: THREE.MeshLambertMaterial;
  public readonly soupBowlTrim: THREE.MeshLambertMaterial;
  public readonly steam: THREE.MeshBasicMaterial;

  public readonly lettuceRaw: THREE.MeshLambertMaterial;
  public readonly lettuceChopped: THREE.MeshLambertMaterial;
  public readonly lettuceLight: THREE.MeshLambertMaterial;
  public readonly tomatoRaw: THREE.MeshLambertMaterial;
  public readonly tomatoChopped: THREE.MeshLambertMaterial;
  public readonly tomatoInner: THREE.MeshLambertMaterial;
  public readonly tomatoStem: THREE.MeshLambertMaterial;
  public readonly meatRaw: THREE.MeshLambertMaterial;
  public readonly meatFat: THREE.MeshLambertMaterial;
  public readonly meatChopped: THREE.MeshLambertMaterial;
  public readonly meatCooked: THREE.MeshLambertMaterial;
  public readonly meatGrill: THREE.MeshLambertMaterial;
  public readonly bunTop: THREE.MeshLambertMaterial;
  public readonly bunBottom: THREE.MeshLambertMaterial;
  public readonly bunSesame: THREE.MeshLambertMaterial;
  public readonly cheeseRaw: THREE.MeshLambertMaterial;
  public readonly cheeseRind: THREE.MeshLambertMaterial;
  public readonly cheeseMelted: THREE.MeshLambertMaterial;
  public readonly doughRaw: THREE.MeshLambertMaterial;
  public readonly doughFlour: THREE.MeshLambertMaterial;
  public readonly doughCooked: THREE.MeshLambertMaterial;
  public readonly doughCrustEdge: THREE.MeshLambertMaterial;
  public readonly steakCooked: THREE.MeshLambertMaterial;
  public readonly steakEdge: THREE.MeshLambertMaterial;
  public readonly steakRareEdge: THREE.MeshLambertMaterial;
  public readonly steakRareCenter: THREE.MeshLambertMaterial;
  public readonly steakRareHighlight: THREE.MeshLambertMaterial;
  public readonly steakMediumTop: THREE.MeshLambertMaterial;
  public readonly steakMediumEdge: THREE.MeshLambertMaterial;
  public readonly steakWellTop: THREE.MeshLambertMaterial;
  public readonly steakWellEdge: THREE.MeshLambertMaterial;
  public readonly steakWellGrill: THREE.MeshLambertMaterial;
  public readonly rosemaryStem: THREE.MeshLambertMaterial;
  public readonly rosemaryNeedle: THREE.MeshLambertMaterial;
  public readonly pieTin: THREE.MeshLambertMaterial;
  public readonly pieDoughRaw: THREE.MeshLambertMaterial;
  public readonly pieFillingRaw: THREE.MeshLambertMaterial;
  public readonly pieCrustBaked: THREE.MeshLambertMaterial;
  public readonly pieCrustEdge: THREE.MeshLambertMaterial;
  public readonly pieFillingPeek: THREE.MeshLambertMaterial;
  public readonly butterPat: THREE.MeshLambertMaterial;
  public readonly herbSpeck: THREE.MeshLambertMaterial;
  public readonly pizzaSauce: THREE.MeshLambertMaterial;
  public readonly pizzaCheese: THREE.MeshLambertMaterial;
  public readonly pepperoni: THREE.MeshLambertMaterial;
  public readonly burnt: THREE.MeshLambertMaterial;
  public readonly burntCrust: THREE.MeshLambertMaterial;
  public readonly smoke: THREE.MeshBasicMaterial;

  // Customer Materials (6 distinct pastel jackets + hair/pants/skin)
  public readonly customerJackets: THREE.MeshLambertMaterial[];
  public readonly customerHairs: THREE.MeshLambertMaterial[];
  public readonly customerSkins: THREE.MeshLambertMaterial[];
  public readonly customerPants: THREE.MeshLambertMaterial;
  public readonly customerShirt: THREE.MeshLambertMaterial;

  public readonly chefCoral: THREE.MeshLambertMaterial;
  public readonly chefTeal: THREE.MeshLambertMaterial;
  public readonly chefLavender: THREE.MeshLambertMaterial;
  public readonly chefGold: THREE.MeshLambertMaterial;
  public readonly chefForest: THREE.MeshLambertMaterial;
  public readonly chefRose: THREE.MeshLambertMaterial;
  public readonly chefApron: THREE.MeshLambertMaterial;
  public readonly chefSkin: THREE.MeshLambertMaterial;
  public readonly chefHat: THREE.MeshLambertMaterial;
  public readonly chefEye: THREE.MeshLambertMaterial;
  public readonly chefShoe: THREE.MeshLambertMaterial;
  public readonly crownGold: THREE.MeshLambertMaterial;
  public readonly crownGemRed: THREE.MeshLambertMaterial;
  public readonly bandanaTrim: THREE.MeshLambertMaterial;

  public readonly blobShadow: THREE.MeshBasicMaterial;
  public readonly highlightFrame: THREE.MeshBasicMaterial;
  public readonly highlightTint: THREE.MeshBasicMaterial;
  public readonly designSelectFrame: THREE.MeshBasicMaterial;
  public readonly designSelectTint: THREE.MeshBasicMaterial;
  public readonly messPuddle: THREE.MeshLambertMaterial;
  public readonly messHighlight: THREE.MeshLambertMaterial;
  public readonly messCrumb: THREE.MeshLambertMaterial;

  constructor() {
    // Geometries
    this.unitBox = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    this.floorTile = this.trackGeo(new THREE.BoxGeometry(1, 0.12, 1));
    this.diningPlank = this.trackGeo(new THREE.BoxGeometry(0.97, 0.12, 0.465));
    this.unitCylinder12 = this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 12));
    this.unitCylinder16 = this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 16));
    this.unitSphere = this.trackGeo(new THREE.SphereGeometry(0.5, 10, 8));
    this.unitOctahedron = this.trackGeo(new THREE.OctahedronGeometry(0.5, 0));

    const shadowPlane = new THREE.PlaneGeometry(0.88, 0.88);
    shadowPlane.rotateX(-Math.PI / 2);
    this.blobShadowPlane = this.trackGeo(shadowPlane);

    this.plateDisc = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.042, 16));
    this.plateInner = this.trackGeo(new THREE.CylinderGeometry(0.21, 0.19, 0.014, 14));
    this.cheeseWedge = this.trackGeo(createCheeseWedgeGeometry());
    this.smokeCube = this.trackGeo(new THREE.BoxGeometry(0.085, 0.085, 0.085));
    this.bubbleSphere = this.trackGeo(new THREE.SphereGeometry(0.055, 8, 6));
    const safetyRing = new THREE.TorusGeometry(0.32, 0.03, 8, 20);
    safetyRing.rotateX(Math.PI / 2);
    this.safetyRingGeo = this.trackGeo(safetyRing);

    this.highlightEdgeX = this.trackGeo(new THREE.BoxGeometry(1.02, 0.04, 0.065));
    this.highlightEdgeZ = this.trackGeo(new THREE.BoxGeometry(0.065, 0.04, 0.92));

    const fillPlane = new THREE.PlaneGeometry(0.92, 0.92);
    fillPlane.rotateX(-Math.PI / 2);
    this.highlightFill = this.trackGeo(fillPlane);

    const messDisc = new THREE.CircleGeometry(0.32, 12);
    messDisc.rotateX(-Math.PI / 2);
    this.messDiscGeo = this.trackGeo(messDisc);

    // Materials: Default Floor & Diorama Base
    this.floorLight = this.lambert(0xf5ead6);
    this.floorDark = this.lambert(0xe6d8be);
    this.diningFloorLight = this.lambert(0xd6a166);
    this.diningFloorDark = this.lambert(0xbe864c);
    this.plinthDark = this.lambert(0x423022);
    this.plinthTrim = this.lambert(0x6b4d35);

    // Materials: Dining Room Props
    this.tableClothWhite = this.lambert(0xfcf8f0);
    this.tableWood = this.lambert(0x9b6233);
    this.chairWood = this.lambert(0xb57540);
    this.chairCushion = this.lambert(0xf1e5d1);
    this.saltWhite = this.lambert(0xffffff);
    this.pepperDark = this.lambert(0x322c28);
    this.doorFrameWood = this.lambert(0x5c3a21);
    this.doorPanelWood = this.lambert(0x88542e);
    this.doormatCoir = this.lambert(0xbe8c50);
    this.doormatBorder = this.lambert(0x57371f);
    this.terracotta = this.lambert(0xc96642);
    this.terracottaRim = this.lambert(0xd97954);
    this.soilDark = this.lambert(0x3d2a1d);
    this.foliageDark = this.lambert(0x337a37);
    this.foliageMid = this.lambert(0x4ca146);
    this.foliageLight = this.lambert(0x74c65a);

    // Materials: Modular Counters & Wood
    this.cabinetCream = this.lambert(0xf2e5cf);
    this.cabinetTrim = this.lambert(0xdecbb0);
    this.woodOak = this.lambert(0xc98d52);
    this.woodDark = this.lambert(0x845329);
    this.woodLight = this.lambert(0xe2be8e);
    this.woodCrate = this.lambert(0xb97b3e);

    // Materials: Appliances & Metal
    this.applianceDark = this.lambert(0x353940);
    this.applianceTrim = this.lambert(0x555b66);
    this.panIron = this.lambert(0x222428);
    this.steel = this.lambert(0xcad3db);
    this.steelDark = this.lambert(0x7e8a96);
    this.conveyorSteel = this.lambert(0x5b6673);
    this.conveyorBelt = this.lambert(0x282b31);
    this.conveyorChevron = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffd62e,
        emissive: 0x4a3500,
      })
    );
    this.mixerWhite = this.lambert(0xf6f1e7);
    this.mixerCobalt = this.lambert(0x2563c9);
    this.mixerCobaltDark = this.lambert(0x1a4694);
    this.dishwasherBody = this.lambert(0xe7edf3);
    this.dishwasherGlass = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x1a385c,
        emissive: 0x07182b,
      })
    );
    this.dishwasherGlassActive = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x2f7eb3,
        emissive: 0x134a6e,
      })
    );
    this.dishwasherLedIdle = this.lambert(0x566473);
    this.dishwasherLedActive = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x26f5cc,
        emissive: 0x18b89a,
      })
    );
    this.safetyHobBlue = this.lambert(0x2354ab);
    this.safetyHobDark = this.lambert(0x163878);
    this.safetyHobTrim = this.lambert(0xc2d0de);
    this.safetyShieldRing = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x3ce8ff,
        emissive: 0x1494d4,
      })
    );
    this.water = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x5cc9f5,
        emissive: 0x164c66,
      })
    );
    this.bubble = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf0fbff,
        transparent: true,
        opacity: 0.78,
      })
    );
    this.dashDust = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff3dc,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
      })
    );

    // Materials: Serving Window, Trash & Accents
    this.awningRed = this.lambert(0xd94336);
    this.awningCream = this.lambert(0xfff6e5);
    this.brassGold = this.lambert(0xf2b932);
    this.trashLidRed = this.lambert(0xd94540);
    this.rackAccentBlue = this.lambert(0x5da9d6);
    this.returnAccentAmber = this.lambert(0xd99b43);

    // Materials: Booking Desk & Retro Forest-Green Rotary Telephone
    this.bookingWood = this.lambert(0x8c522b);
    this.bookingTop = this.lambert(0xb5723c);
    this.bookingPanel = this.lambert(0x6e3e1e);
    this.ledgerCover = this.lambert(0x6e2624);
    this.ledgerPage = this.lambert(0xfaf3e3);
    this.ledgerInk = this.lambert(0x5c4d3e);
    this.phoneGreen = this.lambert(0x1e6b43);
    this.phoneGreenDark = this.lambert(0x144a2e);
    this.phoneDial = this.lambert(0xf7f1df);

    // Materials: Plates
    this.plateClean = this.lambert(0xfcfaf5);
    this.plateRim = this.lambert(0xe2ddd2);
    this.plateDirty = this.lambert(0xb8aa90);
    this.plateStain = this.lambert(0x6d4f32);

    // Materials: Pot & Tomato Soup
    this.potBody = this.lambert(0x3f4754);
    this.potInner = this.lambert(0x272c34);
    this.potRim = this.lambert(0xa6b2bf);
    this.soupRaw = this.lambert(0xdf483a);
    this.soupCooked = this.lambert(0xc92c1e);
    this.soupGarnish = this.lambert(0x4bc746);
    this.soupBowl = this.lambert(0xfaf7f0);
    this.soupBowlTrim = this.lambert(0xd8d0c3);
    this.steam = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      })
    );

    // Materials: Ingredients
    this.lettuceRaw = this.lambert(0x4eb844);
    this.lettuceChopped = this.lambert(0x69d152);
    this.lettuceLight = this.lambert(0x8de673);
    this.tomatoRaw = this.lambert(0xe83b35);
    this.tomatoChopped = this.lambert(0xf25249);
    this.tomatoInner = this.lambert(0xff8e7a);
    this.tomatoStem = this.lambert(0x398733);
    this.meatRaw = this.lambert(0xd65a62);
    this.meatFat = this.lambert(0xf2b8ba);
    this.meatChopped = this.lambert(0xe06b73);
    this.meatCooked = this.lambert(0x703c22);
    this.meatGrill = this.lambert(0x3b1d0f);
    this.bunTop = this.lambert(0xe39b40);
    this.bunBottom = this.lambert(0xefc580);
    this.bunSesame = this.lambert(0xfff6db);
    this.cheeseRaw = this.lambert(0xffd23f);
    this.cheeseRind = this.lambert(0xe5a222);
    this.cheeseMelted = this.lambert(0xffbd2e);
    this.doughRaw = this.lambert(0xf5ebd2);
    this.doughFlour = this.lambert(0xfffcf3);
    this.doughCooked = this.lambert(0xdca04c);
    this.doughCrustEdge = this.lambert(0xc68434);
    this.steakCooked = this.lambert(0x7a3d20);
    this.steakEdge = this.lambert(0x592914);
    this.steakRareEdge = this.lambert(0x9c5b36);
    this.steakRareCenter = this.lambert(0xe85a68);
    this.steakRareHighlight = this.lambert(0xf5848e);
    this.steakMediumTop = this.steakCooked;
    this.steakMediumEdge = this.steakEdge;
    this.steakWellTop = this.lambert(0x3d1e12);
    this.steakWellEdge = this.lambert(0x241009);
    this.steakWellGrill = this.lambert(0x160a05);
    this.rosemaryStem = this.lambert(0x5e4934);
    this.rosemaryNeedle = this.lambert(0x2d8038);
    this.pieTin = this.lambert(0xb8c4cf);
    this.pieDoughRaw = this.lambert(0xf4e8cc);
    this.pieFillingRaw = this.lambert(0xb54842);
    this.pieCrustBaked = this.lambert(0xd99238);
    this.pieCrustEdge = this.lambert(0xb86d20);
    this.pieFillingPeek = this.lambert(0x5c2d17);
    this.butterPat = this.lambert(0xffe156);
    this.herbSpeck = this.lambert(0x3ca83c);
    this.pizzaSauce = this.lambert(0xd42c22);
    this.pizzaCheese = this.lambert(0xffca3a);
    this.pepperoni = this.lambert(0xb0211c);
    this.burnt = this.lambert(0x282320);
    this.burntCrust = this.lambert(0x3d3430);
    this.smoke = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x57504b,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );

    // Materials: Customers (6 distinct PlateUp!-style pastel jackets)
    this.customerJackets = [
      this.lambert(0x3d5a80), // 0: navy
      this.lambert(0xe09f3e), // 1: mustard
      this.lambert(0x8e5572), // 2: plum
      this.lambert(0x588157), // 3: olive
      this.lambert(0xc8553d), // 4: berry
      this.lambert(0x4a7c9b), // 5: denim
    ];
    this.customerHairs = [
      this.lambert(0x3a2618), // espresso
      this.lambert(0x6e4427), // chestnut
      this.lambert(0xd9a84e), // blonde
      this.lambert(0x8c3c2b), // auburn
      this.lambert(0x2b2d34), // charcoal
      this.lambert(0x8a6443), // light brown
    ];
    this.customerSkins = [
      this.lambert(0xf5c6a5),
      this.lambert(0xe6ad84),
      this.lambert(0xf7d5bc),
      this.lambert(0xc98b63),
    ];
    this.customerPants = this.lambert(0x3a3f4b);
    this.customerShirt = this.lambert(0xfaf5eb);

    // Materials: Chefs (6 customization colors + crown + bandana)
    this.chefCoral = this.lambert(CHEF_COLOR_HEX.coral);
    this.chefTeal = this.lambert(CHEF_COLOR_HEX.teal);
    this.chefLavender = this.lambert(CHEF_COLOR_HEX.lavender);
    this.chefGold = this.lambert(CHEF_COLOR_HEX.gold);
    this.chefForest = this.lambert(CHEF_COLOR_HEX.forest);
    this.chefRose = this.lambert(CHEF_COLOR_HEX.rose);
    this.chefApron = this.lambert(0xfaf6ee);
    this.chefSkin = this.lambert(0xf5c6a5);
    this.chefHat = this.lambert(0xffffff);
    this.chefEye = this.lambert(0x1f1a17);
    this.chefShoe = this.lambert(0x3b2e24);
    this.crownGold = this.lambert(0xffd166);
    this.crownGemRed = this.lambert(0xe63946);
    this.bandanaTrim = this.lambert(0xfff5e4);

    this.chefColorMaterials = {
      coral: this.chefCoral,
      teal: this.chefTeal,
      lavender: this.chefLavender,
      gold: this.chefGold,
      forest: this.chefForest,
      rose: this.chefRose,
    };

    // Blob Shadow, Target Highlight & Design Mode Selection Highlight
    const shadowTex = createBlobShadowTexture();
    this.trackedTextures.push(shadowTex);
    this.blobShadow = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );

    this.highlightFrame = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffeb85,
        transparent: true,
        opacity: 0.95,
      })
    );
    this.highlightTint = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff8d6,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      })
    );

    this.designSelectFrame = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.96,
      })
    );
    this.designSelectTint = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );

    // Floor Mess Puddle & Crumbs
    this.messPuddle = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x7b4b24,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    this.messHighlight = this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xb07a44,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    this.messCrumb = this.lambert(0xc89b62);

    // 4 Modular Counter Style Palettes
    this.counterPalettes = {
      oak: {
        cabinet: this.cabinetCream,
        trim: this.cabinetTrim,
        top: this.woodOak,
      },
      walnut: {
        cabinet: this.lambert(0xe5d5ba),
        trim: this.lambert(0xcbb695),
        top: this.lambert(0x6e4527),
      },
      marble: {
        cabinet: this.lambert(0xe3e7ec),
        trim: this.lambert(0xcbd2da),
        top: this.lambert(0xf6f8fa),
      },
      mint: {
        cabinet: this.lambert(0xbde3d1),
        trim: this.lambert(0x9bcab4),
        top: this.lambert(0xe8cfa4),
      },
    };

    // 5 Warm PlateUp! Level Floor & Awning Themes
    this.themePalettes = {
      bistro: {
        floorLight: this.floorLight,
        floorDark: this.floorDark,
        awningPrimary: this.awningRed,
        awningSecondary: this.awningCream,
        plinthTrim: this.plinthTrim,
        backdropHex: 0x2b2118,
      },
      terracotta: {
        floorLight: this.lambert(0xf7ebd9),
        floorDark: this.lambert(0xd9926c),
        awningPrimary: this.lambert(0xc85730),
        awningSecondary: this.awningCream,
        plinthTrim: this.lambert(0x7c462e),
        backdropHex: 0x2e1f17,
      },
      diner: {
        floorLight: this.lambert(0xf7f0e6),
        floorDark: this.lambert(0xc25b58),
        awningPrimary: this.lambert(0xa62b2d),
        awningSecondary: this.awningCream,
        plinthTrim: this.lambert(0x703431),
        backdropHex: 0x291a1a,
      },
      sage: {
        floorLight: this.lambert(0xf5f0e2),
        floorDark: this.lambert(0xb5c9aa),
        awningPrimary: this.lambert(0x528258),
        awningSecondary: this.awningCream,
        plinthTrim: this.lambert(0x4e6648),
        backdropHex: 0x1e261e,
      },
      royal: {
        floorLight: this.lambert(0xf6efe0),
        floorDark: this.lambert(0x506485),
        awningPrimary: this.lambert(0x2d416e),
        awningSecondary: this.brassGold,
        plinthTrim: this.lambert(0xa6823a),
        backdropHex: 0x1b202c,
      },
    };
  }

  public getThemePalette(theme: FloorTheme): ThemePalette {
    return this.themePalettes[theme] ?? this.themePalettes.bistro;
  }

  public getCounterPalette(style: CounterStyle): CounterPalette {
    return this.counterPalettes[style] ?? this.counterPalettes.oak;
  }

  public getChefColorMaterial(color: ChefColorId): THREE.MeshLambertMaterial {
    return this.chefColorMaterials[color] ?? this.chefCoral;
  }

  public getCustomerJacketMaterial(colorIndex: number): THREE.MeshLambertMaterial {
    const idx = Math.abs(Math.floor(colorIndex)) % this.customerJackets.length;
    return this.customerJackets[idx];
  }

  public getCustomerHairMaterial(colorIndex: number): THREE.MeshLambertMaterial {
    const idx = Math.abs(Math.floor(colorIndex)) % this.customerHairs.length;
    return this.customerHairs[idx];
  }

  public getCustomerSkinMaterial(colorIndex: number): THREE.MeshLambertMaterial {
    const idx = Math.abs(Math.floor(colorIndex)) % this.customerSkins.length;
    return this.customerSkins[idx];
  }

  public createDynamicBurnerMaterial(): THREE.MeshLambertMaterial {
    return this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x2b2222,
        emissive: 0x000000,
      })
    );
  }

  public releaseDynamicMaterial(mat: THREE.Material): void {
    const idx = this.trackedMaterials.indexOf(mat);
    if (idx !== -1) {
      this.trackedMaterials.splice(idx, 1);
    }
    mat.dispose();
  }

  private lambert(hex: number): THREE.MeshLambertMaterial {
    return this.trackMat(new THREE.MeshLambertMaterial({ color: hex }));
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.trackedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.trackedMaterials.push(mat);
    return mat;
  }

  public dispose(): void {
    for (const geo of this.trackedGeometries) {
      geo.dispose();
    }
    for (const mat of this.trackedMaterials) {
      mat.dispose();
    }
    for (const tex of this.trackedTextures) {
      tex.dispose();
    }
    this.trackedGeometries.length = 0;
    this.trackedMaterials.length = 0;
    this.trackedTextures.length = 0;
  }
}
