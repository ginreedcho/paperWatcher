import { esc } from '../util/dom';

export type TextRange = { start: number; end: number };
export type InkRange = TextRange & { t: number };

/** Split at caret/style boundaries without skipping the caret or stalling on a zero-length run. */
export function composerMirror(value: string, caret: number, recent: InkRange[], composing: TextRange | null, now: number) {
  const bound = (n: number) => Math.max(0, Math.min(value.length, n));
  // A diff between two emoji can begin between their UTF-16 surrogates. Keep that glyph in one span.
  const splitSurrogate = (n: number) => n > 0 && /[\uD800-\uDBFF]/.test(value[n - 1]) && /[\uDC00-\uDFFF]/.test(value[n] || '');
  const range = <T extends TextRange>(r: T): T => {
    const start = bound(r.start), end = bound(r.end);
    return { ...r, start: start - Number(splitSurrogate(start)), end: end + Number(splitSurrogate(end)) };
  };
  caret = bound(caret);
  const ink = recent.filter((r) => now - r.t < 450 && r.end > r.start).map(range);
  const composition = composing ? range(composing) : null;
  const boundaries = new Set([0, value.length, caret]);
  for (const r of [...ink, ...(composition ? [composition] : [])]) { boundaries.add(r.start); boundaries.add(r.end); }
  const positions = [...boundaries].sort((a, b) => a - b);
  let html = '';
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i];
    if (start === caret) html += '<span class="cmp-caret"></span>';
    if (i === positions.length - 1) break;
    const text = esc(value.slice(start, positions[i + 1]));
    const fresh = [...ink].reverse().find((r) => start >= r.start && start < r.end);
    if (composition && start >= composition.start && start < composition.end) html += `<span class="cmp-composing">${text}</span>`;
    else if (fresh) html += `<span class="ink-new" style="animation-delay:-${Math.max(0, Math.round(now - fresh.t))}ms">${text}</span>`;
    else html += text;
  }
  // Keep a blank final line measurable, including an empty input or a trailing newline.
  return html + '\u200b';
}

export function activeCaret(start: number, end: number, direction: string | null) {
  return direction === 'backward' ? start : end;
}
