export type SoundKind = 'dig' | 'sweep' | 'flag' | 'question' | 'unflag' | 'revive' | 'won' | 'lost';

class SoundEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;
  private volume = 0.18;
  private lastMove = -Infinity;
  private voices = new Set<AudioScheduledSourceNode>();

  constructor() {
    try {
      this.enabled = localStorage.getItem('mines.sound.enabled') !== 'false';
      const stored = localStorage.getItem('mines.sound.volume');
      if (stored !== null && Number.isFinite(Number(stored))) {
        this.volume = Math.max(0, Math.min(1, Number(stored)));
      }
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', () => this.unlock(), { capture: true, passive: true });
      document.addEventListener('keydown', () => this.unlock(), { capture: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.stop();
          this.context?.suspend().catch(() => {});
        }
      });
    }
  }

  get isEnabled() {
    return this.enabled;
  }

  get currentVolume() {
    return this.volume;
  }

  private persist() {
    try {
      localStorage.setItem('mines.sound.enabled', String(this.enabled));
      localStorage.setItem('mines.sound.volume', String(this.volume));
    } catch {
      // ignore
    }
  }

  private updateGain() {
    if (this.master && this.context) {
      this.master.gain.cancelScheduledValues(this.context.currentTime);
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.context.currentTime, 0.01);
    }
  }

  unlock() {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx || !this.enabled || document.hidden) return;
    try {
      if (!this.context) {
        this.context = new AudioCtx({ latencyHint: 'interactive' });
        this.master = this.context.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === 'suspended') {
        this.context.resume().catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  stop() {
    for (const source of this.voices) {
      try {
        source.stop();
      } catch {
        // ignore
      }
    }
    this.voices.clear();
  }

  setEnabled(value: boolean) {
    this.enabled = value;
    if (!value) this.stop();
    else this.unlock();
    this.updateGain();
    this.persist();
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(1, value));
    this.updateGain();
    if (!this.volume) this.stop();
    this.persist();
  }

  private track(source: AudioScheduledSourceNode, nodes: AudioNode[], end: number) {
    if (this.voices.size >= 24) {
      const first = this.voices.values().next().value;
      if (first) {
        try { first.stop(); } catch { /* ignore */ }
      }
    }
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
      nodes.forEach((n) => n.disconnect());
    };
    source.stop(end);
  }

  private tone(start: number, freq: number, dur: number, level = 0.35, wave: OscillatorType = 'sine', endFreq = freq) {
    if (!this.context || !this.master) return;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    this.track(osc, [gain], start + dur + 0.02);
  }

  private softImpact(start: number) {
    if (!this.context || !this.master) return;
    const dur = 0.3;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();
    const buffer = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * dur), this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
    }
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.5, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    this.track(source, [filter, gain], start + dur);
  }

  play(kind: SoundKind) {
    if (!this.enabled || this.volume === 0 || document.hidden || !this.context || this.context.state !== 'running') {
      return;
    }
    const now = this.context.currentTime + 0.006;
    if (['dig', 'sweep', 'flag', 'question', 'unflag'].includes(kind)) {
      if (now - this.lastMove < 0.065) return;
      this.lastMove = now;
    }
    try {
      if (kind === 'dig') this.tone(now, 560, 0.075, 0.32, 'sine', 390);
      else if (kind === 'sweep') [520, 660, 830].forEach((n, i) => this.tone(now + i * 0.045, n, 0.12, 0.22));
      else if (kind === 'flag') {
        this.tone(now, 660, 0.09, 0.28, 'triangle');
        this.tone(now + 0.045, 880, 0.11, 0.2);
      } else if (kind === 'question') {
        this.tone(now, 520, 0.08, 0.24, 'sine', 680);
      } else if (kind === 'unflag') this.tone(now, 520, 0.09, 0.26, 'sine', 340);
      else if (kind === 'revive') {
        this.tone(now, 240, 0.14, 0.34, 'triangle', 170);
        this.tone(now + 0.11, 440, 0.13, 0.26, 'sine', 587);
        this.tone(now + 0.22, 587, 0.18, 0.24, 'sine', 660);
      } else if (kind === 'lost') {
        this.stop();
        this.softImpact(now);
        this.tone(now, 145, 0.34, 0.36, 'triangle', 55);
      } else if (kind === 'won') {
        this.stop();
        [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.tone(now + i * 0.11, n, 0.28, 0.25));
      }
    } catch {
      // ignore
    }
  }
}

export const gameSound = new SoundEngine();
