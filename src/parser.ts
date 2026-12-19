export interface ArgNode {
  start: number; // trimmed start in code
  end: number; // trimmed end in code
  quote?: '"' | "'" | '`';
  innerStart: number; // start inside quotes (or start if unquoted)
  innerEnd: number; // end inside quotes (or end if unquoted)
  raw: string; // exact slice [innerStart, innerEnd]
  isNumber: boolean;
}

export interface StackItemNode {
  index: number;
  start: number; // trimmed start of item expression
  end: number; // trimmed end of item expression
  commaIndex?: number; // index of trailing ',' if present
  lineIndent: string; // leading whitespace on the line containing `start`
}

export interface CallNode {
  id: number;
  kind: 'root' | 'method';
  name: string;
  isStack: boolean;
  isSetCpm: boolean;
  dotStart: number; // index of '.' for methods, or nameStart for root calls
  nameStart: number;
  nameEnd: number;
  openParen: number;
  closeParen: number;
  end: number; // closeParen + 1
  args: ArgNode[];
  stackItems?: StackItemNode[];
  stackItemIndex?: number; // index within enclosing stack(...), on root call of item
  parentStackId?: number;
  chainDepth: number; // 0 for root call, 1+ for chained methods
  isMultilineChain: boolean; // true if preceded by newline + whitespace before '.'
  lineIndent: string; // leading whitespace on line where this call starts
}

export interface ParsedPattern {
  calls: CallNode[];
  stackItemsByStackId: Map<number, StackItemNode[]>;
}

const CONTAINER_FUNCTIONS = new Set(['stack', 'cat', 'seq', 'fastcat', 'slowcat']);

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
}

function skipWsAndComments(code: string, pos: number, end: number): number {
  let i = pos;
  while (i < end) {
    const ch = code[i];
    if (isWhitespace(ch)) {
      i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < end && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < end && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i = Math.min(end, i + 2);
      continue;
    }
    break;
  }
  return i;
}

function scanStringLiteral(code: string, pos: number, end: number): number {
  const quote = code[pos];
  let i = pos + 1;
  while (i < end) {
    const ch = code[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === quote) {
      return i + 1;
    }
    i++;
  }
  return end;
}

function findMatchingParen(code: string, openPos: number, end: number): number {
  let depth = 0;
  let i = openPos;
  while (i < end) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      i = scanStringLiteral(code, i, end);
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < end && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < end && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i = Math.min(end, i + 2);
      continue;
    }
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function getLineIndent(code: string, pos: number): string {
  const lineStart = code.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  let i = lineStart;
  while (i < pos && (code[i] === ' ' || code[i] === '\t')) i++;
  return code.slice(lineStart, i);
}

function splitTopLevelRanges(
  code: string,
  start: number,
  end: number
): Array<{ start: number; end: number; commaIndex?: number }> {
  const ranges: Array<{ start: number; end: number; commaIndex?: number }> = [];
  let segStart = start;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let i = start;

  const pushSegment = (segEnd: number, commaIndex?: number) => {
    const trimmedStart = skipWsAndComments(code, segStart, segEnd);
    let trimmedEnd = segEnd;
    // Trim trailing whitespace and comments
    while (trimmedEnd > trimmedStart && isWhitespace(code[trimmedEnd - 1])) {
      trimmedEnd--;
    }
    if (trimmedStart < trimmedEnd) {
      ranges.push({ start: trimmedStart, end: trimmedEnd, commaIndex });
    }
  };

  while (i < end) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      i = scanStringLiteral(code, i, end);
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < end && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < end && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i = Math.min(end, i + 2);
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === ',' && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
      pushSegment(i, i);
      segStart = i + 1;
    }
    i++;
  }

  pushSegment(end);
  return ranges;
}

function parseArgNode(code: string, start: number, end: number): ArgNode {
  let s = start;
  let e = end;
  while (s < e && isWhitespace(code[s])) s++;
  while (e > s && isWhitespace(code[e - 1])) e--;

  const first = code[s];
  const last = code[e - 1];
  if (
    e - s >= 2 &&
    (first === '"' || first === "'" || first === '`') &&
    last === first
  ) {
    // Ensure the opening quote matches the very end of this literal
    const litEnd = scanStringLiteral(code, s, e);
    if (litEnd === e) {
      return {
        start: s,
        end: e,
        quote: first,
        innerStart: s + 1,
        innerEnd: e - 1,
        raw: code.slice(s + 1, e - 1),
        isNumber: false,
      };
    }
  }

  const raw = code.slice(s, e);
  return {
    start: s,
    end: e,
    innerStart: s,
    innerEnd: e,
    raw,
    isNumber: /^-?\d+(?:\.\d+)?$/.test(raw),
  };
}

