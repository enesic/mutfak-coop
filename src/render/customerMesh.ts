import * as THREE from 'three';
import type { CustomerState } from '../types/game';
import type { RenderAssets } from './materialPool';

export class CustomerVisual {
  public readonly root: THREE.Group;
  public readonly colorIndex: number;

  private readonly shadow: THREE.Mesh;
  private readonly facingGroup: THREE.Group;
  private readonly bodyRig: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly leftFoot: THREE.Mesh;
  private readonly rightFoot: THREE.Mesh;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;

  private currentRotY = 0;
  private hasInitialized = false;
  private walkPhase = 0;
  private eatPhase = 0;

  constructor(colorIndex: number, assets: RenderAssets) {
    this.colorIndex = colorIndex;
    this.root = new THREE.Group();

    // Soft translucent circular blob shadow flat on the floor
    this.shadow = new THREE.Mesh(assets.blobShadowPlane, assets.blobShadow);
    this.shadow.position.y = 0.015;
    this.root.add(this.shadow);

    this.facingGroup = new THREE.Group();
    this.root.add(this.facingGroup);

    this.bodyRig = new THREE.Group();
    this.facingGroup.add(this.bodyRig);

    const jacketMat = assets.getCustomerJacketMaterial(colorIndex);
    const hairMat = assets.getCustomerHairMaterial(colorIndex);
    const skinMat = assets.getCustomerSkinMaterial(colorIndex);

    // Feet / Shoes
    this.leftFoot = new THREE.Mesh(assets.unitBox, assets.chefShoe);
    this.leftFoot.scale.set(0.13, 0.095, 0.19);
    this.leftFoot.position.set(-0.1, 0.055, 0.02);
    this.facingGroup.add(this.leftFoot);

    this.rightFoot = new THREE.Mesh(assets.unitBox, assets.chefShoe);
    this.rightFoot.scale.set(0.13, 0.095, 0.19);
    this.rightFoot.position.set(0.1, 0.055, 0.02);
    this.facingGroup.add(this.rightFoot);

    // Lower hips / trousers
    const pants = new THREE.Mesh(assets.unitBox, assets.customerPants);
    pants.scale.set(0.38, 0.14, 0.28);
    pants.position.y = 0.16;
    this.bodyRig.add(pants);

    // Pastel Jacket Torso
    const torso = new THREE.Mesh(assets.unitBox, jacketMat);
    torso.scale.set(0.42, 0.36, 0.3);
    torso.position.y = 0.38;
    this.bodyRig.add(torso);

    // Crisp inner shirt front & subtle collar trim
    const shirtFront = new THREE.Mesh(assets.unitBox, assets.customerShirt);
    shirtFront.scale.set(0.14, 0.31, 0.03);
    shirtFront.position.set(0, 0.39, 0.145);
    this.bodyRig.add(shirtFront);

    const collar = new THREE.Mesh(assets.unitCylinder12, assets.customerShirt);
    collar.scale.set(0.22, 0.045, 0.22);
    collar.position.y = 0.565;
    this.bodyRig.add(collar);

    // Head Pivot (allows cheerful rhythmic nodding while eating)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.58, 0);
    this.bodyRig.add(this.headGroup);

    const head = new THREE.Mesh(assets.unitBox, skinMat);
    head.scale.set(0.35, 0.32, 0.33);
    head.position.y = 0.17;
    this.headGroup.add(head);

    // Cute Dark Eyes facing +Z
    const leftEye = new THREE.Mesh(assets.unitBox, assets.chefEye);
    leftEye.scale.set(0.05, 0.064, 0.025);
    leftEye.position.set(-0.078, 0.18, 0.166);
    this.headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(assets.unitBox, assets.chefEye);
    rightEye.scale.set(0.05, 0.064, 0.025);
    rightEye.position.set(0.078, 0.18, 0.166);
    this.headGroup.add(rightEye);

    // Cozy Hair Cap (crown + back + front fringe)
    const hairTop = new THREE.Mesh(assets.unitBox, hairMat);
    hairTop.scale.set(0.38, 0.115, 0.365);
    hairTop.position.set(0, 0.315, -0.008);
    this.headGroup.add(hairTop);

    const hairBack = new THREE.Mesh(assets.unitBox, hairMat);
    hairBack.scale.set(0.375, 0.23, 0.085);
    hairBack.position.set(0, 0.205, -0.148);
    this.headGroup.add(hairBack);

    const hairFringe = new THREE.Mesh(assets.unitBox, hairMat);
    hairFringe.scale.set(0.365, 0.068, 0.065);
    hairFringe.position.set(0, 0.285, 0.145);
    this.headGroup.add(hairFringe);

    // Left & Right Arms pivoting at shoulders
    this.leftArmPivot = this.createArm(-0.255, jacketMat, skinMat, assets);
    this.rightArmPivot = this.createArm(0.255, jacketMat, skinMat, assets);
    this.bodyRig.add(this.leftArmPivot);
    this.bodyRig.add(this.rightArmPivot);
  }

