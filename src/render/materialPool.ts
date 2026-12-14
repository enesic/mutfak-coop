import * as THREE from 'three';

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

export class RenderAssets {
  private readonly trackedGeometries: THREE.BufferGeometry[] = [];
  private readonly trackedMaterials: THREE.Material[] = [];
  private readonly trackedTextures: THREE.Texture[] = [];

  // Shared Geometries
  public readonly unitBox: THREE.BoxGeometry;
  public readonly floorTile: THREE.BoxGeometry;
  public readonly unitCylinder12: THREE.CylinderGeometry;
  public readonly unitCylinder16: THREE.CylinderGeometry;
  public readonly unitSphere: THREE.SphereGeometry;
  public readonly blobShadowPlane: THREE.PlaneGeometry;
  public readonly plateDisc: THREE.CylinderGeometry;
  public readonly plateInner: THREE.CylinderGeometry;
  public readonly smokeCube: THREE.BoxGeometry;
  public readonly bubbleSphere: THREE.SphereGeometry;
  public readonly highlightEdgeX: THREE.BoxGeometry;
  public readonly highlightEdgeZ: THREE.BoxGeometry;
  public readonly highlightFill: THREE.PlaneGeometry;

  // Shared Materials
  public readonly floorLight: THREE.MeshLambertMaterial;
  public readonly floorDark: THREE.MeshLambertMaterial;
  public readonly plinthDark: THREE.MeshLambertMaterial;
  public readonly plinthTrim: THREE.MeshLambertMaterial;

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
  public readonly water: THREE.MeshLambertMaterial;
  public readonly bubble: THREE.MeshBasicMaterial;

  public readonly awningRed: THREE.MeshLambertMaterial;
  public readonly awningCream: THREE.MeshLambertMaterial;
  public readonly brassGold: THREE.MeshLambertMaterial;
  public readonly trashLidRed: THREE.MeshLambertMaterial;
  public readonly rackAccentBlue: THREE.MeshLambertMaterial;
  public readonly returnAccentAmber: THREE.MeshLambertMaterial;

  public readonly plateClean: THREE.MeshLambertMaterial;
  public readonly plateRim: THREE.MeshLambertMaterial;
  public readonly plateDirty: THREE.MeshLambertMaterial;
  public readonly plateStain: THREE.MeshLambertMaterial;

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
  public readonly burnt: THREE.MeshLambertMaterial;
  public readonly burntCrust: THREE.MeshLambertMaterial;
  public readonly smoke: THREE.MeshBasicMaterial;

  public readonly chefCoral: THREE.MeshLambertMaterial;
  public readonly chefTeal: THREE.MeshLambertMaterial;
  public readonly chefApron: THREE.MeshLambertMaterial;
  public readonly chefSkin: THREE.MeshLambertMaterial;
  public readonly chefHat: THREE.MeshLambertMaterial;
  public readonly chefEye: THREE.MeshLambertMaterial;
  public readonly chefShoe: THREE.MeshLambertMaterial;

  public readonly blobShadow: THREE.MeshBasicMaterial;
  public readonly highlightFrame: THREE.MeshBasicMaterial;
  public readonly highlightTint: THREE.MeshBasicMaterial;

  constructor() {
    // Geometries
    this.unitBox = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    this.floorTile = this.trackGeo(new THREE.BoxGeometry(1, 0.12, 1));
    this.unitCylinder12 = this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 12));
    this.unitCylinder16 = this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 16));
    this.unitSphere = this.trackGeo(new THREE.SphereGeometry(0.5, 10, 8));

    const shadowPlane = new THREE.PlaneGeometry(0.88, 0.88);
    shadowPlane.rotateX(-Math.PI / 2);
    this.blobShadowPlane = this.trackGeo(shadowPlane);

    this.plateDisc = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.042, 16));
    this.plateInner = this.trackGeo(new THREE.CylinderGeometry(0.21, 0.19, 0.014, 14));
    this.smokeCube = this.trackGeo(new THREE.BoxGeometry(0.085, 0.085, 0.085));
    this.bubbleSphere = this.trackGeo(new THREE.SphereGeometry(0.055, 8, 6));

    this.highlightEdgeX = this.trackGeo(new THREE.BoxGeometry(1.02, 0.04, 0.065));
    this.highlightEdgeZ = this.trackGeo(new THREE.BoxGeometry(0.065, 0.04, 0.92));

    const fillPlane = new THREE.PlaneGeometry(0.92, 0.92);
    fillPlane.rotateX(-Math.PI / 2);
    this.highlightFill = this.trackGeo(fillPlane);

    // Materials: Floor & Diorama Base
    this.floorLight = this.lambert(0xf5ead6);
    this.floorDark = this.lambert(0xe6d8be);
    this.plinthDark = this.lambert(0x423022);
    this.plinthTrim = this.lambert(0x6b4d35);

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

    // Materials: Serving Window, Trash & Accents
    this.awningRed = this.lambert(0xd94336);
    this.awningCream = this.lambert(0xfff6e5);
    this.brassGold = this.lambert(0xf2b932);
    this.trashLidRed = this.lambert(0xd94540);
    this.rackAccentBlue = this.lambert(0x5da9d6);
    this.returnAccentAmber = this.lambert(0xd99b43);

    // Materials: Plates
    this.plateClean = this.lambert(0xfcfaf5);
    this.plateRim = this.lambert(0xe2ddd2);
    this.plateDirty = this.lambert(0xb8aa90);
    this.plateStain = this.lambert(0x6d4f32);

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

    // Materials: Chefs
    this.chefCoral = this.lambert(0xff6b5b);
    this.chefTeal = this.lambert(0x2ec4b6);
    this.chefApron = this.lambert(0xfaf6ee);
    this.chefSkin = this.lambert(0xf5c6a5);
    this.chefHat = this.lambert(0xffffff);
    this.chefEye = this.lambert(0x1f1a17);
    this.chefShoe = this.lambert(0x3b2e24);

    // Blob Shadow & Target Highlight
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
  }

  public createDynamicBurnerMaterial(): THREE.MeshLambertMaterial {
    return this.trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x2b2222,
        emissive: 0x000000,
      })
    );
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
