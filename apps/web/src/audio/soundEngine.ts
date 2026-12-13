class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDraw(): void {
    this.playTone(520, 920, 0.09, 'triangle', 0.08);
  }

  playSummon(): void {
    // Trống đồng + chiêng vàng
    this.playTone(130, 62, 0.45, 'triangle', 0.22);
    this.playTone(440, 440, 0.35, 'sine', 0.09, 0.04);
    this.playTone(660, 660, 0.35, 'sine', 0.07, 0.09);
  }

  playSpell(): void {
    this.playTone(523, 784, 0.18, 'sine', 0.1);
    this.playTone(784, 1046, 0.22, 'sine', 0.08, 0.08);
  }

  playTrap(): void {
    this.playTone(880, 220, 0.22, 'sawtooth', 0.11);
    this.playTone(180, 95, 0.25, 'square', 0.08, 0.05);
  }

  playAttack(): void {
    this.playTone(720, 140, 0.18, 'sawtooth', 0.14);
  }

  playDamage(): void {
    this.playTone(150, 42, 0.3, 'sawtooth', 0.2);
  }

  playHeal(): void {
    this.playTone(523, 523, 0.14, 'sine', 0.09, 0);
    this.playTone(659, 659, 0.14, 'sine', 0.09, 0.07);
    this.playTone(784, 784, 0.24, 'sine', 0.1, 0.14);
  }

  playVictory(): void {
    [523, 659, 784, 1046].forEach((f, idx) => {
      this.playTone(f, f, 0.28, 'triangle', 0.12, idx * 0.1);
    });
  }

  playDefeat(): void {
    [392, 349, 311, 261].forEach((f, idx) => {
      this.playTone(f, f * 0.96, 0.32, 'sawtooth', 0.09, idx * 0.14);
    });
  }
}

export const soundEngine = new SoundEngine();
