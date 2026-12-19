export interface ParamSpec {
  min: number;
  max: number;
  step: number;
  log?: boolean;
  decimals?: number;
}

const PARAM_SPECS: Record<string, ParamSpec> = {
  bpm: { min: 60, max: 200, step: 1, decimals: 0 },
  gain: { min: 0, max: 1.5, step: 0.01, decimals: 2 },
  postgain: { min: 0, max: 2, step: 0.01, decimals: 2 },
  lpf: { min: 80, max: 12000, step: 1, log: true, decimals: 0 },
  cutoff: { min: 80, max: 12000, step: 1, log: true, decimals: 0 },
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

const SYNTH_WAVEFORMS = ['sawtooth', 'square', 'triangle', 'sine'] as const;
const EXTRA_WAVEFORMS = new Set(['pulse', 'pink', 'white', 'brown', 'supersaw']);

interface ControlToken {
  kind: 'number' | 'wave';
  name: string;
  start: number; // exact index in code of the editable literal
  end: number;
  rawValue: string;
  spec?: ParamSpec;
}

const TOKEN_REGEX =
  /\b(setcpm)\(\s*(-?\d+(?:\.\d+)?)(?=\s*(?:\/|\)))|\.([a-zA-Z]+)\(\s*(-?\d+(?:\.\d+)?)\s*\)|\.s\(\s*"([a-zA-Z0-9_]+)"\s*\)/g;

function parseControls(code: string): ControlToken[] {
  const tokens: ControlToken[] = [];
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(code)) !== null) {
    const full = match[0];

    if (match[1] === 'setcpm' && match[2] !== undefined) {
      const valStr = match[2];
      const offsetInMatch = full.indexOf(valStr, 7);
      const start = match.index + offsetInMatch;
      tokens.push({
        kind: 'number',
        name: 'bpm',
        start,
        end: start + valStr.length,
        rawValue: valStr,
        spec: PARAM_SPECS.bpm,
      });
    } else if (match[3] && match[4] !== undefined) {
      const method = match[3];
      const spec = PARAM_SPECS[method];
      if (!spec) continue;
      const valStr = match[4];
      const offsetInMatch = full.indexOf(valStr, method.length + 2);
      const start = match.index + offsetInMatch;
      tokens.push({
        kind: 'number',
        name: method,
        start,
        end: start + valStr.length,
        rawValue: valStr,
        spec,
      });
    } else if (match[5] !== undefined) {
      const wave = match[5];
      const isSynthWave =
        (SYNTH_WAVEFORMS as readonly string[]).includes(wave) || EXTRA_WAVEFORMS.has(wave);
      if (!isSynthWave) continue;
      const offsetInMatch = full.indexOf(wave, 3);
      const start = match.index + offsetInMatch;
      tokens.push({
        kind: 'wave',
        name: 's',
        start,
        end: start + wave.length,
        rawValue: wave,
      });
    }
  }

  return tokens;
}

function formatNumber(value: number, spec: ParamSpec): string {
  const decimals = spec.decimals ?? 2;
  if (decimals === 0) return String(Math.round(value));
  // Trim trailing zeros while keeping clean readable output (e.g. 0.50 -> 0.5, 0.25 -> 0.25)
  return value.toFixed(decimals).replace(/\.?0+$/, '');
}

const LOG_STEPS = 1000;

function valueToSlider(val: number, spec: ParamSpec, min: number, max: number): number {
  if (!spec.log) return val;
  const clamped = Math.min(Math.max(val, min), max);
  const t = Math.log(clamped / min) / Math.log(max / min);
  return Math.round(t * LOG_STEPS);
}

function sliderToValue(sliderVal: number, spec: ParamSpec, min: number, max: number): number {
  if (!spec.log) return sliderVal;
  const t = sliderVal / LOG_STEPS;
  return min * Math.pow(max / min, t);
}

