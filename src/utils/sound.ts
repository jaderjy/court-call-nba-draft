// Lightweight Web Audio API sound effects (zero external MP3 assets required).

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = false;

export function isSoundMuted() {
  return muted;
}

export function setSoundMuted(next: boolean) {
  muted = next;
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function noiseBurst(duration: number, filterType: BiquadFilterType, freq: number, q: number, volume: number, endFreq?: number, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + duration);
  }
  filter.Q.setValueAtTime(q, now);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.014, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
  src.stop(now + duration + 0.03);
}

function tone(freq: number, duration: number, type: OscillatorType = 'triangle', volume = 0.08, endFreq?: number, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export type ShotSwishTier = 'common' | 'solid' | 'deep-cut' | 'mythic';

export const sfx = {
  bid() {
    tone(520, 0.09, 'triangle', 0.08, 760);
    tone(780, 0.07, 'sine', 0.05, 880, 0.05);
  },
  tick(urgent = false) {
    tone(urgent ? 880 : 620, 0.05, 'square', urgent ? 0.05 : 0.025);
  },
  shotRelease() {
    noiseBurst(0.07, 'bandpass', 650, 0.9, 0.025, 1150);
  },
  shotTick(secLeft = 5) {
    const urgency = Math.max(0, Math.min(1, (6 - secLeft) / 5));
    tone(980 + urgency * 180, 0.032, 'triangle', 0.024 + urgency * 0.012, 760);
    // Subtle heartbeat thump tightening as clock drops 5 -> 1
    tone(78 + urgency * 10, 0.085, 'sine', 0.028 + urgency * 0.024, 52);
  },
  rimBounce(soft = false) {
    if (soft) {
      noiseBurst(0.06, 'bandpass', 520, 3.8, 0.045, 360);
      tone(290, 0.065, 'triangle', 0.045, 210);
      return;
    }
    noiseBurst(0.095, 'bandpass', 440, 3.2, 0.075, 250);
    tone(210, 0.095, 'triangle', 0.075, 125);
  },
  swish(tier: ShotSwishTier = 'solid') {
    if (tier === 'common') {
      noiseBurst(0.15, 'bandpass', 2400, 1.0, 0.048, 1100);
      return;
    }
    if (tier === 'solid') {
      noiseBurst(0.19, 'bandpass', 3000, 1.2, 0.068, 1250);
      return;
    }
    if (tier === 'deep-cut') {
      noiseBurst(0.22, 'bandpass', 3500, 1.35, 0.085, 1350);
      noiseBurst(0.13, 'highpass', 4200, 0.7, 0.038, 2200, 0.03);
      return;
    }
    // mythic: deep nylon whip + warm D5/A5/D6 harmonic shimmer
    noiseBurst(0.28, 'bandpass', 3900, 1.4, 0.1, 1350);
    noiseBurst(0.15, 'highpass', 4400, 0.8, 0.045, 2200, 0.035);
    tone(587.33, 0.3, 'sine', 0.042, undefined, 0.05);
    tone(880, 0.36, 'sine', 0.034, undefined, 0.1);
    tone(1174.66, 0.42, 'sine', 0.022, undefined, 0.16);
  },
  rimClank() {
    this.rimBounce(false);
  },
  crowdHush() {
    noiseBurst(0.38, 'lowpass', 420, 0.8, 0.018, 260);
  },
  crowdPop(tier: 'deep-cut' | 'mythic') {
    if (tier === 'deep-cut') {
      noiseBurst(0.45, 'bandpass', 550, 0.7, 0.036, 1300);
      return;
    }
    noiseBurst(0.65, 'bandpass', 580, 0.65, 0.052, 1450);
  },
  rarityTick(frac: number) {
    const f = Math.max(0, Math.min(1, frac));
    tone(340 + f * 540, 0.028, 'triangle', 0.022);
  },
  tierCross(tier: 'solid' | 'deep-cut' | 'mythic') {
    if (tier === 'solid') {
      tone(520, 0.06, 'triangle', 0.03, 620);
      return;
    }
    if (tier === 'deep-cut') {
      tone(140, 0.16, 'sine', 0.048, 70);
      tone(659.25, 0.18, 'triangle', 0.046, 783.99);
      return;
    }
    // mythic
    tone(95, 0.24, 'sine', 0.055, 55);
    tone(587.33, 0.44, 'sine', 0.048);
    tone(880, 0.44, 'sine', 0.038, undefined, 0.03);
    tone(1174.66, 0.44, 'sine', 0.028, undefined, 0.06);
  },
  buzzer() {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(380, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.02);
    gain.gain.setValueAtTime(0.055, now + 0.26);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    filter.connect(gain);
    gain.connect(ctx.destination);
    for (const freq of [110, 113]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  },
  gavel() {
    tone(190, 0.16, 'triangle', 0.18, 52);
    tone(120, 0.22, 'sine', 0.14, 42, 0.02);
    tone(660, 0.18, 'triangle', 0.05, 990, 0.12);
  },
  flip() {
    tone(320, 0.14, 'sine', 0.07, 680);
    tone(580, 0.16, 'triangle', 0.07, 940, 0.09);
  },
  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      tone(n, 0.28, 'triangle', 0.08, undefined, i * 0.1);
    });
  },
  wheelTick() {
    tone(420, 0.03, 'triangle', 0.04, 300);
  },
  yourTurn() {
    // Starts after the bid sound that usually hands over the turn.
    tone(659.25, 0.16, 'sine', 0.06, undefined, 0.16);
    tone(987.77, 0.26, 'sine', 0.05, undefined, 0.28);
  },
  pass() {
    tone(280, 0.1, 'sine', 0.045, 200);
  },
};
