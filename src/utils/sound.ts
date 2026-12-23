// Lightweight Web Audio API sound effects (zero external MP3 assets required).

let audioCtx: AudioContext | null = null;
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

export const sfx = {
  bid() {
    tone(520, 0.09, 'triangle', 0.08, 760);
    tone(780, 0.07, 'sine', 0.05, 880, 0.05);
  },
  tick(urgent = false) {
    tone(urgent ? 880 : 620, 0.05, 'square', urgent ? 0.05 : 0.025);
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
  pass() {
    tone(280, 0.1, 'sine', 0.045, 200);
  },
};