export function parsePattern(code: string): ParsedPattern {
  const calls: CallNode[] = [];
  const stackItemsByStackId = new Map<number, StackItemNode[]>();
  let nextId = 1;

  const parseRegion = (
    start: number,
    end: number,
    parentStackId?: number,
    stackItemIndex?: number
  ) => {
    let i = start;
    while (i < end) {
      i = skipWsAndComments(code, i, end);
      if (i >= end) break;

      const ch = code[i];
      if (ch === '"' || ch === "'" || ch === '`') {
        i = scanStringLiteral(code, i, end);
        continue;
      }

      if (!isIdentStart(ch)) {
        i++;
        continue;
      }

      // Read root identifier
      const nameStart = i;
      i++;
      while (i < end && isIdentPart(code[i])) i++;
      const nameEnd = i;
      const name = code.slice(nameStart, nameEnd);

      const afterName = skipWsAndComments(code, nameEnd, end);
      if (code[afterName] !== '(') {
        continue;
      }

      const closeParen = findMatchingParen(code, afterName, end);
      if (closeParen === -1) {
        continue;
      }

      const isStack = name === 'stack';
      const isSetCpm = name === 'setcpm';
      const isContainer = CONTAINER_FUNCTIONS.has(name);

      const argRanges = splitTopLevelRanges(code, afterName + 1, closeParen);
      const args = isContainer ? [] : argRanges.map((r) => parseArgNode(code, r.start, r.end));

      const rootCall: CallNode = {
        id: nextId++,
        kind: 'root',
        name,
        isStack,
        isSetCpm,
        dotStart: nameStart,
        nameStart,
        nameEnd,
        openParen: afterName,
        closeParen,
        end: closeParen + 1,
        args,
        stackItemIndex,
        parentStackId,
        chainDepth: 0,
        isMultilineChain: false,
        lineIndent: getLineIndent(code, nameStart),
      };
      calls.push(rootCall);

      if (isContainer) {
        const items: StackItemNode[] = argRanges.map((r, idx) => ({
          index: idx,
          start: r.start,
          end: r.end,
          commaIndex: r.commaIndex,
          lineIndent: getLineIndent(code, r.start),
        }));
        if (isStack) {
          rootCall.stackItems = items;
          stackItemsByStackId.set(rootCall.id, items);
        }
        items.forEach((item, idx) => {
          parseRegion(item.start, item.end, isStack ? rootCall.id : undefined, isStack ? idx : undefined);
        });
      }

      // Parse chained .method(...) calls right after this call
      let prevEnd = closeParen + 1;
      let depth = 1;
      while (prevEnd < end) {
        const dotPos = skipWsAndComments(code, prevEnd, end);
        if (code[dotPos] !== '.') break;

        const mNameStart = skipWsAndComments(code, dotPos + 1, end);
        if (mNameStart >= end || !isIdentStart(code[mNameStart])) break;

        let mNameEnd = mNameStart + 1;
        while (mNameEnd < end && isIdentPart(code[mNameEnd])) mNameEnd++;
        const mName = code.slice(mNameStart, mNameEnd);

        const mOpen = skipWsAndComments(code, mNameEnd, end);
        if (code[mOpen] !== '(') break;

        const mClose = findMatchingParen(code, mOpen, end);
        if (mClose === -1) break;

        const gap = code.slice(prevEnd, dotPos);
        const mArgRanges = splitTopLevelRanges(code, mOpen + 1, mClose);
        const mArgs = mArgRanges.map((r) => parseArgNode(code, r.start, r.end));

        const methodCall: CallNode = {
          id: nextId++,
          kind: 'method',
          name: mName,
          isStack: false,
          isSetCpm: false,
          dotStart: dotPos,
          nameStart: mNameStart,
          nameEnd: mNameEnd,
          openParen: mOpen,
          closeParen: mClose,
          end: mClose + 1,
          args: mArgs,
          parentStackId,
          stackItemIndex,
          chainDepth: depth++,
          isMultilineChain: gap.includes('\n'),
          lineIndent: getLineIndent(code, dotPos),
        };
        calls.push(methodCall);
        prevEnd = mClose + 1;
      }

      i = prevEnd;
    }
  };

  parseRegion(0, code.length);
  calls.sort((a, b) => a.dotStart - b.dotStart);
  return { calls, stackItemsByStackId };
}
