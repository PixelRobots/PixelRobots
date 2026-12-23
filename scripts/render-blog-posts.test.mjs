import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBlogPosts, replaceBlogSection } from './render-blog-posts.mjs';

const post = (n, overrides = {}) => ({
  url: 'https://pixelrobots.co.uk/post-' + n + '/?a=1&b=2',
  title: 'Post ' + n,
  postImage: 'https://pixelrobots.co.uk/image.png',
  date: '2026-12-0' + n + 'T12:00:00Z',
  description: '<p>Reading Time: 6 minutes</p>',
  ...overrides,
});

test('lead article, four cards, latest-first, safe links and metadata', () => {
  const html = renderBlogPosts([1, 2, 3, 4, 5].map(n => post(n)));
  assert.equal((html.match(/<tr>/g) ?? []).length, 3);
  assert.equal((html.match(/<img /g) ?? []).length, 5);
  assert.match(html, /Latest article/);
  assert.match(html, /<h3><a [^>]*>Post 5<\/a><\/h3>/);
  assert.match(html, /Dec 5, 2026 · 6 min read/);
  assert.match(html, /a=1&amp;b=2/);
  assert.ok(html.indexOf('Post 4') < html.indexOf('Post 3'));
});

test('short feeds, missing images and missing reading time render without broken placeholders', () => {
  const html = renderBlogPosts([post(2, {postImage: null}), post(1, {description: ''})]);
  assert.match(html, /colspan="2"/);
  assert.equal((html.match(/<img /g) ?? []).length, 1);
  assert.doesNotMatch(html, /undefined|null/);
});

test('untrusted markup is escaped and non-HTTPS links/images are rejected', () => {
  const html = renderBlogPosts([
    post(2, {title: '<script>bad</script>', postImage: 'javascript:bad()'}),
    post(1, {url: 'javascript:bad()'}),
  ]);
  assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>|javascript:|<img /);
});

test('empty feeds fail and preserve the existing content', () => {
  assert.throws(() => renderBlogPosts([]), /No valid posts/);
});

test('only the intended section is changed; replacement is idempotent', () => {
  const original = 'start\n<!-- BLOG-POST-LIST:START -->old<!-- BLOG-POST-LIST:END -->\n<!-- BEGIN YOUTUBE-CARDS -->unchanged<!-- END YOUTUBE-CARDS -->';
  const rendered = renderBlogPosts([post(1)]);
  const updated = replaceBlogSection(original, rendered);
  assert.ok(updated.startsWith('start\n<!-- BLOG-POST-LIST:START -->\n'));
  assert.ok(updated.endsWith('<!-- BEGIN YOUTUBE-CARDS -->unchanged<!-- END YOUTUBE-CARDS -->'));
  assert.equal(updated.includes('>old<'), false);
  assert.equal(replaceBlogSection(updated, rendered), updated);
  assert.throws(() => replaceBlogSection('missing', rendered), /exactly one/);
  assert.throws(() => replaceBlogSection(original + original, rendered), /exactly one/);
});
