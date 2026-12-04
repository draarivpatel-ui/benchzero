import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const imageUrl = 'https://aariv.xyz/benchzero/docs/og-preview.png';

function metaContent(html, key) {
  for (const tag of html.matchAll(/<meta\s[^>]*>/gi)) {
    const attrs = Object.fromEntries(
      [...tag[0].matchAll(/([a-z:-]+)="([^"]*)"/gi)].map((m) => [m[1].toLowerCase(), m[2]])
    );
    if (attrs.property === key || attrs.name === key) return attrs.content;
  }
  return undefined;
}

test('social preview metadata uses an absolute committed 1200 by 630 PNG', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.equal(metaContent(html, 'og:image'), imageUrl);
  assert.equal(metaContent(html, 'twitter:image'), imageUrl);
  assert.equal(metaContent(html, 'twitter:card'), 'summary_large_image');
  assert.equal(metaContent(html, 'og:image:width'), '1200');
  assert.equal(metaContent(html, 'og:image:height'), '630');
  assert.equal(new URL(imageUrl).pathname, '/benchzero/docs/og-preview.png');

  const file = join(root, 'docs', 'og-preview.png');
  assert.ok(statSync(file).size > 1000, 'committed preview image is present and not a stub');
  const png = readFileSync(file);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.equal(png.toString('ascii', png.length - 8, png.length - 4), 'IEND');
});
