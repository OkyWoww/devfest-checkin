let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, startOffset: number, duration: number, type: OscillatorType, volume = 0.14) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playFeedbackSound(kind: 'success' | 'duplicate' | 'error', muted = false): void {
  if (muted) return;
  try {
    if (kind === 'success') {
      playTone(523.25, 0, 0.11, 'sine', 0.16); // C5
      playTone(783.99, 0.09, 0.18, 'sine', 0.16); // G5
    } else if (kind === 'duplicate') {
      playTone(440, 0, 0.12, 'triangle', 0.18); // A4
      playTone(440, 0.15, 0.14, 'triangle', 0.18); // A4 double warning
    } else {
      playTone(185, 0, 0.24, 'sawtooth', 0.1); // low buzz
    }
  } catch {
    // ignore Web Audio errors on restricted devices
  }
}
