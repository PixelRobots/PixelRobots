import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const START = '<!-- BLOG-POST-LIST:START -->';
const END = '<!-- BLOG-POST-LIST:END -->';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function httpsUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href : null;
  } catch {
    return null;
  }
}

function dateLabel(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
  }).format(date);
}

function readingTime(value) {
  const plain = String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ');
  const match = plain.match(/Reading\s+Time\s*:\s*(\d+)\s*min(?:ute)?s?/i);
  return match && Number(match[1]) > 0 ? Number(match[1]) + ' min read' : '';
}

function normalize(post) {
  const url = httpsUrl(post?.url);
  const title = typeof post?.title === 'string' ? post.title.trim() : '';
  if (!url || !title) return null;
  return {
    url: escapeHtml(url),
    title: escapeHtml(title),
    image: httpsUrl(post.postImage),
    meta: escapeHtml([dateLabel(post.date), readingTime(post.description)]
      .filter(Boolean).join(' · ')),
    timestamp: Date.parse(post.date) || 0,
  };
}

function image(post) {
  if (!post.image) return '';
  return '<a href="' + post.url + '"><img src="' + escapeHtml(post.image)
    + '" width="400" alt="' + post.title + ' — featured image"></a>';
}

function headline(post, featured = false) {
  const tag = featured ? 'h3' : 'strong';
  return '<' + tag + '><a href="' + post.url + '">' + post.title
    + '</a></' + tag + '>';
}

function meta(post) {
  return post.meta ? '<p><sub>' + post.meta + '</sub></p>' : '';
}

function card(post, span = 1) {
  const width = span === 2 ? '100%' : '50%';
  return '<td width="' + width + '" valign="top"' + (span === 2 ? ' colspan="2"' : '')
    + '>\n' + (post.image ? image(post) + '\n' : '')
    + '<p>' + headline(post) + '</p>\n' + meta(post) + '\n</td>';
}

export function renderBlogPosts(items) {
  if (!Array.isArray(items)) throw new Error('The blog feed returned an unexpected response.');
  const posts = items.map(normalize).filter(Boolean)
    .sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  if (!posts.length) throw new Error('No valid posts: keeping the existing README.');

  const [latest, ...more] = posts;
  const latestImage = image(latest);
  const rows = [
    '<tr>\n' + (latestImage
      ? '<td width="50%" valign="middle">\n' + latestImage + '\n</td>\n<td width="50%" valign="middle">'
      : '<td colspan="2" valign="middle">')
      + '\n<p><strong>Latest article</strong></p>\n' + headline(latest, true) + '\n'
      + meta(latest) + '\n<p><a href="' + latest.url + '">Read article →</a></p>\n</td>\n</tr>',
  ];
  for (let i = 0; i < more.length; i += 2) {
    const pair = more.slice(i, i + 2);
    rows.push('<tr>\n' + pair.map((post) => card(post, pair.length === 1 ? 2 : 1)).join('\n') + '\n</tr>');
  }
  return '<table>\n' + rows.join('\n') + '\n</table>';
}

export function replaceBlogSection(readme, rendered) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start
    || readme.indexOf(START, start + START.length) !== -1
    || readme.indexOf(END, end + END.length) !== -1) {
    throw new Error('Expected exactly one valid blog section in README.md.');
  }
  return readme.slice(0, start + START.length) + '\n' + rendered + '\n' + readme.slice(end);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [postsFile, readmeFile = 'README.md'] = process.argv.slice(2);
  if (!postsFile) throw new Error('Usage: node scripts/render-blog-posts.mjs <posts.json> [README.md]');
  const items = JSON.parse(readFileSync(postsFile, 'utf8'));
  const readme = readFileSync(readmeFile, 'utf8');
  const result = replaceBlogSection(readme, renderBlogPosts(items));
  if (result !== readme) writeFileSync(readmeFile, result, 'utf8');
}
