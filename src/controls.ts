import {
  EXTRA_WAVEFORMS,
  METHOD_BY_NAME,
  PARAM_SPECS,
  SYNTH_WAVEFORMS,
  chooseSwappedArgs,
  getEntityGroups,
  getMethodGroups,
  ENTITY_BY_NAME,
  type ParamSpec,
} from './catalog';
import { parsePattern, type ArgNode, type CallNode } from './parser';

const LOG_STEPS = 1000;
const ACTIVE_POPOVER_ID = 'strudel-inline-popover';

function formatNumber(value: number, spec: ParamSpec): string {
  const decimals = spec.decimals ?? 2;
  if (decimals === 0) return String(Math.round(value));
  return value.toFixed(decimals).replace(/\.?0+$/, '');
}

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
  if (!text) return;
  const partRegex = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"[^"]*"|'[^']*')/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = partRegex.exec(text)) !== null) {
    if (m.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, m.index)));
    }
    const token = m[0];
    const span = document.createElement('span');
    if (token.startsWith('//') || token.startsWith('/*')) {
      span.className = 'tok-comment';
    } else {
      span.className = 'tok-string';
    }
    span.textContent = token;
    parent.appendChild(span);
    lastIndex = m.index + token.length;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function escapeForQuote(value: string, quote?: '"' | "'" | '`'): string {
  if (!quote) return value;
  // Escape unescaped occurrences of the wrapping quote
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === quote) {
      let backslashes = 0;
      for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) backslashes++;
      if (backslashes % 2 === 0) out += '\\';
    }
    out += ch;
  }
  return out;
}

function closeActivePopover() {
  const existing = document.getElementById(ACTIVE_POPOVER_ID);
  if (!existing) return;
  try {
    if (typeof existing.hidePopover === 'function' && existing.matches(':popover-open')) {
      existing.hidePopover();
    }
  } catch {
    // Ignore if already closed/detached
  }
  existing.remove();
}

function showAnchoredPopover(
  trigger: HTMLElement,
  content: HTMLElement,
  extraClass: string
): HTMLElement {
  closeActivePopover();

  const pop = document.createElement('div');
  pop.id = ACTIVE_POPOVER_ID;
  pop.className = `inline-popover ${extraClass}`;
  pop.setAttribute('popover', 'auto');
  pop.appendChild(content);

  // Clean up DOM node on light dismiss or Escape
  pop.addEventListener('toggle', (ev) => {
    const toggleEv = ev as ToggleEvent;
    if (toggleEv.newState === 'closed' && pop.isConnected) {
      pop.remove();
    }
  });

  document.body.appendChild(pop);

  const supportsAnchor =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('position-area: block-end');

  let usedImplicitAnchor = false;
  try {
    if (supportsAnchor && typeof pop.showPopover === 'function') {
      // Cast for implicit anchor source argument (Chrome 133+ / Safari 26+)
      (pop.showPopover as (opts?: { source?: HTMLElement }) => void)({ source: trigger });
      usedImplicitAnchor = true;
    }
  } catch {
    usedImplicitAnchor = false;
  }

  if (!usedImplicitAnchor) {
    if (typeof pop.showPopover === 'function') {
      pop.showPopover();
    }
    // Position manually relative to the trigger, flipping above/left if needed
    pop.dataset.manualPos = 'true';
    const rect = trigger.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const margin = 8;

    let top = rect.bottom + 6;
    if (top + popRect.height > window.innerHeight - margin && rect.top - popRect.height - 6 > margin) {
      top = rect.top - popRect.height - 6;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - popRect.height - margin));

    let left = rect.left;
    if (left + popRect.width > window.innerWidth - margin) {
      left = window.innerWidth - popRect.width - margin;
    }
    left = Math.max(margin, left);

    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  }

  return pop;
}

