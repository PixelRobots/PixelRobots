import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePosts, wrapTitle, cardArgs, renderBlogPosts, replaceBlogSection } from './render-blog-posts.mjs';

const post = (n, overrides = {}) => ({
  url: 'https://pixelrobots.co.uk/post-' + n + '/?a=1&b=2',
  title: 'Post ' + n,
  postImage: 'https://pixelrobots.co.uk/image.png',
  date: '2026-12-0' + n + 'T12:00:00Z',
  description: '<p>Reading Time: 6 minutes</p>',
  ...overrides,
});

test('six latest blog cards with metadata and no table borders', () => {
  const posts = normalizePosts([1, 2, 3, 4, 5, 6, 7].map(n => post(n)));
  assert.equal(posts.length, 6);
  assert.equal(posts[0].title, 'Post 7');
  assert.equal(posts[5].title, 'Post 2');
  assert.equal(posts[0].meta, 'Dec 7, 2026 · 6 min read');
  const html = renderBlogPosts(posts);
  assert.equal((html.match(/<img /g) ?? []).length, 6);
  assert.match(html, /images\/blog\/post-6\.webp/);
  assert.match(html, /width="262"/);
  assert.match(html, /a=1&amp;b=2/);
  assert.doesNotMatch(html, /<table|<td/);
});

test('titles wrap to at most three lines; long words are handled', () => {
  assert.ok(wrapTitle('Free HTTPS for Your AKS Apps with the Managed Default Domain Preview').length <= 3);
  const lines = wrapTitle('verylong'.repeat(30));
  assert.equal(lines.length, 3);
  assert.match(lines.at(-1), /…$/);
  assert.deepEqual(wrapTitle('Kubernetes'), ['Kubernetes']);
});

test('card uses the supplied thumbnail, headline, metadata and a literal text fallback', () => {
  const [p] = normalizePosts([post(2, { title: '@100% ready' })]);
  const args = cardArgs(p, '/tmp/thumb.jpg');
  assert.ok(args.includes('/tmp/thumb.jpg'));
  assert.ok(args.includes('12x14'));
  assert.ok(args.includes('Dec 2, 2026 · 6 min read'));
  assert.ok(args.some(v => v.includes('100%% ready') && v.startsWith('\\@')));
  assert.ok(cardArgs(p).includes('Pixel Robots'));
});

test('invalid URLs and absent metadata are handled without broken placeholders', () => {
  const p = normalizePosts([
    post(2, {postImage: 'javascript:bad()', description: '', date: ''}),
    post(1, {url: 'javascript:bad()'}),
  ]);
  assert.equal(p.length, 1);
  assert.equal(p[0].image, null);
  assert.equal(p[0].meta, '');
  assert.doesNotMatch(renderBlogPosts(p), /undefined|null|javascript:/);
});

test('empty feeds fail and only the existing blog section is replaced', () => {
  assert.throws(() => normalizePosts([]), /No valid posts/);
  const original = 'start\n<!-- BLOG-POST-LIST:START -->old<!-- BLOG-POST-LIST:END -->\n<!-- BEGIN YOUTUBE-CARDS -->unchanged<!-- END YOUTUBE-CARDS -->';
  const rendered = renderBlogPosts(normalizePosts([post(1)]));
  const result = replaceBlogSection(original, rendered);
  assert.ok(result.endsWith('<!-- BEGIN YOUTUBE-CARDS -->unchanged<!-- END YOUTUBE-CARDS -->'));
  assert.equal(replaceBlogSection(result, rendered), result);
  assert.throws(() => replaceBlogSection('missing', rendered), /exactly one/);
  assert.throws(() => replaceBlogSection(original + original, rendered), /exactly one/);
});
