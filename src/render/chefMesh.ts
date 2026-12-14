import * as THREE from 'three';
import type { PlayerState } from '../types/game';
import {
  createItemVisual,
  getItemVisualKey,
  updateSmokePuffs,
  type ItemVisual,
} from './itemMesh';
import type { RenderAssets } from './materialPool';

export class ChefVisual {
  public readonly root: THREE.Group;
  public readonly colorIndex: 0 | 1;
  private readonly facingGroup: THREE.Group;
  private readonly bodyRig: THREE.Group;
  private readonly leftFoot: THREE.Mesh;
  private readonly rightFoot: THREE.Mesh;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly carryAnchor: THREE.Group;
  private readonly assets: RenderAssets;

  private carriedKey = 'none';
  private carriedVisual: ItemVisual | null = null;
  private currentRotY = 0;
  private hasInitialized = false;
  private walkPhase = 0;
  private workPhase = 0;

  constructor(colorIndex: 0 | 1, assets: RenderAssets) {
    this.colorIndex = colorIndex;
    this.assets = assets;
    this.root = new THREE.Group();

    // Soft translucent blob shadow flat on the floor
    const shadow = new THREE.Mesh(assets.blobShadowPlane, assets.blobShadow);
    shadow.position.y = 0.015;
    this.root.add(shadow);

    this.facingGroup = new THREE.Group();
    this.root.add(this.facingGroup);

    this.bodyRig = new THREE.Group();
    this.facingGroup.add(this.bodyRig);

    const outfitMat = colorIndex === 0 ? assets.chefCoral : assets.chefTeal;

    // Feet / Shoes
    this.leftFoot = new THREE.Mesh(assets.unitBox, assets.chefShoe);
    this.leftFoot.scale.set(0.14, 0.1, 0.2);
    this.leftFoot.position.set(-0.11, 0.06, 0.02);
    this.facingGroup.add(this.leftFoot);

    this.rightFoot = new THREE.Mesh(assets.unitBox, assets.chefShoe);
    this.rightFoot.scale.set(0.14, 0.1, 0.2);
    this.rightFoot.position.set(0.11, 0.06, 0.02);
    this.facingGroup.add(this.rightFoot);

    // Blocky Chef Torso
    const torso = new THREE.Mesh(assets.unitBox, outfitMat);
    torso.scale.set(0.44, 0.44, 0.32);
    torso.position.y = 0.34;
    this.bodyRig.add(torso);

    // White Apron (front skirt + chest bib + waist strap)
    const apronFront = new THREE.Mesh(assets.unitBox, assets.chefApron);
    apronFront.scale.set(0.36, 0.38, 0.035);
    apronFront.position.set(0, 0.32, 0.165);
    this.bodyRig.add(apronFront);

    const apronWaist = new THREE.Mesh(assets.unitBox, assets.chefApron);
    apronWaist.scale.set(0.46, 0.06, 0.34);
    apronWaist.position.set(0, 0.34, 0);
    this.bodyRig.add(apronWaist);

    // Neck collar
    const collar = new THREE.Mesh(assets.unitCylinder12, assets.chefApron);
    collar.scale.set(0.24, 0.05, 0.24);
    collar.position.y = 0.57;
    this.bodyRig.add(collar);

    // Cute Blocky Head
    const head = new THREE.Mesh(assets.unitBox, assets.chefSkin);
    head.scale.set(0.37, 0.34, 0.35);
    head.position.y = 0.76;
    this.bodyRig.add(head);

    // Expressive Eyes facing +Z
    const leftEye = new THREE.Mesh(assets.unitBox, assets.chefEye);
    leftEye.scale.set(0.052, 0.068, 0.025);
    leftEye.position.set(-0.082, 0.775, 0.178);
    this.bodyRig.add(leftEye);

    const rightEye = new THREE.Mesh(assets.unitBox, assets.chefEye);
    rightEye.scale.set(0.052, 0.068, 0.025);
    rightEye.position.set(0.082, 0.775, 0.178);
    this.bodyRig.add(rightEye);

    // Puffy White Chef Hat (Toque) with colored ribbon band for crisp P1/P2 top-down identity
    const hatRibbon = new THREE.Mesh(assets.unitCylinder16, outfitMat);
    hatRibbon.scale.set(0.395, 0.055, 0.395);
    hatRibbon.position.y = 0.945;
    this.bodyRig.add(hatRibbon);

    const hatBand = new THREE.Mesh(assets.unitCylinder16, assets.chefHat);
    hatBand.scale.set(0.38, 0.12, 0.38);
    hatBand.position.y = 1.01;
    this.bodyRig.add(hatBand);

    const hatCenter = new THREE.Mesh(assets.unitSphere, assets.chefHat);
    hatCenter.scale.set(0.34, 0.24, 0.34);
    hatCenter.position.set(0, 1.13, 0);
    this.bodyRig.add(hatCenter);

    const puffPositions: [number, number, number][] = [
      [-0.1, 1.1, 0.06],
      [0.1, 1.1, 0.06],
      [-0.08, 1.1, -0.08],
      [0.08, 1.1, -0.08],
    ];
    for (const [px, py, pz] of puffPositions) {
      const puff = new THREE.Mesh(assets.unitSphere, assets.chefHat);
      puff.scale.set(0.22, 0.2, 0.22);
      puff.position.set(px, py, pz);
      this.bodyRig.add(puff);
    }

    // Left & Right Arms (pivoting at shoulders)
    this.leftArmPivot = this.createArm(-0.27, outfitMat);
    this.rightArmPivot = this.createArm(0.27, outfitMat);
    this.bodyRig.add(this.leftArmPivot);
    this.bodyRig.add(this.rightArmPivot);

    // Carried item anchor in front of hands
    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 0.48, 0.42);
    this.bodyRig.add(this.carryAnchor);
  }

  private createArm(
    shoulderX: number,
    sleeveMat: THREE.MeshLambertMaterial
  ): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(shoulderX, 0.48, 0.02);

    const sleeve = new THREE.Mesh(this.assets.unitBox, sleeveMat);
    sleeve.scale.set(0.11, 0.22, 0.12);
    sleeve.position.y = -0.09;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(this.assets.unitBox, this.assets.chefSkin);
    hand.scale.set(0.1, 0.1, 0.1);
    hand.position.y = -0.22;
    pivot.add(hand);

    return pivot;
  }

  public sync(player: PlayerState, dt: number, elapsedTime: number): void {
    const dx = player.x - this.root.position.x;
    const dz = player.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    // Smooth exponential interpolation for 18 Hz Co-op snapshots; snap on init/teleport
    if (!this.hasInitialized || dt <= 0 || dist >= 2.5) {
      this.root.position.set(player.x, 0, player.z);
    } else {
      const alpha = 1 - Math.exp(-22 * dt);
      this.root.position.x += dx * alpha;
      this.root.position.z += dz * alpha;
    }

    if (!this.hasInitialized || dt <= 0) {
      this.currentRotY = player.rotY;
      this.hasInitialized = true;
    } else {
      const delta =
        ((player.rotY - this.currentRotY + Math.PI * 3) % (Math.PI * 2)) -
        Math.PI;
      const rotAlpha = 1 - Math.exp(-20 * dt);
      this.currentRotY += delta * rotAlpha;
    }
    this.facingGroup.rotation.y = this.currentRotY;

    // Walking bob & waddle animation
    if (player.isMoving) {
      this.walkPhase += dt * 13.5;
      const stride = Math.sin(this.walkPhase);
      const bounce = Math.abs(stride);
      this.bodyRig.position.y = bounce * 0.065;
      this.bodyRig.rotation.z = stride * 0.065;
      this.leftFoot.position.z = 0.02 + stride * 0.09;
      this.rightFoot.position.z = 0.02 - stride * 0.09;
      this.leftFoot.position.y = 0.06 + Math.max(0, stride) * 0.03;
      this.rightFoot.position.y = 0.06 + Math.max(0, -stride) * 0.03;
    } else {
      const settle = Math.min(1, 14 * dt);
      this.bodyRig.position.y += (0 - this.bodyRig.position.y) * settle;
      this.bodyRig.rotation.z += (0 - this.bodyRig.rotation.z) * settle;
      this.leftFoot.position.z += (0.02 - this.leftFoot.position.z) * settle;
      this.rightFoot.position.z += (0.02 - this.rightFoot.position.z) * settle;
      this.leftFoot.position.y += (0.06 - this.leftFoot.position.y) * settle;
      this.rightFoot.position.y += (0.06 - this.rightFoot.position.y) * settle;
    }

    // Arm animation (working vs carrying vs walking vs idle)
    if (player.isWorking) {
      this.workPhase += dt * 18;
      const chop = Math.sin(this.workPhase);
      this.leftArmPivot.rotation.x = -1.1 + chop * 0.25;
      this.rightArmPivot.rotation.x = -1.1 - chop * 0.35;
      this.leftArmPivot.rotation.z = -0.15;
      this.rightArmPivot.rotation.z = 0.15;
    } else if (player.carrying) {
      const carryBob = player.isMoving ? Math.sin(this.walkPhase * 2) * 0.04 : 0;
      this.leftArmPivot.rotation.x = -1.18 + carryBob;
      this.rightArmPivot.rotation.x = -1.18 + carryBob;
      this.leftArmPivot.rotation.z = -0.22;
      this.rightArmPivot.rotation.z = 0.22;
    } else if (player.isMoving) {
      const swing = Math.sin(this.walkPhase) * 0.55;
      this.leftArmPivot.rotation.x = -swing;
      this.rightArmPivot.rotation.x = swing;
      this.leftArmPivot.rotation.z = 0.08;
      this.rightArmPivot.rotation.z = -0.08;
    } else {
      const settle = Math.min(1, 12 * dt);
      this.leftArmPivot.rotation.x += (0 - this.leftArmPivot.rotation.x) * settle;
      this.rightArmPivot.rotation.x += (0 - this.rightArmPivot.rotation.x) * settle;
      this.leftArmPivot.rotation.z += (0.08 - this.leftArmPivot.rotation.z) * settle;
      this.rightArmPivot.rotation.z += (-0.08 - this.rightArmPivot.rotation.z) * settle;
    }

    // Sync carried item only when item key changes
    const nextKey = getItemVisualKey(player.carrying);
    if (nextKey !== this.carriedKey) {
      this.carriedKey = nextKey;
      if (this.carriedVisual) {
        this.carryAnchor.remove(this.carriedVisual.group);
        this.carriedVisual = null;
      }
      if (player.carrying) {
        this.carriedVisual = createItemVisual(player.carrying, this.assets);
        this.carryAnchor.add(this.carriedVisual.group);
      }
    }

    if (this.carriedVisual && this.carriedVisual.smokePuffs.length > 0) {
      updateSmokePuffs(this.carriedVisual.smokePuffs, elapsedTime, 0.14);
    }
  }
}
