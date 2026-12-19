export interface PatternPreset {
  id: string;
  name: string;
  code: string;
}

export const PRESETS: PatternPreset[] = [
  {
    id: 'classic-house',
    name: 'Classic House (126 BPM)',
    code: `setcpm(126/4)

stack(
  // Kick
  s("bd*4").gain(0.95),
  // Off-beat hi-hat
  s("~ hh ~ hh").gain(0.5),
  // Clap on 2 and 4
  s("~ cp ~ cp").gain(0.65).room(0.2),
  // Simple house bass
  note("f1 ~ f1 ab1 ~ c2 ~ eb1")
    .s("sawtooth")
    .lpf(420)
    .lpq(6)
    .decay(0.2)
    .gain(0.55)
)`,
  },
  {
    id: 'minor-groove',
    name: 'Minor Chord Groove (120 BPM)',
    code: `setcpm(120/4)

stack(
  s("bd*4").gain(0.9),

  s("[~ hh]*4").gain(0.5).hpf(4000),

  note("g3,bb3,d4,f4,a4")
    .struct("1 1 0 1 0 1 0 1")
    .s("sawtooth")
    .lpf(1400)
    .lpq(3)
    .attack(0.01)
    .decay(0.2)
    .sustain(0.3)
    .release(0.25)
    .room(0.3)
    .gain(0.45),

  note("g1 g1 ~ g1 ~ g1 ~ g1")
    .s("sawtooth")
    .lpf(400)
    .decay(0.2)
    .sustain(0.4)
    .release(0.1)
    .gain(0.6)
)`,
  },
  {
    id: 'acid-techno',
    name: 'Acid Techno (136 BPM)',
    code: `setcpm(136/4)

stack(
  // Punchy 4/4 kick
  s("bd*4").gain(1.0).lpf(8000),
  // Driving hats
  s("[~ oh]*4").gain(0.35).hpf(3500).decay(0.12),
  s("hh*16").gain(0.2).hpf(6000),
  // Clap
  s("~ cp ~ cp").gain(0.6).room(0.25),
  // 303-style bassline
  note("c2 c2 eb2 c2 f2 c2 g1 bb1")
    .s("square")
    .lpf(650)
    .lpq(11)
    .decay(0.14)
    .sustain(0.15)
    .release(0.08)
    .gain(0.5)
)`,
  },
  {
    id: 'dub-techno',
    name: 'Dub Techno (118 BPM)',
    code: `setcpm(118/4)

stack(
  // Deep kick
  s("bd*4").gain(0.9).lpf(2200),
  // Subtle shuffle hats
  s("hh*8").gain(0.22).hpf(5000),
  // Filtered minor dub chords
  note("d3,f3,a3,c4")
    .struct("1 0 0 0 0 0 1 0")
    .s("sawtooth")
    .lpf(720)
    .lpq(4)
    .attack(0.02)
    .decay(0.25)
    .sustain(0.2)
    .release(0.4)
    .delay(0.55)
    .room(0.65)
    .gain(0.42),
  // Sub pulse
  note("d1 ~ ~ ~ d1 ~ c1 ~")
    .s("sine")
    .lpf(180)
    .decay(0.35)
    .gain(0.75)
)`,
  },
  {
    id: 'lofi-breaks',
    name: 'Lo-Fi Breaks (92 BPM)',
    code: `setcpm(92/4)

stack(
  // Dusty breakbeat
  s("bd ~ ~ bd ~ ~ bd ~").gain(0.9).lpf(3500),
  s("~ ~ sd ~ ~ ~ sd ~").gain(0.65).room(0.3),
  s("hh*8").gain(0.28).hpf(2500).degradeBy(0.15),
  // Warm electric chords
  note("a2,c3,e3,g3")
    .struct("1 0 0 1 0 0 0 0")
    .s("triangle")
    .lpf(1100)
    .attack(0.03)
    .decay(0.4)
    .sustain(0.45)
    .release(0.6)
    .room(0.5)
    .delay(0.2)
    .gain(0.5),
    // Warm bass
  note("a1 ~ ~ e1 g1 ~ ~ d1")
    .s("sine")
    .lpf(320)
    .decay(0.3)
    .gain(0.65)
)`,
  },
  {
    id: 'empty',
    name: 'Empty',
    code: '',
  },
];

export const DEFAULT_PRESET_ID = 'classic-house';

export function getPresetById(id: string): PatternPreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}
