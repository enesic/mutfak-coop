import type { SfxType } from '../types/game';

interface Tone {
  freq: number;
  to?: number;
  start?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  filter?: number;
}

type AudioCtor = typeof AudioContext;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled: boolean;
  private noiseBuf: AudioBuffer | null = null;
  private lastPlayed = new Map<SfxType, number>();

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  unlock(): void {
    if (!this.ctx) {
      const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private tone(t: Tone): void {
    if (!this.ctx || !this.master) return;
    const c = this.ctx;
    const t0 = c.currentTime + (t.start ?? 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = t.type ?? 'sine';
    osc.frequency.setValueAtTime(t.freq, t0);
    if (t.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, t.to), t0 + t.dur);
    const v = t.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + t.dur);
    let node: AudioNode = osc;
    if (t.filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = t.filter;
      osc.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + t.dur + 0.02);
  }

  private noise(
    start: number,
    dur: number,
    vol: number,
    freq: number,
    type: BiquadFilterType = 'bandpass',
    toFreq?: number,
  ): void {
    if (!this.ctx || !this.master) return;
    const c = this.ctx;
    if (!this.noiseBuf) {
      const len = c.sampleRate;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    const t0 = c.currentTime + start;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (toFreq !== undefined) {
      f.frequency.exponentialRampToValueAtTime(Math.max(1, toFreq), t0 + dur);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(type: SfxType): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    const last = this.lastPlayed.get(type) ?? 0;
    if (now - last < 45) return;
    this.lastPlayed.set(type, now);
    switch (type) {
      case 'pickup':
        this.tone({ freq: 380, to: 760, dur: 0.09, vol: 0.25 });
        break;
      case 'drop':
        this.tone({ freq: 190, to: 90, dur: 0.1, vol: 0.35, type: 'triangle' });
        break;
      case 'chop':
        this.noise(0, 0.06, 0.5, 1800);
        this.tone({ freq: 220, to: 110, dur: 0.06, vol: 0.25, type: 'square', filter: 900 });
        break;
      case 'cook_done':
        this.tone({ freq: 880, dur: 0.5, vol: 0.22 });
        this.tone({ freq: 1320, dur: 0.4, vol: 0.12, start: 0.02 });
        break;
      case 'burn_warn':
        this.tone({ freq: 1000, dur: 0.1, vol: 0.2, type: 'square', filter: 2500 });
        this.tone({ freq: 1000, dur: 0.1, vol: 0.2, type: 'square', filter: 2500, start: 0.16 });
        break;
      case 'burn':
        this.noise(0, 0.5, 0.45, 900, 'lowpass');
        this.tone({ freq: 90, to: 50, dur: 0.4, vol: 0.3, type: 'sawtooth', filter: 400 });
        break;
      case 'wash_done':
        this.tone({ freq: 500, to: 1100, dur: 0.12, vol: 0.2 });
        this.tone({ freq: 700, to: 1500, dur: 0.12, vol: 0.18, start: 0.09 });
        break;
      case 'serve_ok':
        this.tone({ freq: 784, dur: 0.18, vol: 0.25, type: 'triangle' });
        this.tone({ freq: 988, dur: 0.18, vol: 0.25, type: 'triangle', start: 0.1 });
        this.tone({ freq: 1319, dur: 0.4, vol: 0.28, type: 'triangle', start: 0.2 });
        break;
      case 'serve_wrong':
        this.tone({ freq: 300, to: 220, dur: 0.25, vol: 0.25, type: 'triangle', filter: 1200 });
        break;
      case 'order_expired':
        this.tone({ freq: 520, to: 180, dur: 0.45, vol: 0.28, type: 'sawtooth', filter: 1400 });
        break;
      case 'shift_end':
        [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: i === 3 ? 0.6 : 0.16, vol: 0.28, type: 'triangle', start: i * 0.15 }));
        break;
      case 'dash':
        this.noise(0, 0.15, 0.42, 700, 'bandpass', 2600);
        this.tone({ freq: 260, to: 760, dur: 0.11, vol: 0.22, type: 'triangle', filter: 1800 });
        break;
    }
  }
}
