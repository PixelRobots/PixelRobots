import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderYoutubeCards, replaceYoutubeSection } from './render-youtube-cards.mjs';

const card = n => '<a href="https://www.youtube.com/watch?v=' + n
  + '"><img src="https://ytcards.demolab.com/?id=' + n
  + '&amp;width=250" alt="A &amp; B" title="A &amp; B"></a>';

test('three upstream cards are centred with consistent gutters', () => {
  const html = renderYoutubeCards([1, 2, 3].map(card).join(' '));
  assert.match(html, /^<p align="center">/);
  assert.equal((html.match(/width="250"/g) ?? []).length, 3);
  assert.equal((html.match(/&nbsp;&nbsp;/g) ?? []).length, 2);
  assert.equal((html.match(/alt="A &amp; B"/g) ?? []).length, 3);
});

test('empty feeds and unexpected markup or hosts fail safely', () => {
  for (const invalid of ['', card(1) + '<script>bad</script>', card(1).replace('www.youtube.com', 'bad.example'), card(1).replace('ytcards.demolab.com', 'bad.example')]) {
    assert.throws(() => renderYoutubeCards(invalid), /Unexpected/);
  }
});

test('only the video section is replaced, with idempotent output', () => {
  const original = '<!-- BLOG-POST-LIST:START -->unchanged<!-- BLOG-POST-LIST:END -->\n<!-- BEGIN YOUTUBE-CARDS -->old<!-- END YOUTUBE-CARDS -->\nfooter';
  const html = renderYoutubeCards(card(1));
  const updated = replaceYoutubeSection(original, html);
  assert.ok(updated.startsWith('<!-- BLOG-POST-LIST:START -->unchanged<!-- BLOG-POST-LIST:END -->'));
  assert.ok(updated.endsWith('\nfooter'));
  assert.equal(replaceYoutubeSection(updated, html), updated);
  assert.throws(() => replaceYoutubeSection('missing', html), /exactly one/);
});