  private createArm(
    shoulderX: number,
    jacketMat: THREE.MeshLambertMaterial,
    skinMat: THREE.MeshLambertMaterial,
    assets: RenderAssets
  ): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(shoulderX, 0.49, 0.01);

    const sleeve = new THREE.Mesh(assets.unitBox, jacketMat);
    sleeve.scale.set(0.105, 0.2, 0.115);
    sleeve.position.y = -0.085;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(assets.unitBox, skinMat);
    hand.scale.set(0.092, 0.092, 0.092);
    hand.position.y = -0.205;
    pivot.add(hand);

    return pivot;
  }

  public sync(customer: CustomerState, dt: number, elapsedTime: number): void {
    const dx = customer.x - this.root.position.x;
    const dz = customer.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    // Smooth 60 FPS exponential position & rotation lerp (snap on first frame or teleport)
    if (!this.hasInitialized || dt <= 0 || dist >= 2.5) {
      this.root.position.set(customer.x, 0, customer.z);
    } else {
      const alpha = 1 - Math.exp(-18 * dt);
      this.root.position.x += dx * alpha;
      this.root.position.z += dz * alpha;
    }

    if (!this.hasInitialized || dt <= 0) {
      this.currentRotY = customer.rotY;
      this.hasInitialized = true;
    } else {
      const delta =
        ((customer.rotY - this.currentRotY + Math.PI * 3) % (Math.PI * 2)) -
        Math.PI;
      const rotAlpha = 1 - Math.exp(-16 * dt);
      this.currentRotY += delta * rotAlpha;
    }
    this.facingGroup.rotation.y = this.currentRotY;

    const settle = Math.min(1, 14 * Math.max(dt, 0.016));

    if (customer.phase === 'entering' || customer.phase === 'leaving') {
      // Walking waddle & foot swing
      this.walkPhase += dt * 12.5;
      const stride = Math.sin(this.walkPhase);
      const bounce = Math.abs(stride);

      this.bodyRig.position.y += (bounce * 0.06 - this.bodyRig.position.y) * settle;
      this.bodyRig.rotation.z += (stride * 0.065 - this.bodyRig.rotation.z) * settle;

      this.leftFoot.position.z = 0.02 + stride * 0.09;
      this.rightFoot.position.z = 0.02 - stride * 0.09;
      this.leftFoot.position.y = 0.055 + Math.max(0, stride) * 0.03;
      this.rightFoot.position.y = 0.055 + Math.max(0, -stride) * 0.03;

      const armSwing = stride * 0.55;
      this.leftArmPivot.rotation.x += (-armSwing - this.leftArmPivot.rotation.x) * settle;
      this.rightArmPivot.rotation.x += (armSwing - this.rightArmPivot.rotation.x) * settle;
      this.leftArmPivot.rotation.z += (0.08 - this.leftArmPivot.rotation.z) * settle;
      this.rightArmPivot.rotation.z += (-0.08 - this.rightArmPivot.rotation.z) * settle;

      this.headGroup.rotation.x += (0 - this.headGroup.rotation.x) * settle;
      this.headGroup.rotation.y += (0 - this.headGroup.rotation.y) * settle;
      this.headGroup.rotation.z += (0 - this.headGroup.rotation.z) * settle;
      this.shadow.scale.setScalar(0.95);
    } else if (customer.phase === 'seated_ordering') {
      // Seated on north chair, curiously tilting head side-to-side while waiting for a chef to take their order
      const breath = Math.sin(elapsedTime * 2.8 + this.colorIndex * 1.4);
      const targetY = -0.14 + breath * 0.015;

      this.bodyRig.position.y += (targetY - this.bodyRig.position.y) * settle;
      this.bodyRig.rotation.z += (0 - this.bodyRig.rotation.z) * settle;

      // Feet tucked forward on the chair
      this.leftFoot.position.z += (0.14 - this.leftFoot.position.z) * settle;
      this.rightFoot.position.z += (0.14 - this.rightFoot.position.z) * settle;
      this.leftFoot.position.y += (0.08 - this.leftFoot.position.y) * settle;
      this.rightFoot.position.y += (0.08 - this.rightFoot.position.y) * settle;

      // Left arm relaxed on table, right arm slightly poised to catch the chef's attention
      const wave = Math.sin(elapsedTime * 3.1 + this.colorIndex * 1.9);
      this.leftArmPivot.rotation.x +=
        (-0.66 + breath * 0.03 - this.leftArmPivot.rotation.x) * settle;
      this.rightArmPivot.rotation.x +=
        (-0.92 + wave * 0.08 - this.rightArmPivot.rotation.x) * settle;
      this.leftArmPivot.rotation.z += (-0.12 - this.leftArmPivot.rotation.z) * settle;
      this.rightArmPivot.rotation.z += (0.2 - this.rightArmPivot.rotation.z) * settle;

      // Subtle curious side-to-side head tilt & gentle look-around
      const tiltZ = Math.sin(elapsedTime * 2.1 + this.colorIndex * 1.7) * 0.14;
      const lookY = Math.sin(elapsedTime * 1.35 + this.colorIndex * 2.2) * 0.18;
      this.headGroup.rotation.x += (0.04 + breath * 0.025 - this.headGroup.rotation.x) * settle;
      this.headGroup.rotation.y += (lookY - this.headGroup.rotation.y) * settle;
      this.headGroup.rotation.z += (tiltZ - this.headGroup.rotation.z) * settle;
      this.shadow.scale.setScalar(0.75);
    } else if (customer.phase === 'seated_waiting') {
      // Seated lower posture tucked onto chair + subtle idle breathing bob
      const breath = Math.sin(elapsedTime * 2.6 + this.colorIndex * 1.3);
      const targetY = -0.14 + breath * 0.015;

      this.bodyRig.position.y += (targetY - this.bodyRig.position.y) * settle;
      this.bodyRig.rotation.z += (0 - this.bodyRig.rotation.z) * settle;

      // Feet tucked slightly forward in seated stance
      this.leftFoot.position.z += (0.14 - this.leftFoot.position.z) * settle;
      this.rightFoot.position.z += (0.14 - this.rightFoot.position.z) * settle;
      this.leftFoot.position.y += (0.08 - this.leftFoot.position.y) * settle;
      this.rightFoot.position.y += (0.08 - this.rightFoot.position.y) * settle;

      // Relaxed arms resting near table edge
      this.leftArmPivot.rotation.x +=
        (-0.68 + breath * 0.04 - this.leftArmPivot.rotation.x) * settle;
      this.rightArmPivot.rotation.x +=
        (-0.68 - breath * 0.04 - this.rightArmPivot.rotation.x) * settle;
      this.leftArmPivot.rotation.z += (-0.12 - this.leftArmPivot.rotation.z) * settle;
      this.rightArmPivot.rotation.z += (0.12 - this.rightArmPivot.rotation.z) * settle;

      // Subtle curious head motion while waiting for order
      const lookY = Math.sin(elapsedTime * 1.15 + this.colorIndex * 2.1) * 0.11;
      this.headGroup.rotation.x += (0.05 + breath * 0.03 - this.headGroup.rotation.x) * settle;
      this.headGroup.rotation.y += (lookY - this.headGroup.rotation.y) * settle;
      this.headGroup.rotation.z += (0 - this.headGroup.rotation.z) * settle;
      this.shadow.scale.setScalar(0.75);
    } else {
      // 'eating': cheerful rhythmic head-bobbing + arm movement eating from plate
      this.eatPhase += dt * 9.5;
      const chew = Math.sin(this.eatPhase);
      const scoop = Math.max(0, chew);
      const counterScoop = Math.max(0, -chew);

      const targetY = -0.14 + Math.abs(chew) * 0.022;
      this.bodyRig.position.y += (targetY - this.bodyRig.position.y) * settle;
      this.bodyRig.rotation.z +=
        (Math.sin(this.eatPhase * 0.5) * 0.045 - this.bodyRig.rotation.z) * settle;

      // Feet tucked forward on chair
      this.leftFoot.position.z += (0.14 - this.leftFoot.position.z) * settle;
      this.rightFoot.position.z += (0.14 - this.rightFoot.position.z) * settle;
      this.leftFoot.position.y += (0.08 - this.leftFoot.position.y) * settle;
      this.rightFoot.position.y += (0.08 - this.rightFoot.position.y) * settle;

      // Right hand scoops up toward mouth while left hand steadies plate
      this.rightArmPivot.rotation.x +=
        (-1.12 - scoop * 0.52 - this.rightArmPivot.rotation.x) * settle;
      this.leftArmPivot.rotation.x +=
        (-0.92 - counterScoop * 0.24 - this.leftArmPivot.rotation.x) * settle;
      this.leftArmPivot.rotation.z += (-0.2 - this.leftArmPivot.rotation.z) * settle;
      this.rightArmPivot.rotation.z += (0.22 - this.rightArmPivot.rotation.z) * settle;

      // Cheerful rhythmic head bobbing down toward plate & up
      this.headGroup.rotation.x +=
        (0.15 + chew * 0.18 - this.headGroup.rotation.x) * settle;
      this.headGroup.rotation.y += (0 - this.headGroup.rotation.y) * settle;
      this.headGroup.rotation.z += (0 - this.headGroup.rotation.z) * settle;
      this.shadow.scale.setScalar(0.75);
    }
  }
}
