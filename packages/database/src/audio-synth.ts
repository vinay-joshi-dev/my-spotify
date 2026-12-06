/**
 * Pure TypeScript procedural stereo WAV synthesizer for original royalty-free
 * seeded audio tracks and podcast episodes.
 */

export interface SynthTrackSpec {
  durationSec: number;
  bpm: number;
  rootMidi: number;
  scaleIntervals: number[];
  mood: 'chill' | 'energetic' | 'melancholic' | 'ambient' | 'podcast';
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function synthesizeWavBuffer(spec: SynthTrackSpec): Buffer {
  const sampleRate = 22050;
  const numChannels = 2;
  const bitsPerSample = 16;
  const numSamples = Math.max(1, Math.floor(spec.durationSec * sampleRate));
  const dataByteLength = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataByteLength);

  // RIFF/WAVE Header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataByteLength, 40);

  const beatDuration = 60 / Math.max(40, spec.bpm);
  const scale = spec.scaleIntervals.length > 0 ? spec.scaleIntervals : [0, 2, 4, 7, 9];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatDuration;
    const step = Math.floor(beatPos);
    const stepFrac = beatPos - step;
    const bar = Math.floor(step / 4);

    // Envelope for fade in/out of the entire track
    let masterEnv = 1;
    if (t < 0.4) masterEnv = t / 0.4;
    else if (t > spec.durationSec - 0.8) masterEnv = Math.max(0, (spec.durationSec - t) / 0.8);

    // Chord root shifts every bar
    const chordDeg = bar % 4;
    const chordRoot = spec.rootMidi - 12 + (scale[chordDeg % scale.length] ?? 0);
    const padFreq1 = midiToFreq(chordRoot);
    const padFreq2 = midiToFreq(chordRoot + 7);
    const padFreq3 = midiToFreq(chordRoot + (spec.mood === 'melancholic' ? 3 : 4));

    const pad =
      0.16 * Math.sin(2 * Math.PI * padFreq1 * t) +
      0.11 * Math.sin(2 * Math.PI * padFreq2 * t) +
      0.09 * Math.sin(2 * Math.PI * padFreq3 * t);

    // Arpeggio / melody
    const noteIndex = (step * 3 + bar) % scale.length;
    const melodyMidi = spec.rootMidi + 12 + (scale[noteIndex] ?? 0);
    const melodyFreq = midiToFreq(melodyMidi);
    const pluckEnv = Math.exp(-stepFrac * (spec.mood === 'ambient' ? 2.2 : 5.0));
    const melody =
      spec.mood === 'podcast'
        ? 0.08 * Math.sin(2 * Math.PI * 196 * t) * Math.sin(2 * Math.PI * 2.5 * t)
        : 0.22 *
          pluckEnv *
          (Math.sin(2 * Math.PI * melodyFreq * t) +
            0.3 * Math.sin(2 * Math.PI * melodyFreq * 2 * t));

    // Soft rhythmic kick pulse on downbeats
    let kick = 0;
    if (spec.mood !== 'ambient' && spec.mood !== 'podcast') {
      const kickEnv = Math.exp(-stepFrac * 18);
      const kickFreq = 52 + 85 * Math.exp(-stepFrac * 24);
      kick = 0.28 * kickEnv * Math.sin(2 * Math.PI * kickFreq * stepFrac * beatDuration);
    }

    const pan = 0.25 * Math.sin(2 * Math.PI * 0.15 * t);
    const leftRaw = (pad + melody * (1 - pan) + kick) * masterEnv;
    const rightRaw = (pad + melody * (1 + pan) + kick) * masterEnv;

    const left = Math.max(-1, Math.min(1, leftRaw));
    const right = Math.max(-1, Math.min(1, rightRaw));

    const offset = 44 + i * 4;
    buffer.writeInt16LE(Math.round(left * 32767), offset);
    buffer.writeInt16LE(Math.round(right * 32767), offset + 2);
  }

  return buffer;
}

export function generateArtworkSvg(title: string, subtitle: string, primaryHex: string, secondaryHex: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${esc(primaryHex)}"/>
      <stop offset="100%" stop-color="${esc(secondaryHex)}"/>
    </linearGradient>
    <radialGradient id="glow" cx="72%" cy="28%" r="58%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <rect width="600" height="600" fill="url(#glow)"/>
  <circle cx="430" cy="180" r="140" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
  <circle cx="430" cy="180" r="90" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="2"/>
  <circle cx="430" cy="180" r="32" fill="rgba(255,255,255,0.22)"/>
  <rect x="44" y="420" width="512" height="136" rx="18" fill="rgba(10,10,14,0.48)"/>
  <text x="68" y="476" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="700" fill="#ffffff">${esc(title.slice(0, 26))}</text>
  <text x="68" y="518" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="500" fill="rgba(255,255,255,0.82)">${esc(subtitle.slice(0, 36))}</text>
</svg>`;
}