function buildSearchablePicker(options: {
  title: string;
  placeholder: string;
  groups: Array<{
    group: string;
    items: Array<{ name: string; label: string; hint: string; preview?: string }>;
  }>;
  onSelect: (name: string) => void;
}): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'picker-panel';

  const header = document.createElement('div');
  header.className = 'picker-header';
  header.textContent = options.title;
  wrap.appendChild(header);

  const search = document.createElement('input');
  search.type = 'text';
  search.className = 'picker-search';
  search.placeholder = options.placeholder;
  search.autocomplete = 'off';
  search.spellcheck = false;
  wrap.appendChild(search);

  const list = document.createElement('div');
  list.className = 'picker-list';
  wrap.appendChild(list);

  const renderItems = (query: string) => {
    list.innerHTML = '';
    const q = query.trim().toLowerCase();
    let count = 0;

    for (const grp of options.groups) {
      const matched = grp.items.filter(
        (item) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q) ||
          item.hint.toLowerCase().includes(q) ||
          grp.group.toLowerCase().includes(q)
      );
      if (matched.length === 0) continue;

      const groupEl = document.createElement('div');
      groupEl.className = 'picker-group';
      groupEl.textContent = grp.group;
      list.appendChild(groupEl);

      for (const item of matched) {
        count++;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'picker-item';
        btn.dataset.name = item.name;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'picker-item-name';
        nameSpan.textContent = item.label;
        btn.appendChild(nameSpan);

        const hintSpan = document.createElement('span');
        hintSpan.className = 'picker-item-hint';
        hintSpan.textContent = item.hint;
        btn.appendChild(hintSpan);

        btn.addEventListener('click', () => {
          closeActivePopover();
          options.onSelect(item.name);
        });
        list.appendChild(btn);
      }
    }

    if (count === 0) {
      const empty = document.createElement('div');
      empty.className = 'picker-empty';
      empty.textContent = 'No matching functions';
      list.appendChild(empty);
    }
  };

  renderItems('');

  search.addEventListener('input', () => renderItems(search.value));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = list.querySelector<HTMLButtonElement>('.picker-item');
      if (first) {
        e.preventDefault();
        first.click();
      }
    } else if (e.key === 'ArrowDown') {
      const first = list.querySelector<HTMLButtonElement>('.picker-item');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('.picker-item'));
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;
    e.preventDefault();
    if (e.key === 'ArrowDown' && idx < buttons.length - 1) {
      buttons[idx + 1].focus();
    } else if (e.key === 'ArrowUp') {
      if (idx === 0) search.focus();
      else buttons[idx - 1].focus();
    }
  });

  queueMicrotask(() => search.focus());
  return wrap;
}

function findNextCallInChain(calls: CallNode[], call: CallNode): CallNode | undefined {
  const idx = calls.indexOf(call);
  if (idx === -1) return undefined;
  for (let i = idx + 1; i < calls.length; i++) {
    const c = calls[i];
    if (c.dotStart >= call.end) {
      if (c.kind === 'method' && c.chainDepth === call.chainDepth + 1) {
        return c;
      }
      break;
    }
  }
  return undefined;
}

function insertMethodAfterCall(
  code: string,
  calls: CallNode[],
  call: CallNode,
  methodName: string
): string {
  const def = METHOD_BY_NAME.get(methodName);
  if (!def) return code;
  const snippet = `.${def.name}(${def.defaultArgs})`;
  const nextCall = findNextCallInChain(calls, call);

  let insertion = snippet;
  if (call.isMultilineChain) {
    insertion = `\n${call.lineIndent}${snippet}`;
  } else if (nextCall?.isMultilineChain) {
    insertion = `\n${nextCall.lineIndent}${snippet}`;
  }

  return code.slice(0, call.end) + insertion + code.slice(call.end);
}

function swapCall(
  code: string,
  calls: CallNode[],
  call: CallNode,
  newName: string
): string {
  if (newName === call.name) return code;
  if (call.kind === 'method') {
    const oldRawArgs = code.slice(call.openParen + 1, call.closeParen);
    const nextArgs = chooseSwappedArgs(call.name, oldRawArgs, newName);
    return code.slice(0, call.nameStart) + `${newName}(${nextArgs})` + code.slice(call.end);
  }
  // Root entity call swap (e.g. s <-> sound, note <-> n)
  const entityDef = ENTITY_BY_NAME.get(newName);
  if (!entityDef) return code;
  const oldArgs = code.slice(call.openParen + 1, call.closeParen);
  if (
    (call.name === 's' && newName === 'sound') ||
    (call.name === 'sound' && newName === 's')
  ) {
    return code.slice(0, call.nameStart) + `${newName}(${oldArgs})` + code.slice(call.end);
  }
  // Avoid duplicating chained methods like .gain() if this root call already has a chain
  const hasChain = findNextCallInChain(calls, call) !== undefined;
  const replacement = hasChain ? entityDef.snippet.split(').')[0] + (entityDef.snippet.includes(').') ? ')' : '') : entityDef.snippet;
  return code.slice(0, call.nameStart) + replacement + code.slice(call.end);
}

