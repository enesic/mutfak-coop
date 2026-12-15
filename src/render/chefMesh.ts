import * as THREE from 'three';
import type {
  ChefColorId,
  ChefCustomization,
  ChefHatStyle,
  PlayerState,
} from '../types/game';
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

  private readonly coloredMeshes: THREE.Mesh[] = [];
  private readonly toqueGroup: THREE.Group;
  private readonly bandanaGroup: THREE.Group;
  private readonly crownGroup: THREE.Group;
  private readonly dashDustGroup: THREE.Group;
  private readonly dashDustPuffs: THREE.Mesh[] = [];

  private currentColor: ChefColorId;
  private currentHat: ChefHatStyle;
  private carriedKey = 'none';
  private carriedVisual: ItemVisual | null = null;
  private currentRotY = 0;
  private hasInitialized = false;
  private walkPhase = 0;
  private workPhase = 0;
  private dashDustTimer = 0;

  constructor(
    colorIndex: 0 | 1,
    assets: RenderAssets,
    initialCustomization?: ChefCustomization
  ) {
    this.colorIndex = colorIndex;
    this.assets = assets;
    this.currentColor =
      initialCustomization?.color ?? (colorIndex === 0 ? 'coral' : 'teal');
    this.currentHat = initialCustomization?.hat ?? 'toque';

    this.root = new THREE.Group();

    // Soft translucent blob shadow flat on the floor
    const shadow = new THREE.Mesh(assets.blobShadowPlane, assets.blobShadow);
    shadow.position.y = 0.015;
    this.root.add(shadow);

    this.facingGroup = new THREE.Group();
    this.root.add(this.facingGroup);

    this.bodyRig = new THREE.Group();
    this.facingGroup.add(this.bodyRig);

    const outfitMat = assets.getChefColorMaterial(this.currentColor);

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
    this.coloredMeshes.push(torso);

    // White Apron (front skirt + waist strap)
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

    // 3 Low-Poly Hat Styles (pre-built, toggled in-place via .visible)
    this.toqueGroup = this.buildToqueHat(outfitMat);
    this.bandanaGroup = this.buildBandanaHat(outfitMat);
    this.crownGroup = this.buildCrownHat();
    this.bodyRig.add(this.toqueGroup);
    this.bodyRig.add(this.bandanaGroup);
    this.bodyRig.add(this.crownGroup);
    this.updateHatVisibility();

    // Left & Right Arms (pivoting at shoulders)
    this.leftArmPivot = this.createArm(-0.27, outfitMat);
    this.rightArmPivot = this.createArm(0.27, outfitMat);
    this.bodyRig.add(this.leftArmPivot);
    this.bodyRig.add(this.rightArmPivot);

    // Carried item anchor in front of hands
    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 0.48, 0.42);
    this.bodyRig.add(this.carryAnchor);

    // 3 pooled tiny cream dust-puff spheres trailing behind chef's feet when dashing
    this.dashDustGroup = new THREE.Group();
    this.dashDustGroup.visible = false;
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(assets.bubbleSphere, assets.dashDust);
      this.dashDustGroup.add(puff);
      this.dashDustPuffs.push(puff);
    }
    this.facingGroup.add(this.dashDustGroup);
  }

  private buildToqueHat(outfitMat: THREE.MeshLambertMaterial): THREE.Group {
    const g = new THREE.Group();

    const hatRibbon = new THREE.Mesh(this.assets.unitCylinder16, outfitMat);
    hatRibbon.scale.set(0.395, 0.055, 0.395);
    hatRibbon.position.y = 0.945;
    g.add(hatRibbon);
    this.coloredMeshes.push(hatRibbon);

    const hatBand = new THREE.Mesh(
      this.assets.unitCylinder16,
      this.assets.chefHat
    );
    hatBand.scale.set(0.38, 0.12, 0.38);
    hatBand.position.y = 1.01;
    g.add(hatBand);

    const hatCenter = new THREE.Mesh(this.assets.unitSphere, this.assets.chefHat);
    hatCenter.scale.set(0.34, 0.24, 0.34);
    hatCenter.position.set(0, 1.13, 0);
    g.add(hatCenter);

    const puffPositions: [number, number, number][] = [
      [-0.1, 1.1, 0.06],
      [0.1, 1.1, 0.06],
      [-0.08, 1.1, -0.08],
      [0.08, 1.1, -0.08],
    ];
    for (const [px, py, pz] of puffPositions) {
      const puff = new THREE.Mesh(this.assets.unitSphere, this.assets.chefHat);
      puff.scale.set(0.22, 0.2, 0.22);
      puff.position.set(px, py, pz);
      g.add(puff);
    }

    return g;
  }

  private buildBandanaHat(outfitMat: THREE.MeshLambertMaterial): THREE.Group {
    const g = new THREE.Group();

    // Snug colored bandana wrap hugging the crown of the head
    const cap = new THREE.Mesh(this.assets.unitBox, outfitMat);
    cap.scale.set(0.4, 0.13, 0.39);
    cap.position.set(0, 0.9, 0);
    g.add(cap);
    this.coloredMeshes.push(cap);

    // Subtle cream brow stripe along the front edge
    const browTrim = new THREE.Mesh(
      this.assets.unitBox,
      this.assets.bandanaTrim
    );
    browTrim.scale.set(0.41, 0.032, 0.4);
    browTrim.position.set(0, 0.855, 0);
    g.add(browTrim);

    // Bandana knot at the back (-Z)
    const knot = new THREE.Mesh(this.assets.unitSphere, outfitMat);
    knot.scale.set(0.11, 0.1, 0.1);
    knot.position.set(0, 0.87, -0.21);
    g.add(knot);
    this.coloredMeshes.push(knot);

    // Two playful angled tie tails behind the knot
    const leftTail = new THREE.Mesh(this.assets.unitBox, outfitMat);
    leftTail.scale.set(0.065, 0.17, 0.035);
    leftTail.position.set(-0.06, 0.8, -0.25);
    leftTail.rotation.set(0.32, 0.15, -0.38);
    g.add(leftTail);
    this.coloredMeshes.push(leftTail);

    const rightTail = new THREE.Mesh(this.assets.unitBox, outfitMat);
    rightTail.scale.set(0.065, 0.17, 0.035);
    rightTail.position.set(0.06, 0.8, -0.25);
    rightTail.rotation.set(0.32, -0.15, 0.38);
    g.add(rightTail);
    this.coloredMeshes.push(rightTail);

    return g;
  }

  private buildCrownHat(): THREE.Group {
    const g = new THREE.Group();

    // Golden crown base ring
    const ring = new THREE.Mesh(
      this.assets.unitCylinder16,
      this.assets.crownGold
    );
    ring.scale.set(0.35, 0.1, 0.35);
    ring.position.y = 0.965;
    g.add(ring);

    // 4 pointed golden peaks + red ruby gems (N, S, E, W)
    const peaks: [number, number, number][] = [
      [0, 0.155, 0],
      [0, -0.155, Math.PI],
      [0.155, 0, Math.PI * 0.5],
      [-0.155, 0, -Math.PI * 0.5],
    ];
    for (const [px, pz, ry] of peaks) {
      const peakHolder = new THREE.Group();
      peakHolder.position.set(px, 1.02, pz);
      peakHolder.rotation.y = ry;

      const spike = new THREE.Mesh(this.assets.unitBox, this.assets.crownGold);
      spike.scale.set(0.115, 0.115, 0.048);
      spike.rotation.z = Math.PI * 0.25;
      peakHolder.add(spike);

      const gem = new THREE.Mesh(this.assets.unitBox, this.assets.crownGemRed);
      gem.scale.set(0.048, 0.048, 0.03);
      gem.position.set(0, -0.055, 0.028);
      peakHolder.add(gem);

      g.add(peakHolder);
    }

    return g;
  }

  private updateHatVisibility(): void {
    this.toqueGroup.visible = this.currentHat === 'toque';
    this.bandanaGroup.visible = this.currentHat === 'bandana';
    this.crownGroup.visible = this.currentHat === 'crown';
  }

  public applyCustomization(custom: ChefCustomization): void {
    if (custom.color !== this.currentColor) {
      this.currentColor = custom.color;
      const mat = this.assets.getChefColorMaterial(custom.color);
      for (const mesh of this.coloredMeshes) {
        mesh.material = mat;
      }
    }
    if (custom.hat !== this.currentHat) {
      this.currentHat = custom.hat;
      this.updateHatVisibility();
    }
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
    this.coloredMeshes.push(sleeve);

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

    // Dash sprint pose & pooled cream dust-puff trail behind feet
    const isDashing = (player.dashTimer ?? 0) > 0;
    if (isDashing) {
      this.bodyRig.rotation.x = 0.28;
      this.dashDustTimer = 0.14;
    } else {
      const leanSettle = dt > 0 ? Math.min(1, 16 * dt) : 1;
      this.bodyRig.rotation.x += (0 - this.bodyRig.rotation.x) * leanSettle;
      if (this.dashDustTimer > 0) {
        this.dashDustTimer = Math.max(0, this.dashDustTimer - Math.max(0, dt));
      }
    }

    if (this.dashDustTimer > 0) {
      this.dashDustGroup.visible = true;
      const fade = isDashing ? 1 : Math.min(1, this.dashDustTimer / 0.14);
      const count = this.dashDustPuffs.length;
      for (let i = 0; i < count; i++) {
        const puff = this.dashDustPuffs[i];
        const phase = (elapsedTime * 5.2 + i / count) % 1;
        const spreadX = (i - 1) * 0.11 + Math.sin(elapsedTime * 16 + i * 2.1) * 0.03;
        puff.position.set(
          spreadX,
          0.08 + phase * 0.18,
          -0.16 - phase * 0.56
        );
        const s = (Math.sin(phase * Math.PI) * 1.75 + 0.25) * fade;
        puff.scale.setScalar(s);
      }
    } else {
      this.dashDustGroup.visible = false;
    }

    // Walking bob & waddle animation
    if (player.isMoving || isDashing) {
      this.walkPhase += dt * (isDashing ? 23 : 13.5);
      const stride = Math.sin(this.walkPhase);
      const bounce = Math.abs(stride);
      this.bodyRig.position.y = bounce * (isDashing ? 0.085 : 0.065);
      this.bodyRig.rotation.z = stride * 0.065;
      this.leftFoot.position.z = 0.02 + stride * (isDashing ? 0.12 : 0.09);
      this.rightFoot.position.z = 0.02 - stride * (isDashing ? 0.12 : 0.09);
      this.leftFoot.position.y = 0.06 + Math.max(0, stride) * 0.035;
      this.rightFoot.position.y = 0.06 + Math.max(0, -stride) * 0.035;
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
