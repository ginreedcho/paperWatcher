// Typing that looks like writing: a transparent textarea keeps native caret, selection and IME; a mirror
// paints the same text in handwriting where each new character inks in, IME composition is pencilled
// lightly until committed, and a pen sits at the caret.
import { h } from '../util/dom';
import type { Hand } from '../ink/handwriting';
import { penSvg } from '../ui/icons';
import { activeCaret, composerMirror } from './composer-text';

export class Composer {
  el: HTMLDivElement;
  ta: HTMLTextAreaElement;
  private mirror: HTMLDivElement;
  private pen: HTMLDivElement;
  private sendBtn: HTMLButtonElement;
  private prev = '';
  private recent: Array<{ start: number; end: number; t: number }> = [];
  private composing: { start: number; end: number } | null = null;
  private busy = false;
  private raf = 0;
  private events = new AbortController();
  private resize: ResizeObserver;
  onSend: (text: string) => void = () => {};
  onEscape: () => void = () => {};
  onFocus: () => void = () => {};

  constructor(private hand: Hand, placeholder: string) {
    const font = `${hand.weight} ${hand.size}px ${hand.family}`;
    // Style spans must not change kerning or ligatures relative to the native plain-text input.
    const common = `font:${font};line-height:${hand.line}px;font-kerning:none;font-variant-ligatures:none;`;
    this.ta = h('textarea', { class: 'cmp-ta', rows: 1, spellcheck: false, style: common, 'aria-label': placeholder }) as HTMLTextAreaElement;
    this.mirror = h('div', { class: 'cmp-mirror', style: common + `color:${hand.color}`, dataset: { ph: placeholder }, 'aria-hidden': 'true' });
    this.pen = h('div', { class: 'cmp-pen', html: penSvg('ballpoint'), 'aria-hidden': 'true' });
    this.sendBtn = h('button', { class: 'cmp-send', type: 'button', title: '发送 (Enter)', html: '<span>问</span><svg viewBox="0 0 24 24"><path d="M3 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
    // Both layers must share the same content box, excluding the send button's reserved space.
    this.el = h('div', { class: 'composer empty' }, h('div', { class: 'cmp-input' }, this.mirror, this.ta, this.pen), this.sendBtn);

    this.ta.addEventListener('input', () => this.onInput());
    this.ta.addEventListener('compositionstart', () => { this.composing = { start: this.ta.selectionStart, end: this.ta.selectionEnd }; this.schedule(); });
    this.ta.addEventListener('compositionupdate', (e) => {
      const len = (e as CompositionEvent).data?.length || 0;
      if (this.composing) this.composing.end = this.composing.start + len;
      this.schedule();
    });
    this.ta.addEventListener('compositionend', () => {
      if (this.composing) this.recent.push({ start: this.composing.start, end: this.ta.selectionStart, t: performance.now() });
      this.composing = null;
      this.prev = this.ta.value;
      this.schedule();
    });
    this.ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        this.send();
      } else if (e.key === 'Escape') {
        this.ta.blur();
        this.onEscape();
      }
    });
    this.ta.addEventListener('keyup', () => this.schedule());
    this.ta.addEventListener('click', () => this.schedule());
    this.ta.addEventListener('select', () => this.schedule());
    this.ta.addEventListener('selectionchange', () => this.schedule());
    this.ta.addEventListener('scroll', () => this.schedule());
    document.addEventListener('selectionchange', () => { if (document.activeElement === this.ta) this.schedule(); }, { signal: this.events.signal });
    document.fonts.addEventListener('loadingdone', () => this.schedule(), { signal: this.events.signal });
    void document.fonts.ready.then(() => this.schedule());
    this.resize = new ResizeObserver(() => this.schedule());
    this.resize.observe(this.mirror);
    this.ta.addEventListener('focus', () => { this.el.classList.add('focused'); this.schedule(); this.onFocus(); });
    this.ta.addEventListener('blur', () => this.el.classList.remove('focused'));
    this.sendBtn.addEventListener('click', () => this.send());
    for (const ev of ['pointerdown', 'wheel'] as const) {
      this.el.addEventListener(ev, (e) => { if (ev === 'pointerdown') e.stopPropagation(); }, { passive: true });
    }
    this.render();
  }

  private send() {
    const v = this.ta.value.trim();
    if (!v || this.busy || this.composing) return;
    this.onSend(v);
  }

  focus() {
    this.ta.focus({ preventScroll: true });
  }

  setBusy(b: boolean) {
    this.busy = b;
    this.el.classList.toggle('busy', b);
  }

  clear() {
    this.ta.value = '';
    this.prev = '';
    this.recent = [];
    this.composing = null;
    this.render();
  }

  get value() { return this.ta.value; }

  setPlaceholder(t: string) {
    this.mirror.dataset.ph = t;
    this.ta.setAttribute('aria-label', t);
  }

  private onInput() {
    const v = this.ta.value, p = this.prev;
    if (!this.composing) {
      let a = 0;
      while (a < p.length && a < v.length && p[a] === v[a]) a++;
      let b = 0;
      while (b < p.length - a && b < v.length - a && p[p.length - 1 - b] === v[v.length - 1 - b]) b++;
      const insEnd = v.length - b;
      const delta = v.length - p.length;
      // shift older animations that sit after the edit
      for (const r of this.recent) if (r.start >= a) { r.start += delta; r.end += delta; }
      if (insEnd > a) this.recent.push({ start: a, end: insEnd, t: performance.now() });
      this.prev = v;
    }
    this.schedule();
  }

  private schedule() {
    if (this.raf || this.events.signal.aborted) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); });
  }

  private render() {
    const v = this.ta.value;
    const now = performance.now();
    this.recent = this.recent.filter((r) => now - r.t < 450 && r.end > r.start);
    const caret = activeCaret(this.ta.selectionStart, this.ta.selectionEnd, this.ta.selectionDirection);
    this.mirror.innerHTML = composerMirror(v, caret, this.recent, this.composing, now);
    this.el.classList.toggle('empty', !v);
    const hgt = Math.max(this.hand.line, this.mirror.offsetHeight);
    this.ta.style.height = hgt + 'px';
    // The field grows to fit all lines; native caret auto-scrolling must not shift just one layer.
    if (this.ta.scrollTop) this.ta.scrollTop = 0;
    if (this.ta.scrollLeft) this.ta.scrollLeft = 0;
    const c = this.mirror.querySelector('.cmp-caret') as HTMLElement | null;
    if (c) this.pen.style.transform = `translate(${c.offsetLeft}px, ${c.offsetTop + this.hand.line * 0.72}px)`;
  }

  dispose() {
    this.events.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
