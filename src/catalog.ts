export interface ParamSpec {
  min: number;
  max: number;
  step: number;
  log?: boolean;
  decimals?: number;
}

export type CompatGroup = 'freq' | 'q' | 'time' | 'level' | 'unit' | 'drive' | 'ratio' | 'pan';

export const PARAM_SPECS: Record<string, ParamSpec> = {
  bpm: { min: 60, max: 200, step: 1, decimals: 0 },
  gain: { min: 0, max: 1.5, step: 0.01, decimals: 2 },
  postgain: { min: 0, max: 2, step: 0.01, decimals: 2 },
  lpf: { min: 80, max: 12000, step: 1, log: true, decimals: 0 },
  cutoff: { min: 80, max: 12000, step: 1, log: true, decimals: 0 },
  bpf: { min: 80, max: 12000, step: 1, log: true, decimals: 0 },
  hpf: { min: 20, max: 12000, step: 1, log: true, decimals: 0 },
  lpq: { min: 0, max: 20, step: 0.1, decimals: 1 },
  hpq: { min: 0, max: 20, step: 0.1, decimals: 1 },
  resonance: { min: 0, max: 20, step: 0.1, decimals: 1 },
  attack: { min: 0, max: 2, step: 0.01, decimals: 2 },
  att: { min: 0, max: 2, step: 0.01, decimals: 2 },
  decay: { min: 0, max: 2, step: 0.01, decimals: 2 },
  dec: { min: 0, max: 2, step: 0.01, decimals: 2 },
  sustain: { min: 0, max: 1, step: 0.01, decimals: 2 },
  sus: { min: 0, max: 1, step: 0.01, decimals: 2 },
  release: { min: 0, max: 2, step: 0.01, decimals: 2 },
  rel: { min: 0, max: 2, step: 0.01, decimals: 2 },
  room: { min: 0, max: 1, step: 0.01, decimals: 2 },
  roomsize: { min: 0, max: 10, step: 0.1, decimals: 1 },
  size: { min: 0, max: 10, step: 0.1, decimals: 1 },
  delay: { min: 0, max: 1, step: 0.01, decimals: 2 },
  delaytime: { min: 0, max: 1, step: 0.01, decimals: 2 },
  delayfeedback: { min: 0, max: 0.95, step: 0.01, decimals: 2 },
  pan: { min: 0, max: 1, step: 0.01, decimals: 2 },
  speed: { min: -2, max: 4, step: 0.05, decimals: 2 },
  fast: { min: 0.25, max: 8, step: 0.25, decimals: 2 },
  slow: { min: 0.25, max: 8, step: 0.25, decimals: 2 },
  degradeBy: { min: 0, max: 1, step: 0.01, decimals: 2 },
  crush: { min: 1, max: 16, step: 0.5, decimals: 1 },
  coarse: { min: 1, max: 32, step: 1, decimals: 0 },
  shape: { min: 0, max: 1, step: 0.01, decimals: 2 },
  distort: { min: 0, max: 1, step: 0.01, decimals: 2 },
};

export const SYNTH_WAVEFORMS = ['sawtooth', 'square', 'triangle', 'sine'] as const;
export const EXTRA_WAVEFORMS = new Set(['pulse', 'pink', 'white', 'brown', 'supersaw']);

export interface MethodDef {
  name: string;
  group: string;
  defaultArgs: string;
  hint: string;
  compat?: CompatGroup;
}