function removeMethod(code: string, call: CallNode): string {
  let removeStart = call.dotStart;
  if (call.isMultilineChain) {
    // Remove leading indentation and the preceding newline so no blank line remains
    let i = removeStart;
    while (i > 0 && (code[i - 1] === ' ' || code[i - 1] === '\t')) i--;
    if (i > 0 && code[i - 1] === '\n') {
      i--;
      if (i > 0 && code[i - 1] === '\r') i--;
      removeStart = i;
    }
  }
  return code.slice(0, removeStart) + code.slice(call.end);
}

function removeStackItem(code: string, stackCall: CallNode, itemIndex: number): string {
  const items = stackCall.stackItems;
  if (!items || itemIndex < 0 || itemIndex >= items.length) return code;
  const item = items[itemIndex];

  // Expand start backward if the item starts on its own line
  let removeStart = item.start;
  let lineStart = removeStart;
  while (lineStart > 0 && (code[lineStart - 1] === ' ' || code[lineStart - 1] === '\t')) {
    lineStart--;
  }
  const ownLineStart = lineStart > 0 && code[lineStart - 1] === '\n';

  let removeEnd = item.commaIndex !== undefined ? item.commaIndex + 1 : item.end;
  if (ownLineStart) {
    // Check if trailing part on the line is only whitespace before newline
    let after = removeEnd;
    while (after < code.length && (code[after] === ' ' || code[after] === '\t')) after++;
    if (code[after] === '\r' && code[after + 1] === '\n') {
      removeStart = lineStart - 1;
      removeEnd = after + 1;
    } else if (code[after] === '\n') {
      removeStart = lineStart - 1;
      removeEnd = after;
    } else {
      removeStart = lineStart;
    }
  } else if (item.commaIndex !== undefined) {
    let after = removeEnd;
    while (after < code.length && (code[after] === ' ' || code[after] === '\t')) after++;
    removeEnd = after;
  }

  let next = code.slice(0, removeStart) + code.slice(removeEnd);

  // If we removed the last item and the previous item had a trailing comma, clean it up
  if (item.commaIndex === undefined && itemIndex > 0) {
    const prev = items[itemIndex - 1];
    if (prev.commaIndex !== undefined) {
      next = next.slice(0, prev.commaIndex) + next.slice(prev.commaIndex + 1);
    }
  }

  return next;
}

function insertEntityIntoStack(code: string, stackCall: CallNode, entityName: string): string {
  const def = ENTITY_BY_NAME.get(entityName);
  if (!def) return code;

  const items = stackCall.stackItems ?? [];
  if (items.length === 0) {
    const innerIndent = `${stackCall.lineIndent}  `;
    return (
      code.slice(0, stackCall.openParen + 1) +
      `\n${innerIndent}${def.snippet}\n${stackCall.lineIndent}` +
      code.slice(stackCall.closeParen)
    );
  }

  const last = items[items.length - 1];
  const itemIndent = last.lineIndent || `${stackCall.lineIndent}  `;
  const betweenClose = code.slice(
    last.commaIndex !== undefined ? last.commaIndex + 1 : last.end,
    stackCall.closeParen
  );

  if (last.commaIndex !== undefined) {
    // Last item already has a trailing comma
    const insertAt = last.commaIndex + 1;
    const prefix = betweenClose.includes('\n') ? `\n${itemIndent}` : `\n${itemIndent}`;
    return code.slice(0, insertAt) + `${prefix}${def.snippet}` + code.slice(insertAt);
  }

  // Need to add a comma after the last item
  const trailingNewline = betweenClose.includes('\n') ? '' : `\n${stackCall.lineIndent}`;
  return (
    code.slice(0, last.end) +
    `,\n${itemIndent}${def.snippet}${trailingNewline}` +
    code.slice(last.end)
  );
}

interface EditableRange {
  start: number;
  end: number;
  rawValue: string;
}

export interface InlineControlsOptions {
  onChange: (newCode: string, commit: boolean) => void;
}

