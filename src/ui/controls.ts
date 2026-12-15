import type { ActionContext, PlayerInput } from '../types/game';
import { ACTION_LABELS, ICONS, getActionIcon } from './icons';

const DEADZONE = 0.12;

export class InputController {
  private root: HTMLElement;
  private joyBase: HTMLDivElement;
  private joyKnob: HTMLDivElement;
  private actionBtn: HTMLButtonElement;
  private iconEl: HTMLDivElement;
  private labelEl: HTMLDivElement;
  private dashBtn: HTMLButtonElement;
  private dashCdFill: HTMLDivElement;

  private joyPointer: number | null = null;
  private joyCx = 0;
  private joyCy = 0;
  private joyRadius = 50;
  private touchX = 0;
  private touchZ = 0;

  private actionPointer: number | null = null;
  private touchHeld = false;
  private pressedFlag = false;

  private dashPointer: number | null = null;
  private dashPressedFlag = false;
  private keyDashHeld = false;
  private lastDashCdPct = -1;

  private keys = new Set<string>();
  private keyActionHeld = false;
  private ctx: ActionContext = 'NONE';

  constructor(controlsRoot: HTMLElement) {
    this.root = controlsRoot;
    this.root.classList.add('controls-root');
    this.root.innerHTML = `
      <div class="joy-zone"><div class="joy-base"><div class="joy-knob"></div></div></div>
      <div class="action-zone">
        <button type="button" class="dash-btn" aria-label="Hızlan"><div class="dash-cd-fill"></div><div class="dash-icon">${ICONS.dash}</div><div class="dash-label">HIZ</div></button>
        <button type="button" class="action-btn is-none" aria-label="Eylem"><div class="action-icon"></div><div class="action-label"></div></button>
      </div>`;
    this.joyBase = this.root.querySelector('.joy-base') as HTMLDivElement;
    this.joyKnob = this.root.querySelector('.joy-knob') as HTMLDivElement;
    this.actionBtn = this.root.querySelector('.action-btn') as HTMLButtonElement;
    this.iconEl = this.root.querySelector('.action-icon') as HTMLDivElement;
    this.labelEl = this.root.querySelector('.action-label') as HTMLDivElement;
    this.dashBtn = this.root.querySelector('.dash-btn') as HTMLButtonElement;
    this.dashCdFill = this.root.querySelector('.dash-cd-fill') as HTMLDivElement;
    this.setActionContext('NONE');

    this.joyBase.addEventListener('pointerdown', this.onJoyDown);
    window.addEventListener('pointermove', this.onJoyMove);
    window.addEventListener('pointerup', this.onJoyUp);
    window.addEventListener('pointercancel', this.onJoyUp);

    this.actionBtn.addEventListener('pointerdown', this.onActDown);
    window.addEventListener('pointerup', this.onActUp);
    window.addEventListener('pointercancel', this.onActUp);
    this.actionBtn.addEventListener('contextmenu', this.prevent);
    this.joyBase.addEventListener('contextmenu', this.prevent);

    this.dashBtn.addEventListener('pointerdown', this.onDashDown);
    window.addEventListener('pointerup', this.onDashUp);
    window.addEventListener('pointercancel', this.onDashUp);
    this.dashBtn.addEventListener('contextmenu', this.prevent);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private prevent = (e: Event): void => e.preventDefault();

  private onJoyDown = (e: PointerEvent): void => {
    if (this.joyPointer !== null) return;
    e.preventDefault();
    this.joyPointer = e.pointerId;
    const r = this.joyBase.getBoundingClientRect();
    this.joyCx = r.left + r.width / 2;
    this.joyCy = r.top + r.height / 2;
    this.joyRadius = r.width / 2;
    this.joyBase.classList.add('active');
    this.updateJoy(e.clientX, e.clientY);
  };

  private onJoyMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.joyPointer) return;
    this.updateJoy(e.clientX, e.clientY);
  };

  private onJoyUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.joyPointer) return;
    this.joyPointer = null;
    this.touchX = 0;
    this.touchZ = 0;
    this.joyKnob.style.transform = 'translate(-50%, -50%)';
    this.joyBase.classList.remove('active');
  };

  private updateJoy(px: number, py: number): void {
    let dx = (px - this.joyCx) / this.joyRadius;
    let dy = (py - this.joyCy) / this.joyRadius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    const m = Math.min(len, 1);
    const k = this.joyRadius * 0.6;
    this.joyKnob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
    if (m < DEADZONE) {
      this.touchX = 0;
      this.touchZ = 0;
    } else {
      this.touchX = dx;
      this.touchZ = dy;
    }
  }

  private onActDown = (e: PointerEvent): void => {
    if (this.actionPointer !== null) return;
    e.preventDefault();
    this.actionPointer = e.pointerId;
    this.touchHeld = true;
    this.pressedFlag = true;
    this.actionBtn.classList.add('pressed');
  };

  private onActUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.actionPointer) return;
    this.actionPointer = null;
    this.touchHeld = false;
    this.actionBtn.classList.remove('pressed');
  };

  private onDashDown = (e: PointerEvent): void => {
    if (this.dashPointer !== null) return;
    e.preventDefault();
    this.dashPointer = e.pointerId;
    this.dashPressedFlag = true;
    this.dashBtn.classList.add('pressed');
  };

  private onDashUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.dashPointer) return;
    this.dashPointer = null;
    if (!this.keyDashHeld) this.dashBtn.classList.remove('pressed');
  };

  private static isActionKey(k: string): boolean {
    return k === ' ' || k === 'e' || k === 'enter';
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      if (!this.keyDashHeld) {
        this.keyDashHeld = true;
        this.dashPressedFlag = true;
        this.dashBtn.classList.add('pressed');
      }
      return;
    }
    const k = e.key.toLowerCase();
    if (InputController.isActionKey(k)) {
      e.preventDefault();
      if (!this.keyActionHeld) {
        this.keyActionHeld = true;
        this.pressedFlag = true;
        this.actionBtn.classList.add('pressed');
      }
      return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
      this.keys.add(k);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.keyDashHeld = false;
      if (this.dashPointer === null) this.dashBtn.classList.remove('pressed');
      return;
    }
    const k = e.key.toLowerCase();
    if (InputController.isActionKey(k)) {
      this.keyActionHeld = false;
      if (!this.touchHeld) this.actionBtn.classList.remove('pressed');
    } else {
      this.keys.delete(k);
    }
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.keyActionHeld = false;
    this.keyDashHeld = false;
    this.dashBtn.classList.remove('pressed');
  };

  setDashCooldown(cooldown: number, maxCooldown = 1.6): void {
    const ratio = cooldown > 0.01 ? Math.max(0, Math.min(1, cooldown / Math.max(0.01, maxCooldown))) : 0;
    const pct = Math.round(ratio * 100);
    if (pct === this.lastDashCdPct) return;
    this.lastDashCdPct = pct;
    this.dashBtn.classList.toggle('on-cooldown', pct > 0);
    this.dashCdFill.style.height = `${pct}%`;
  }

  setActionContext(ctx: ActionContext): void {
    this.ctx = ctx;
    this.iconEl.innerHTML = getActionIcon(ctx);
    this.labelEl.textContent = ACTION_LABELS[ctx];
    this.actionBtn.classList.toggle('is-none', ctx === 'NONE');
    this.actionBtn.dataset.ctx = ctx;
  }

  getActionContext(): ActionContext {
    return this.ctx;
  }

  pollInput(): PlayerInput {
    let mx = this.touchX;
    let mz = this.touchZ;
    if (this.joyPointer === null) {
      const kx = (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
      const kz = (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0) - (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0);
      if (kx !== 0 || kz !== 0) {
        const l = Math.hypot(kx, kz);
        mx = kx / l;
        mz = kz / l;
      }
    }
    const input: PlayerInput = {
      moveX: mx,
      moveZ: mz,
      actionPressed: this.pressedFlag,
      actionHeld: this.touchHeld || this.keyActionHeld,
      dashPressed: this.dashPressedFlag,
    };
    this.pressedFlag = false;
    this.dashPressedFlag = false;
    return input;
  }

  setVisible(visible: boolean): void {
    this.root.style.display = visible ? '' : 'none';
    if (!visible) {
      this.touchX = 0;
      this.touchZ = 0;
      this.touchHeld = false;
      this.dashPointer = null;
      this.dashPressedFlag = false;
      this.dashBtn.classList.remove('pressed');
    }
  }

  dispose(): void {
    window.removeEventListener('pointermove', this.onJoyMove);
    window.removeEventListener('pointerup', this.onJoyUp);
    window.removeEventListener('pointercancel', this.onJoyUp);
    window.removeEventListener('pointerup', this.onActUp);
    window.removeEventListener('pointercancel', this.onActUp);
    window.removeEventListener('pointerup', this.onDashUp);
    window.removeEventListener('pointercancel', this.onDashUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.root.innerHTML = '';
    this.root.classList.remove('controls-root');
  }
}
