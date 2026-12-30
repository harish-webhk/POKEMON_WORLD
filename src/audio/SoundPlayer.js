/**
 * Organic Web Audio API synthesizer & filtered noise player with ±4% micro
 * pitch-randomization, warm low-pass filtering on every voice, and polyphony
 * limiting so layered sounds stay crisp, musical, and never harsh or robotic.
 */

const MAX_ACTIVE_VOICES = 10;

let sharedNoiseBuffer = null;
let activeVoices = [];

function humanize(val, spread = 0.04) {
  return val * (1 + (Math.random() * 2 - 1) * spread);
}

function getOrCreateNoiseBuffer(ctx) {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Warm pink-tilted noise instead of harsh raw white static
  let b0 = 0;
  let b1 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.996 * b0 + white * 0.032;
    b1 = 0.96 * b1 + white * 0.048;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + white * 0.48) * 0.85));
  }
  sharedNoiseBuffer = buffer;
  return buffer;
}

function pruneFinishedVoices(now) {
  activeVoices = activeVoices.filter((v) => v.endsAt > now);
}

export function playSoundDefinition(ctx, destinationNode, def, volumeScale = 0.6) {
  if (!ctx || !destinationNode || !def || !Array.isArray(def.layers) || volumeScale <= 0) {
    return false;
  }

  const now = ctx.currentTime;
  pruneFinishedVoices(now);

  // Polyphony guard: allow Priority 1 to bypass/preempt Priority 3, drop overflow low-priority sounds
  if (activeVoices.length >= MAX_ACTIVE_VOICES) {
    if ((def.priority || 3) >= 3) {
      return false;
    }
    const lowIdx = activeVoices.findIndex((v) => v.priority >= 3);
    if (lowIdx >= 0) {
      activeVoices.splice(lowIdx, 1);
    }
  }

  let maxEnd = now + 0.05;

  for (const layer of def.layers) {
    const start = now + Number(layer.delay || 0);
    const dur = Math.max(0.025, Number(layer.dur || 0.09));
    const end = start + dur;
    if (end > maxEnd) maxEnd = end;
    const peakGain = Math.max(0.001, Math.min(0.55, Number(layer.gain || 0.2) * volumeScale));

    try {
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(peakGain, start + Math.min(0.016, dur * 0.35));
      gainNode.gain.exponentialRampToValueAtTime(0.0001, end);
      gainNode.connect(destinationNode);

      if (layer.kind === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = getOrCreateNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = layer.filterType || 'bandpass';
        filter.frequency.setValueAtTime(Math.max(80, humanize(Number(layer.freq || 1400), 0.05)), start);
        if (layer.q) filter.Q.setValueAtTime(Number(layer.q), start);
        src.connect(filter);
        filter.connect(gainNode);
        src.start(start);
        src.stop(end + 0.025);
      } else {
        const osc = ctx.createOscillator();
        // Soften raw square/sawtooth edges into warm filtered tones
        const rawWave = layer.type || 'triangle';
        osc.type = rawWave === 'square' ? 'triangle' : rawWave;
        osc.frequency.setValueAtTime(
          Math.max(30, humanize(Number(layer.freq || 440), 0.04)),
          start
        );
        if (layer.endFreq) {
          osc.frequency.exponentialRampToValueAtTime(
            Math.max(26, humanize(Number(layer.endFreq), 0.04)),
            end
          );
        }

        // Warm low-pass per voice so nothing sounds like a raw 8-bit beep
        const warmLp = ctx.createBiquadFilter();
        warmLp.type = 'lowpass';
        warmLp.frequency.setValueAtTime(
          humanize(rawWave === 'sawtooth' || rawWave === 'square' ? 1600 : 3200, 0.06),
          start
        );

        osc.connect(warmLp);
        warmLp.connect(gainNode);
        osc.start(start);
        osc.stop(end + 0.025);
      }
    } catch {
      // Never let Web Audio failures interrupt gameplay
    }
  }

  activeVoices.push({ priority: def.priority || 3, endsAt: maxEnd });
  return true;
}

export function resetActiveVoiceCount() {
  activeVoices = [];
}