export function renderInlineControls(
  container: HTMLElement,
  initialCode: string,
  options: InlineControlsOptions
): void {
  closeActivePopover();
  const prevScrollLeft = container.scrollLeft;

  let currentCode = initialCode;

  const commitAndRerender = (nextCode: string) => {
    currentCode = nextCode;
    options.onChange(nextCode, true);
    renderInlineControls(container, nextCode, options);
  };

  const render = () => {
    container.innerHTML = '';
    const parsed = parsePattern(currentCode);
    const { calls } = parsed;
    const callById = new Map<number, CallNode>(calls.map((c) => [c.id, c]));

    // Track mutable ranges for in-place slider drags (no DOM rebuild during drag)
    const liveRanges: EditableRange[] = [];
    const registerRange = (start: number, end: number, rawValue: string): number => {
      const idx = liveRanges.length;
      liveRanges.push({ start, end, rawValue });
      return idx;
    };

    const replaceRangeInPlace = (idx: number, nextRaw: string, commit: boolean) => {
      const tok = liveRanges[idx];
      if (tok.rawValue === nextRaw && !commit) return;

      const delta = nextRaw.length - tok.rawValue.length;
      currentCode = currentCode.slice(0, tok.start) + nextRaw + currentCode.slice(tok.end);
      tok.end += delta;
      tok.rawValue = nextRaw;

      if (delta !== 0) {
        for (let j = idx + 1; j < liveRanges.length; j++) {
          if (liveRanges[j].start >= tok.end - delta) {
            liveRanges[j].start += delta;
            liveRanges[j].end += delta;
          }
        }
        // Keep call offsets consistent for any subsequent click action
        for (const c of calls) {
          if (c.dotStart >= tok.end - delta) c.dotStart += delta;
          if (c.nameStart >= tok.end - delta) c.nameStart += delta;
          if (c.nameEnd >= tok.end - delta) c.nameEnd += delta;
          if (c.openParen >= tok.end - delta) c.openParen += delta;
          if (c.closeParen >= tok.end - delta) c.closeParen += delta;
          if (c.end >= tok.end - delta) c.end += delta;
          for (const a of c.args) {
            if (a.start >= tok.end - delta) a.start += delta;
            if (a.end >= tok.end - delta) a.end += delta;
            if (a.innerStart >= tok.end - delta) a.innerStart += delta;
            if (a.innerEnd >= tok.end - delta) a.innerEnd += delta;
          }
          if (c.stackItems) {
            for (const item of c.stackItems) {
              if (item.start >= tok.end - delta) item.start += delta;
              if (item.end >= tok.end - delta) item.end += delta;
              if (item.commaIndex !== undefined && item.commaIndex >= tok.end - delta) {
                item.commaIndex += delta;
              }
            }
          }
        }
      }

      options.onChange(currentCode, commit);
    };

    const openAddMethodPicker = (trigger: HTMLElement, call: CallNode) => {
      const picker = buildSearchablePicker({
        title: `Add after ${call.kind === 'method' ? '.' : ''}${call.name}()`,
        placeholder: 'Search functions (e.g. lpf, room, struct)…',
        groups: getMethodGroups().map((g) => ({
          group: g.group,
          items: g.items.map((m) => ({
            name: m.name,
            label: `.${m.name}(${m.defaultArgs})`,
            hint: m.hint,
          })),
        })),
        onSelect: (methodName) => {
          const next = insertMethodAfterCall(currentCode, calls, call, methodName);
          commitAndRerender(next);
        },
      });
      showAnchoredPopover(trigger, picker, 'inline-picker-popover');
    };

    const openAddStackEntityPicker = (trigger: HTMLElement, stackCall: CallNode) => {
      const picker = buildSearchablePicker({
        title: 'Add to stack(...)',
        placeholder: 'Search entities (e.g. s, note, chord)…',
        groups: getEntityGroups().map((g) => ({
          group: g.group,
          items: g.items.map((e) => ({
            name: e.name,
            label: e.name === 'silence' ? 'silence' : `${e.name}(...)`,
            hint: e.hint,
          })),
        })),
        onSelect: (entityName) => {
          const next = insertEntityIntoStack(currentCode, stackCall, entityName);
          commitAndRerender(next);
        },
      });
      showAnchoredPopover(trigger, picker, 'inline-picker-popover');
    };

    const openCallTooltip = (trigger: HTMLElement, call: CallNode) => {
      const wrap = document.createElement('div');
      wrap.className = 'call-tooltip-row';

      const select = document.createElement('select');
      select.className = 'call-tooltip-select';

      if (call.kind === 'method') {
        select.setAttribute('aria-label', `Replace .${call.name}()`);
        const groups = getMethodGroups();
        let hasCurrent = false;
        for (const g of groups) {
          const og = document.createElement('optgroup');
          og.label = g.group;
          for (const m of g.items) {
            const opt = document.createElement('option');
            opt.value = m.name;
            opt.textContent = `.${m.name}()`;
            if (m.name === call.name) {
              opt.selected = true;
              hasCurrent = true;
            }
            og.appendChild(opt);
          }
          select.appendChild(og);
        }
        if (!hasCurrent) {
          const opt = document.createElement('option');
          opt.value = call.name;
          opt.textContent = `.${call.name}()`;
          opt.selected = true;
          select.prepend(opt);
        }
      } else {
        select.setAttribute('aria-label', `Replace ${call.name}()`);
        const groups = getEntityGroups();
        let hasCurrent = false;
        for (const g of groups) {
          const og = document.createElement('optgroup');
          og.label = g.group;
          for (const e of g.items) {
            const opt = document.createElement('option');
            opt.value = e.name;
            opt.textContent = e.name === 'silence' ? 'silence' : `${e.name}()`;
            if (e.name === call.name) {
              opt.selected = true;
              hasCurrent = true;
            }
            og.appendChild(opt);
          }
          select.appendChild(og);
        }
        if (!hasCurrent) {
          const opt = document.createElement('option');
          opt.value = call.name;
          opt.textContent = `${call.name}()`;
          opt.selected = true;
          select.prepend(opt);
        }
      }

      select.addEventListener('change', () => {
        const nextName = select.value;
        closeActivePopover();
        if (nextName === call.name) return;
        const next = swapCall(currentCode, calls, call, nextName);
        commitAndRerender(next);
      });
      wrap.appendChild(select);

      const canRemove =
        call.kind === 'method' ||
        (call.parentStackId !== undefined && call.stackItemIndex !== undefined);

      if (canRemove) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'call-tooltip-remove';
        removeBtn.textContent = '−';
        const label =
          call.kind === 'method'
            ? `Remove .${call.name}()`
            : `Remove ${call.name}() layer from stack`;
        removeBtn.title = label;
        removeBtn.setAttribute('aria-label', label);
        removeBtn.addEventListener('click', () => {
          closeActivePopover();
          if (call.kind === 'method') {
            commitAndRerender(removeMethod(currentCode, call));
          } else if (call.parentStackId !== undefined && call.stackItemIndex !== undefined) {
            const stackCall = callById.get(call.parentStackId);
            if (stackCall) {
              commitAndRerender(removeStackItem(currentCode, stackCall, call.stackItemIndex));
            }
          }
        });
        wrap.appendChild(removeBtn);
      }

      showAnchoredPopover(trigger, wrap, 'inline-tooltip-popover');
      queueMicrotask(() => select.focus());
    };

    const makeAddButton = (
      title: string,
      className: string,
      onClick: (btn: HTMLButtonElement) => void,
      text = '+'
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className;
      btn.textContent = text;
      btn.title = title;
      btn.setAttribute('aria-label', title);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick(btn);
      });
      return btn;
    };

    const renderEditableArg = (parent: HTMLElement, arg: ArgNode) => {
      const wrap = document.createElement('span');
      wrap.className = arg.quote ? 'inline-arg-wrap is-string' : 'inline-arg-wrap';

      if (arg.quote) {
        const openQ = document.createElement('span');
        openQ.className = 'tok-string';
        openQ.textContent = arg.quote;
        wrap.appendChild(openQ);
      }

      const span = document.createElement('span');
      span.className = arg.quote ? 'inline-editable-arg tok-string' : 'inline-editable-arg';
      span.textContent = arg.raw;
      span.title = 'Click to edit';
      span.tabIndex = 0;
      span.setAttribute('role', 'button');
      span.setAttribute('aria-label', `Edit value ${arg.raw}`);

      const startEditing = () => {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = arg.quote ? 'inline-arg-input is-string' : 'inline-arg-input';
        input.value = arg.raw;
        input.spellcheck = false;
        input.autocomplete = 'off';
        input.style.width = `${Math.max(arg.raw.length + 1, 3)}ch`;

        let done = false;
        const finish = (save: boolean) => {
          if (done) return;
          done = true;
          if (save) {
            const escaped = escapeForQuote(input.value, arg.quote);
            if (escaped !== arg.raw) {
              const nextCode =
                currentCode.slice(0, arg.innerStart) +
                escaped +
                currentCode.slice(arg.innerEnd);
              commitAndRerender(nextCode);
              return;
            }
          }
          input.replaceWith(span);
        };

        input.addEventListener('input', () => {
          input.style.width = `${Math.max(input.value.length + 1, 3)}ch`;
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          }
        });
        input.addEventListener('blur', () => finish(true));
        input.addEventListener('click', (e) => e.stopPropagation());

        span.replaceWith(input);
        input.focus();
        input.select();
      };

      wrap.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!wrap.querySelector('input')) startEditing();
      });
      span.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startEditing();
        }
      });

      wrap.appendChild(span);

      if (arg.quote) {
        const closeQ = document.createElement('span');
        closeQ.className = 'tok-string';
        closeQ.textContent = arg.quote;
        wrap.appendChild(closeQ);
      }

      parent.appendChild(wrap);
    };

    const renderSlider = (
      parent: HTMLElement,
      name: string,
      start: number,
      end: number,
      rawValue: string,
      spec: ParamSpec
    ) => {
      const rangeIdx = registerRange(start, end, rawValue);
      const numericVal = Number.parseFloat(rawValue);
      const min = Math.min(spec.min, numericVal);
      const max = Math.max(spec.max, numericVal);

      const valueSpan = document.createElement('span');
      valueSpan.className = 'inline-num';
      valueSpan.textContent = rawValue;
      parent.appendChild(valueSpan);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'inline-slider';
      slider.title = `${name}: ${rawValue}`;
      slider.setAttribute('aria-label', `${name} slider`);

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
        slider.title = `${name}: ${formatted}`;
        replaceRangeInPlace(rangeIdx, formatted, commit);
      };

      slider.addEventListener('input', () => handleUpdate(false));
      slider.addEventListener('change', () => handleUpdate(true));
      parent.appendChild(slider);
    };

    const renderWaveDropdown = (parent: HTMLElement, arg: ArgNode) => {
      const rangeIdx = registerRange(arg.innerStart, arg.innerEnd, arg.raw);
      const select = document.createElement('select');
      select.className = 'inline-wave-select';
      select.setAttribute('aria-label', 'Synth waveform');

      const waveOptions: string[] = [...SYNTH_WAVEFORMS];
      if (!waveOptions.includes(arg.raw)) {
        waveOptions.unshift(arg.raw);
      }

      for (const w of waveOptions) {
        const opt = document.createElement('option');
        opt.value = w;
        opt.textContent = w;
        if (w === arg.raw) opt.selected = true;
        select.appendChild(opt);
      }

      select.addEventListener('change', () => {
        replaceRangeInPlace(rangeIdx, select.value, true);
      });
      parent.appendChild(select);
    };

    // Build an ordered list of exact-offset events across the whole document so
    // nested stack(...) calls and their children render seamlessly in source order.
    interface RenderEvent {
      start: number;
      end: number;
      order: number;
      render: () => void;
    }
    const events: RenderEvent[] = [];

    for (const call of calls) {
      // 1. Clickable function name (e.g. .gain, .struct, s, note)
      if (!call.isSetCpm && !call.isStack) {
        events.push({
          start: call.dotStart,
          end: call.nameEnd,
          order: 1,
          render: () => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className =
              call.kind === 'method'
                ? 'tok-method tok-method-btn'
                : 'tok-root-btn';
            btn.textContent = currentCode.slice(call.dotStart, call.nameEnd);
            btn.title =
              call.kind === 'method'
                ? `Click to change or remove .${call.name}()`
                : `Click to change or remove ${call.name}()`;
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              openCallTooltip(btn, call);
            });
            container.appendChild(btn);
          },
        });
      } else {
        // Highlight setcpm / stack normally
        events.push({
          start: call.dotStart,
          end: call.nameEnd,
          order: 1,
          render: () => {
            const span = document.createElement('span');
            span.className = call.isSetCpm ? 'tok-method' : 'tok-stack';
            span.textContent = currentCode.slice(call.dotStart, call.nameEnd);
            container.appendChild(span);
          },
        });
      }

      // 2. Arguments inside (...)
      if (call.isSetCpm) {
        const inner = currentCode.slice(call.openParen + 1, call.closeParen);
        const m = inner.match(/^\s*(-?\d+(?:\.\d+)?)(?=\s*(?:\/|$))/);
        if (m) {
          const offset = inner.indexOf(m[1]);
          const numStart = call.openParen + 1 + offset;
          const numEnd = numStart + m[1].length;
          events.push({
            start: numStart,
            end: numEnd,
            order: 2,
            render: () =>
              renderSlider(container, 'bpm', numStart, numEnd, m[1], PARAM_SPECS.bpm),
          });
        }
      } else if (call.isStack) {
        // Zero-width "+" button right before the closing ')' of stack(...)
        const items = call.stackItems ?? [];
        const addIndent =
          items.length > 0 && items[items.length - 1].lineIndent
            ? items[items.length - 1].lineIndent
            : `${call.lineIndent}  `;
        events.push({
          start: call.closeParen,
          end: call.closeParen,
          order: 0,
          render: () => {
            const innerSlice = currentCode.slice(call.openParen + 1, call.closeParen);
            const hasNewline = innerSlice.includes('\n');
            if (hasNewline) {
              // Check if closing paren is already preceded by newline + indent
              const beforeClose = currentCode.slice(
                Math.max(call.openParen + 1, call.closeParen - 64),
                call.closeParen
              );
              const lineMatch = beforeClose.match(/\n([ \t]*)$/);
              if (lineMatch) {
                const row = document.createElement('span');
                row.className = 'stack-add-row';
                const btn = makeAddButton(
                  'Add entity to stack(...)',
                  'inline-add-btn stack-add-btn',
                  (b) => openAddStackEntityPicker(b, call),
                  '+ add'
                );
                row.appendChild(btn);
                // Put the "+ add" pill nicely indented on its own line before ")"
                container.appendChild(
                  document.createTextNode(addIndent.slice(lineMatch[1].length))
                );
                container.appendChild(row);
                container.appendChild(document.createTextNode(`\n${lineMatch[1]}`));
                return;
              }
            }
            const btn = makeAddButton(
              'Add entity to stack(...)',
              'inline-add-btn stack-add-btn',
              (b) => openAddStackEntityPicker(b, call),
              '+ add'
            );
            container.appendChild(btn);
          },
        });
      } else if (call.args.length === 1) {
        const arg = call.args[0];
        const spec = PARAM_SPECS[call.name];
        const isWave =
          call.name === 's' &&
          arg.quote !== undefined &&
          ((SYNTH_WAVEFORMS as readonly string[]).includes(arg.raw) ||
            EXTRA_WAVEFORMS.has(arg.raw));

        if (call.kind === 'method' && spec && arg.isNumber && !arg.quote) {
          events.push({
            start: arg.start,
            end: arg.end,
            order: 2,
            render: () =>
              renderSlider(container, call.name, arg.start, arg.end, arg.raw, spec),
          });
        } else if (call.kind === 'method' && isWave) {
          events.push({
            start: arg.innerStart,
            end: arg.innerEnd,
            order: 2,
            render: () => renderWaveDropdown(container, arg),
          });
        } else if (arg.raw.length > 0 && !/^(?:stack|cat|seq|fastcat|slowcat)\s*\(/.test(arg.raw)) {
          events.push({
            start: arg.start,
            end: arg.end,
            order: 2,
            render: () => renderEditableArg(container, arg),
          });
        }
      } else if (call.args.length > 1) {
        // Multi-arg calls like .euclid(3, 8)
        for (const arg of call.args) {
          if (arg.raw.length === 0) continue;
          events.push({
            start: arg.start,
            end: arg.end,
            order: 2,
            render: () => renderEditableArg(container, arg),
          });
        }
      }

      // 3. "+" button after every non-setcpm call to append another chained method
      if (!call.isSetCpm) {
        events.push({
          start: call.end,
          end: call.end,
          order: -1,
          render: () => {
            const btn = makeAddButton(
              `Add function after ${call.kind === 'method' ? '.' : ''}${call.name}()`,
              'inline-add-btn',
              (b) => openAddMethodPicker(b, call)
            );
            container.appendChild(btn);
          },
        });
      }
    }

    events.sort((a, b) => a.start - b.start || a.order - b.order);

    let cursor = 0;
    for (const ev of events) {
      if (ev.start < cursor) continue;
      if (ev.start > cursor) {
        appendHighlightedChunk(container, currentCode.slice(cursor, ev.start));
      }
      ev.render();
      cursor = Math.max(cursor, ev.end);
    }

    if (cursor < currentCode.length) {
      appendHighlightedChunk(container, currentCode.slice(cursor));
    }

    container.scrollLeft = prevScrollLeft;
  };

  render();
}
