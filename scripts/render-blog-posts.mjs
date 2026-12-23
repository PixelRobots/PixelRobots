import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const run = promisify(execFile);
const START = '<!-- BLOG-POST-LIST:START -->';
const END = '<!-- BLOG-POST-LIST:END -->';
const CARD_DIR = 'images/blog';
const CARD_WIDTH = 262; // 250px artwork plus 6px transparent gutter on each side.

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

export function normalizePosts(items) {
  if (!Array.isArray(items)) throw new Error('The blog feed returned an unexpected response.');
  const posts = items.map((post) => {
    const url = httpsUrl(post?.url);
    const title = typeof post?.title === 'string' ? post.title.trim() : '';
    if (!url || !title) return null;
    return {
      url, title, image: httpsUrl(post.postImage),
      meta: [dateLabel(post.date), readingTime(post.description)].filter(Boolean).join(' · '),
      timestamp: Date.parse(post.date) || 0,
    };
  }).filter(Boolean).sort((a, b) => b.timestamp - a.timestamp).slice(0, 6);
  if (!posts.length) throw new Error('No valid posts: keeping the existing README.');
  return posts;
}

// A conservative width estimate for 13px bold DejaVu Sans; lines are capped at
// 3 so all cards have the same height even when a post title is unusually long.
function textWidth(text) {
  return Array.from(text).reduce((sum, char) => sum +
    (/[ilI1.,:;'!|]/.test(char) ? 4 : /[MWmw@%]/.test(char) ? 12 :
      /\s/.test(char) ? 4.5 : /[A-Z]/.test(char) ? 10 : 8), 0);
}

export function wrapTitle(title, width = 218) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (let word of words) {
    while (textWidth(word) > width) {
      let cut = 1;
      while (cut < word.length && textWidth(word.slice(0, cut + 1)) <= width) cut++;
      if (line) { lines.push(line); line = ''; }
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const candidate = line ? line + ' ' + word : word;
    if (line && textWidth(candidate) > width) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= 3) return lines;
  let last = lines[2];
  while (textWidth(last + '…') > width) last = last.slice(0, -1);
  return [lines[0], lines[1], last.trimEnd() + '…'];
}

// ImageMagick's annotation syntax recognises percent substitutions and @file
// arguments. Treat feed text literally instead of allowing either expansion.
function annotationText(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/%/g, '%%').replace(/^@/, '\\@');
}

export function cardArgs(post, photo = null) {
  const args = [...limits, '-size', '500x454', 'xc:none',
    '-fill', '#241337', '-stroke', '#39234f', '-strokewidth', '2',
    '-draw', 'roundrectangle 1,1 498,452 16,16', '-stroke', 'none'];
  if (photo) {
    args.push('(', photo, '-alpha', 'set', '(', '+clone', '-alpha', 'extract',
      '-fill', 'black', '-colorize', '100', '-fill', 'white',
      '-draw', 'roundrectangle 0,0 467,263 10,10', ')',
      '-compose', 'CopyOpacity', '-composite', ')',
      '-geometry', '+16+16', '-compose', 'Over', '-composite');
  } else {
    args.push('-fill', '#0d0915', '-draw', 'roundrectangle 16,16 483,279 10,10',
      '-gravity', 'northwest', '-font', 'DejaVu-Sans-Bold', '-pointsize', '32',
      '-fill', '#FFEA00', '-annotate', '+130+125', 'Pixel Robots');
  }
  args.push('-gravity', 'northwest', '-font', 'DejaVu-Sans-Bold',
    '-pointsize', '25', '-fill', '#FFEA00');
  wrapTitle(post.title).forEach((line, i) => args.push(
    '-annotate', '+24+' + (296 + i * 32), annotationText(line)));
  args.push('-font', 'DejaVu-Sans', '-pointsize', '21', '-fill', '#E4DDEE',
    '-annotate', '+24+414', annotationText(post.meta),
    '-bordercolor', 'none', '-border', '12x14',
    '-strip', '-quality', '87', 'webp:-');
  return args;
}

export function renderBlogPosts(posts) {
  if (!posts.length) throw new Error('No posts: keeping existing README.');
  return '<p align="center">\n' + posts.map((post, i) =>
    '  <a href="' + escapeHtml(post.url) + '"><img src="' + CARD_DIR + '/post-' + (i + 1)
      + '.webp" width="' + CARD_WIDTH + '" alt="' + escapeHtml([post.title, post.meta].filter(Boolean).join(' — '))
      + '"></a>').join('\n') + '\n</p>';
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

function imageMagick() {
  for (const binary of ['magick', 'convert']) {
    try { execFileSync(binary, ['-version'], { stdio: 'ignore' }); return binary; }
    catch { /* Try the other ImageMagick binary. */ }
  }
  throw new Error('ImageMagick is required to render the article cards.');
}

const limits = ['-limit', 'memory', '128MiB', '-limit', 'map', '256MiB',
  '-limit', 'disk', '512MiB', '-limit', 'area', '100MP'];

async function thumbnail(post, workDir, index, convert) {
  if (!post.image) return null;
  const file = join(workDir, 'source-' + index);
  await run('curl', ['--fail', '--silent', '--show-error', '--location',
    '--proto', '=https', '--proto-redir', '=https', '--max-redirs', '3',
    '--max-time', '45', '--max-filesize', '12000000', '--retry', '2',
    '--output', file, '--', post.image], { timeout: 130000, maxBuffer: 1024 * 1024 });
  const resized = join(workDir, 'thumb-' + index + '.jpg');
  execFileSync(convert, [...limits, file + '[0]', '-auto-orient',
    '-thumbnail', '468x264', '-background', '#08070B', '-gravity', 'center',
    '-extent', '468x264', '-strip', '-quality', '85', 'jpeg:' + resized],
  { timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
  return resized;
}

export async function generateCards(posts, outputDir) {
  const convert = imageMagick();
  const workDir = mkdtempSync(join(tmpdir(), 'pixelrobots-blog-'));
  try {
    // Download in parallel, but do not publish partially generated cards.
    const photos = await Promise.all(posts.map((post, i) => thumbnail(post, workDir, i, convert)));
    const cards = posts.map((post, i) =>
      execFileSync(convert, cardArgs(post, photos[i]), {
        timeout: 30000, maxBuffer: 2 * 1024 * 1024,
      }));
    mkdirSync(outputDir, { recursive: true });
    cards.forEach((card, i) => writeFileSync(join(outputDir, 'post-' + (i + 1) + '.webp'), card));
    for (const name of readdirSync(outputDir)) {
      if (/^post-[1-6]\.webp$/.test(name) && Number(name.match(/\d+/)[0]) > cards.length) {
        rmSync(join(outputDir, name));
      }
    }
  } finally {
    rmSync(workDir, { force: true, recursive: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [postsFile, readmeFile = 'README.md'] = process.argv.slice(2);
  if (!postsFile) throw new Error('Usage: node scripts/render-blog-posts.mjs <posts.json> [README.md]');
  const posts = normalizePosts(JSON.parse(readFileSync(postsFile, 'utf8')));
  const readme = readFileSync(readmeFile, 'utf8');
  const result = replaceBlogSection(readme, renderBlogPosts(posts));
  await generateCards(posts, join(dirname(readmeFile), CARD_DIR));
  if (result !== readme) writeFileSync(readmeFile, result, 'utf8');
}