function appendHighlightedChunk(parent: HTMLElement, text: string) {
  // Highlight comments, double-quoted strings, and .method names without using innerHTML
  const partRegex = /(\/\/[^\n]*|"[^"]*"|\.[a-zA-Z_][a-zA-Z0-9_]*|\bsetcpm\b)/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = partRegex.exec(text)) !== null) {
    if (m.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, m.index)));
    }
    const token = m[0];
    const span = document.createElement('span');
    if (token.startsWith('//')) {
      span.className = 'tok-comment';
    } else if (token.startsWith('"')) {
      span.className = 'tok-string';
    } else {
      span.className = 'tok-method';
    }
    span.textContent = token;
    parent.appendChild(span);
    lastIndex = m.index + token.length;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

export interface InlineControlsOptions {
  onChange: (newCode: string, commit: boolean) => void;
}

export function renderInlineControls(
  container: HTMLElement,
  initialCode: string,
  options: InlineControlsOptions
): void {
  container.innerHTML = '';
  let currentCode = initialCode;
  const tokens = parseControls(currentCode);

  const replaceTokenValue = (index: number, nextRaw: string, commit: boolean) => {
    const tok = tokens[index];
    if (tok.rawValue === nextRaw && !commit) return;

    const delta = nextRaw.length - tok.rawValue.length;
    currentCode =
      currentCode.slice(0, tok.start) + nextRaw + currentCode.slice(tok.end);
    tok.end += delta;
    tok.rawValue = nextRaw;

    if (delta !== 0) {
      for (let j = index + 1; j < tokens.length; j++) {
        tokens[j].start += delta;
        tokens[j].end += delta;
      }
    }

    options.onChange(currentCode, commit);
  };

  let cursor = 0;
  tokens.forEach((tok, idx) => {
    if (tok.start > cursor) {
      appendHighlightedChunk(container, currentCode.slice(cursor, tok.start));
    }

    if (tok.kind === 'number' && tok.spec) {
      const spec = tok.spec;
      const numericVal = Number.parseFloat(tok.rawValue);
      const min = Math.min(spec.min, numericVal);
      const max = Math.max(spec.max, numericVal);

      const valueSpan = document.createElement('span');
      valueSpan.className = 'inline-num';
      valueSpan.textContent = tok.rawValue;
      container.appendChild(valueSpan);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'inline-slider';
      slider.title = `${tok.name}: ${tok.rawValue}`;
      slider.setAttribute('aria-label', `${tok.name} slider`);

      if (spec.log && min > 0) {
        slider.min = '0';
        slider.max = String(LOG_STEPS);
        slider.step = '1';
        slider.value = String(valueToSlider(numericVal, spec, min, max));
      } else {
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String(spec.step);
        slider.value = String(numericVal);
      }

      const handleUpdate = (commit: boolean) => {
        const rawSlider = Number.parseFloat(slider.value);
        const mapped = spec.log && min > 0 ? sliderToValue(rawSlider, spec, min, max) : rawSlider;
        const formatted = formatNumber(mapped, spec);
        valueSpan.textContent = formatted;
        slider.title = `${tok.name}: ${formatted}`;
        replaceTokenValue(idx, formatted, commit);
      };

      slider.addEventListener('input', () => handleUpdate(false));
      slider.addEventListener('change', () => handleUpdate(true));
      container.appendChild(slider);
    } else if (tok.kind === 'wave') {
      const select = document.createElement('select');
      select.className = 'inline-wave-select';
      select.setAttribute('aria-label', 'Synth waveform');

      const waveOptions: string[] = [...SYNTH_WAVEFORMS];
      if (!waveOptions.includes(tok.rawValue)) {
        waveOptions.unshift(tok.rawValue);
      }

      for (const w of waveOptions) {
        const opt = document.createElement('option');
        opt.value = w;
        opt.textContent = w;
        if (w === tok.rawValue) opt.selected = true;
        select.appendChild(opt);
      }

      select.addEventListener('change', () => {
        replaceTokenValue(idx, select.value, true);
      });

      container.appendChild(select);
    }

    cursor = tok.end;
  });

  if (cursor < currentCode.length) {
    appendHighlightedChunk(container, currentCode.slice(cursor));
  }
}
