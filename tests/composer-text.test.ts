import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeCaret, composerMirror, type InkRange } from '../src/notes/composer-text.ts';
import { esc } from '../src/util/dom.ts';

const marker = '<span class="cmp-caret"></span>';
const textOnly = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\u200b$/, '');

function check(value: string, caret: number, recent: InkRange[] = [], composing: { start: number; end: number } | null = null) {
  const html = composerMirror(value, caret, recent, composing, 1000);
  assert.equal(html.split(marker).length, 2, 'exactly one caret, including inside styled runs');
  assert.equal(textOnly(html), esc(value), 'all input text is preserved');
  assert.equal(textOnly(html.split(marker)[0]), esc(value.slice(0, caret)), 'caret splits at its actual text offset');
  return html;
}

test('moving the caret into existing mixed-language text never skips text or stalls', () => {
  const value = 'for模型是学生模型吗？\nSelf-attention uses multiple heads.';
  for (let caret = 0; caret <= value.length; caret++) check(value, caret);
});

test('caret remains present inside fresh ink, overlapping edits and expired ink', () => {
  const value = 'attention 注意力';
  for (const recent of [[{ start: 0, end: value.length, t: 980 }], [{ start: 0, end: 9, t: 900 }, { start: 3, end: 11, t: 995 }], [{ start: 0, end: 9, t: 0 }]]) {
    for (let caret = 0; caret <= value.length; caret++) check(value, caret, recent);
  }
});

test('IME composition boundaries do not swallow the caret or the surrounding text', () => {
  const value = '输入 zhongwen 测试';
  for (let caret = 0; caret <= value.length; caret++) {
    const html = check(value, caret, [{ start: 0, end: value.length, t: 980 }], { start: 3, end: 11 });
    assert.match(html, /cmp-composing/);
  }
});

test('empty inputs, spaces and trailing newlines retain a measurable final line', () => {
  for (const value of ['', '\n', 'a\n', 'a\n\n', '   ', 'a\t b  ']) {
    for (let caret = 0; caret <= value.length; caret++) assert.ok(check(value, caret).endsWith('\u200b'));
  }
});

test('input text stays escaped in plain, new and IME text', () => {
  const value = '<img src=x onerror="alert(1)"> & \'quote\'';
  for (const composing of [null, { start: 0, end: value.length }]) {
    const html = check(value, 5, [{ start: 0, end: value.length, t: 980 }], composing);
    assert.doesNotMatch(html, /<img/); assert.match(html, /&lt;img/);
  }
});

test('a replacement emoji is not split into two malformed animated glyphs', () => {
  // The common prefix of two emoji may include only their high surrogate.
  const value = 'A🙂B';
  const html = check(value, value.length, [{ start: 2, end: 3, t: 980 }]);
  assert.match(html, />🙂<\/span>/);
});

test('backward selection uses the active leading edge', () => {
  assert.equal(activeCaret(3, 12, 'backward'), 3);
  assert.equal(activeCaret(3, 12, 'forward'), 12);
  assert.equal(activeCaret(3, 12, 'none'), 12);
  assert.equal(activeCaret(5, 5, null), 5);
});
