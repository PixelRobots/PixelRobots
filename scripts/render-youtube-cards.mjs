import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const START = '<!-- BEGIN YOUTUBE-CARDS -->';
const END = '<!-- END YOUTUBE-CARDS -->';

function hostMatches(value, hosts) {
  try {
    const url = new URL(value.replaceAll('&amp;', '&'));
    return url.protocol === 'https:' && !url.username && !url.password && hosts.includes(url.hostname);
  } catch {
    return false;
  }
}

export function renderYoutubeCards(html) {
  // The upstream action's HTML mode outputs one anchor and one image per card.
  // Reject unexpected markup or an empty response rather than erasing the feed.
  const pattern = /<a href="([^"]+)"><img src="([^"]+)" alt="([^"]*)" title="([^"]*)"><\/a>/g;
  const cards = [...String(html ?? '').matchAll(pattern)];
  if (!cards.length || cards.length > 3 || String(html).replace(pattern, '').trim()
    || cards.some((card) => !hostMatches(card[1], ['www.youtube.com', 'youtube.com', 'youtu.be'])
      || !hostMatches(card[2], ['ytcards.demolab.com']))) {
    throw new Error('Unexpected YouTube card output; keeping the existing README.');
  }
  // GitHub sanitises CSS margins. Non-breaking spaces provide consistent
  // inter-card spacing while the normal whitespace allows wrapping on mobile.
  const links = cards.map((card) => card[0].replace('<img ', '<img width="250" '));
  return '<p align="center">\n  ' + links.join('&nbsp;&nbsp;\n  ') + '\n</p>';
}

export function replaceYoutubeSection(readme, html) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start || readme.indexOf(START, start + START.length) !== -1
    || readme.indexOf(END, end + END.length) !== -1) {
    throw new Error('Expected exactly one YouTube card section.');
  }
  return readme.slice(0, start + START.length) + '\n' + html + '\n' + readme.slice(end);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const readmeFile = process.argv[2] ?? 'README.md';
  const readme = readFileSync(readmeFile, 'utf8');
  const result = replaceYoutubeSection(readme, renderYoutubeCards(process.env.YOUTUBE_CARDS_HTML));
  if (result !== readme) writeFileSync(readmeFile, result, 'utf8');
}