export const METHOD_CATALOG: MethodDef[] = [
  // Level & Pan
  { name: 'gain', group: 'Level & Pan', defaultArgs: '0.8', hint: 'Volume level', compat: 'level' },
  { name: 'postgain', group: 'Level & Pan', defaultArgs: '1', hint: 'Post-FX gain', compat: 'level' },
  { name: 'pan', group: 'Level & Pan', defaultArgs: '0.5', hint: 'Stereo pan (0–1)', compat: 'pan' },
  { name: 'orbit', group: 'Level & Pan', defaultArgs: '1', hint: 'Audio bus orbit' },

  // Filter
  { name: 'lpf', group: 'Filter', defaultArgs: '1000', hint: 'Low-pass cutoff Hz', compat: 'freq' },
  { name: 'hpf', group: 'Filter', defaultArgs: '400', hint: 'High-pass cutoff Hz', compat: 'freq' },
  { name: 'bpf', group: 'Filter', defaultArgs: '1000', hint: 'Band-pass center Hz', compat: 'freq' },
  { name: 'cutoff', group: 'Filter', defaultArgs: '1000', hint: 'Filter cutoff alias', compat: 'freq' },
  { name: 'lpq', group: 'Filter', defaultArgs: '3', hint: 'Low-pass resonance', compat: 'q' },
  { name: 'hpq', group: 'Filter', defaultArgs: '3', hint: 'High-pass resonance', compat: 'q' },
  { name: 'resonance', group: 'Filter', defaultArgs: '3', hint: 'Filter resonance', compat: 'q' },
  { name: 'vowel', group: 'Filter', defaultArgs: '"a e i o"', hint: 'Formant vowel filter' },

  // Envelope
  { name: 'attack', group: 'Envelope', defaultArgs: '0.01', hint: 'Attack time (s)', compat: 'time' },
  { name: 'decay', group: 'Envelope', defaultArgs: '0.2', hint: 'Decay time (s)', compat: 'time' },
  { name: 'sustain', group: 'Envelope', defaultArgs: '0.3', hint: 'Sustain level (0–1)', compat: 'unit' },
  { name: 'release', group: 'Envelope', defaultArgs: '0.25', hint: 'Release time (s)', compat: 'time' },
  { name: 'legato', group: 'Envelope', defaultArgs: '1', hint: 'Duration multiplier' },
  { name: 'clip', group: 'Envelope', defaultArgs: '1', hint: 'Clip note duration' },

  // Space & FX
  { name: 'room', group: 'Space & FX', defaultArgs: '0.3', hint: 'Reverb send (0–1)', compat: 'unit' },
  { name: 'roomsize', group: 'Space & FX', defaultArgs: '2', hint: 'Reverb room size' },
  { name: 'delay', group: 'Space & FX', defaultArgs: '0.3', hint: 'Delay send (0–1)', compat: 'unit' },
  { name: 'delaytime', group: 'Space & FX', defaultArgs: '0.25', hint: 'Delay time (s)', compat: 'time' },
  { name: 'delayfeedback', group: 'Space & FX', defaultArgs: '0.4', hint: 'Delay feedback', compat: 'unit' },
  { name: 'phaser', group: 'Space & FX', defaultArgs: '2', hint: 'Phaser speed' },
  { name: 'crush', group: 'Space & FX', defaultArgs: '8', hint: 'Bitcrush depth (1–16)' },
  { name: 'coarse', group: 'Space & FX', defaultArgs: '4', hint: 'Sample-rate reduction' },
  { name: 'shape', group: 'Space & FX', defaultArgs: '0.3', hint: 'Waveshaper drive', compat: 'drive' },
  { name: 'distort', group: 'Space & FX', defaultArgs: '0.3', hint: 'Distortion amount', compat: 'drive' },

  // Time & Rhythm
  { name: 'struct', group: 'Time & Rhythm', defaultArgs: '"1 0 1 0 1 0 1 0"', hint: 'Rhythmic trigger mask' },
  { name: 'mask', group: 'Time & Rhythm', defaultArgs: '"1 1 0 1"', hint: 'Mute/play step mask' },
  { name: 'euclid', group: 'Time & Rhythm', defaultArgs: '3, 8', hint: 'Euclidean rhythm' },
  { name: 'fast', group: 'Time & Rhythm', defaultArgs: '2', hint: 'Speed up cycle', compat: 'ratio' },
  { name: 'slow', group: 'Time & Rhythm', defaultArgs: '2', hint: 'Slow down cycle', compat: 'ratio' },
  { name: 'ply', group: 'Time & Rhythm', defaultArgs: '2', hint: 'Repeat each event' },
  { name: 'degradeBy', group: 'Time & Rhythm', defaultArgs: '0.25', hint: 'Drop probability', compat: 'unit' },
  { name: 'rev', group: 'Time & Rhythm', defaultArgs: '', hint: 'Reverse pattern' },
  { name: 'jux', group: 'Time & Rhythm', defaultArgs: 'rev', hint: 'Apply fn on right channel' },
  { name: 'early', group: 'Time & Rhythm', defaultArgs: '0.125', hint: 'Nudge earlier' },
  { name: 'late', group: 'Time & Rhythm', defaultArgs: '0.125', hint: 'Nudge later' },

  // Sound & Pitch
  { name: 's', group: 'Sound & Pitch', defaultArgs: '"sawtooth"', hint: 'Sound or waveform' },
  { name: 'note', group: 'Sound & Pitch', defaultArgs: '"c3 e3 g3"', hint: 'Note sequence' },
  { name: 'n', group: 'Sound & Pitch', defaultArgs: '"0 1 2 3"', hint: 'Scale degree or sample idx' },
  { name: 'scale', group: 'Sound & Pitch', defaultArgs: '"C:minor"', hint: 'Musical scale' },
  { name: 'bank', group: 'Sound & Pitch', defaultArgs: '"RolandTR808"', hint: 'Sample bank' },
  { name: 'speed', group: 'Sound & Pitch', defaultArgs: '1', hint: 'Playback speed' },
  { name: 'begin', group: 'Sound & Pitch', defaultArgs: '0', hint: 'Sample start (0–1)' },
  { name: 'end', group: 'Sound & Pitch', defaultArgs: '1', hint: 'Sample end (0–1)' },
  { name: 'loopAt', group: 'Sound & Pitch', defaultArgs: '2', hint: 'Fit sample to N cycles' },
  { name: 'chop', group: 'Sound & Pitch', defaultArgs: '8', hint: 'Chop into N slices' },
  { name: 'cut', group: 'Sound & Pitch', defaultArgs: '1', hint: 'Choke group' },
];

export const METHOD_BY_NAME = new Map<string, MethodDef>(
  METHOD_CATALOG.map((m) => [m.name, m])
);

export interface EntityDef {
  name: string;
  group: string;
  snippet: string;
  hint: string;
}

export const STACK_ENTITY_CATALOG: EntityDef[] = [
  // Samples
  {
    name: 's',
    group: 'Samples',
    snippet: 's("bd ~ sd ~").gain(0.8)',
    hint: 'Drum/sample pattern',
  },
  {
    name: 'sound',
    group: 'Samples',
    snippet: 'sound("hh*8").gain(0.4)',
    hint: 'Alias for s(...)',
  },
  // Synth & Pitch
  {
    name: 'note',
    group: 'Synth & Pitch',
    snippet: 'note("c3 e3 g3 b3").s("sawtooth").lpf(1200).gain(0.45)',
    hint: 'Notes / chords melody',
  },
  {
    name: 'n',
    group: 'Synth & Pitch',
    snippet: 'n("0 2 4 7").scale("C:minor").s("triangle").gain(0.45)',
    hint: 'Scale degrees / sample index',
  },
  {
    name: 'freq',
    group: 'Synth & Pitch',
    snippet: 'freq("110 220").s("sine").gain(0.4)',
    hint: 'Raw frequency in Hz',
  },
  {
    name: 'chord',
    group: 'Synth & Pitch',
    snippet: 'chord("Cm7 Fm7").voicing().s("sawtooth").lpf(1000).gain(0.4)',
    hint: 'Chord progression',
  },
  // Structure
  {
    name: 'stack',
    group: 'Structure',
    snippet: 'stack(\n    s("hh*8").gain(0.3)\n  )',
    hint: 'Nested parallel stack',
  },
  {
    name: 'cat',
    group: 'Structure',
    snippet: 'cat(s("bd*4"), s("sd*4")).gain(0.75)',
    hint: 'Alternate patterns per cycle',
  },
  {
    name: 'seq',
    group: 'Structure',
    snippet: 'seq(s("bd"), s("hh")).gain(0.75)',
    hint: 'Sequence inside one cycle',
  },
  {
    name: 'silence',
    group: 'Structure',
    snippet: 'silence',
    hint: 'Silent placeholder layer',
  },
];

export const ENTITY_BY_NAME = new Map<string, EntityDef>(
  STACK_ENTITY_CATALOG.map((e) => [e.name, e])
);

export function getMethodGroups(): Array<{ group: string; items: MethodDef[] }> {
  const map = new Map<string, MethodDef[]>();
  for (const item of METHOD_CATALOG) {
    let list = map.get(item.group);
    if (!list) {
      list = [];
      map.set(item.group, list);
    }
    list.push(item);
  }
  return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
}

export function getEntityGroups(): Array<{ group: string; items: EntityDef[] }> {
  const map = new Map<string, EntityDef[]>();
  for (const item of STACK_ENTITY_CATALOG) {
    let list = map.get(item.group);
    if (!list) {
      list = [];
      map.set(item.group, list);
    }
    list.push(item);
  }
  return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
}

/**
 * Determine the argument text when swapping one method call to another.
 * Keeps the existing numeric argument when both methods share the same compatibility
 * group and the value fits inside the target spec; otherwise falls back to the target default.
 */
export function chooseSwappedArgs(
  oldName: string,
  oldRawArgs: string,
  newName: string
): string {
  const target = METHOD_BY_NAME.get(newName);
  const oldDef = METHOD_BY_NAME.get(oldName);
  if (!target) return oldRawArgs;

  const trimmedOld = oldRawArgs.trim();
  if (
    oldDef?.compat &&
    target.compat === oldDef.compat &&
    /^-?\d+(?:\.\d+)?$/.test(trimmedOld)
  ) {
    const spec = PARAM_SPECS[newName];
    const num = Number.parseFloat(trimmedOld);
    if (!spec || (num >= spec.min && num <= spec.max)) {
      return trimmedOld;
    }
  }

  return target.defaultArgs;
}
