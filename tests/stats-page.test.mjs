// Stats page invariant tests: stats.html ships the same CSP, script and hygiene
// rules as index.html, every id the controller touches exists, the service
// worker caches the new modules, and no external reference leaks in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as statsLab from '../src/stats-lab.js';
import * as statsIo from '../src/stats-io.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const html = read('stats.html');
const app = read('src/stats-app.js');
const css = read('styles.css');
const sw = read('sw.js');
const index = read('index.html');

function renderScores(pairs) {
  const elements = new Map();
  const node = () => ({
    textContent: '', innerHTML: '', children: [], value: '',
    setAttribute() {}, addEventListener() {},
    appendChild(child) { this.children.push(child); },
  });
  const saved = JSON.stringify({
    models: ['Model A', 'Model B'], reps: 200, seed: 7,
    suites: [{ name: 'fixture', text: pairs.map(([a, b], i) => `i${i},${a},${b}`).join('\n') }],
  });
  runInNewContext(app.replace(/import\s*\{[\s\S]*?\}\s*from\s*'[^']+';/g, ''), {
    ...statsLab, ...statsIo,
    document: {
      querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, node());
        return elements.get(selector);
      },
      createElement: node, createElementNS: node,
    },
    location: { hash: '' },
    localStorage: { getItem: () => saved, setItem() {} },
    setTimeout() { return 1; }, clearTimeout() {},
    Float64Array, Float32Array, Date,
  });
  return (selector) => elements.get(selector);
}

test('Rigor: raw mean lead and Holm correctness verdict are separately labeled', () => {
  const get = renderScores(Array.from({ length: 20 }, () => [0.9, 0.6]));
  assert.equal(get('#m-delta').textContent, '+30.0');
  assert.match(get('#st-verdict-tag').textContent, /thresholded correctness.*not significant/);
  const detail = get('#st-tables').innerHTML;
  assert.match(detail, /raw mean delta/i);
  assert.match(detail, /bootstrap.*unadjusted/i);
  assert.match(detail, /Holm adjusts.*thresholded correctness/i);
  assert.ok(Number(get('#m-boot-p').textContent) < 0.05);
  assert.equal(get('#m-p').textContent, '1.0000 / 1.0000');
});

test('Rigor: unknown-scale verdict identifies Holm-adjusted raw mean delta', () => {
  const get = renderScores([[200, 190], [210, 200]]);
  assert.match(get('#st-verdict-tag').textContent, /raw mean delta.*significant/);
  assert.match(get('#st-tables').innerHTML, /Holm adjusts.*raw mean delta/i);
});

test('Rigor: percent-scale means and bootstrap intervals retain percent units', () => {
  const get = renderScores(Array.from({ length: 20 }, () => [90, 80]));
  assert.equal(get('#m-acca').textContent, '90.0%');
  assert.equal(get('#m-accb').textContent, '80.0%');
  assert.equal(get('#m-delta').textContent, '+10.0');
  assert.equal(get('#m-ci').textContent, '[+10.0, +10.0]');
  const table = get('#st-tables').innerHTML;
  assert.match(table, /90\.0%/);
  assert.doesNotMatch(table, /9000|1000\.0|NaN/);
});

test('Rigor: unknown-scale means and deltas use raw score units', () => {
  const get = renderScores([[200, 190], [210, 200]]);
  assert.equal(get('#m-acca').textContent, '205.0');
  assert.equal(get('#m-delta').textContent, '+10.0');
  assert.match(get('#m-deltak').textContent, /score units/i);
});

test('Rigor: contamination analysis is withheld for non-proportion scores', () => {
  for (const pairs of [[[90, 80], [90, 80]], [[-2, 3], [2, -3]]]) {
    const get = renderScores(pairs);
    assert.match(get('#st-contam-v').textContent, /withheld.*0-1/i);
    assert.match(get('#st-be-tag').textContent, /withheld/i);
    assert.equal(get('#st-contam').children.length, 0);
  }
});

test('Rigor: proportion-scale contamination still produces finite plotted measurements', () => {
  const get = renderScores([[0.9, 0.8], [0.9, 0.8]]);
  assert.equal(get('#st-contam').children.length, 1);
  assert.match(get('#st-contam-v').textContent, /worst-case lead \+9\.5/);
  assert.doesNotMatch(get('#st-contam-v').textContent, /NaN|withheld/);
});

test('stats.html: ships the same strict Content-Security-Policy as the bench', () => {
  const cspIndex = /<meta\s+http-equiv="Content-Security-Policy"[^>]+content="([^"]+)"/.exec(index)[1];
  const cspStats = /<meta\s+http-equiv="Content-Security-Policy"[^>]+content="([^"]+)"/.exec(html)[1];
  assert.equal(cspStats, cspIndex);
});

test('stats.html: CSP bans unsafe-inline and unsafe-eval', () => {
  const csp = /content="([^"]+)"/.exec(/<meta\s+http-equiv="Content-Security-Policy"[^>]+>/.exec(html)[0])[1];
  assert.ok(!/unsafe-inline/.test(csp));
  assert.ok(!/unsafe-eval/.test(csp));
});

test('stats.html: exactly one module script, same origin', () => {
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ['src/stats-app.js']);
  assert.ok(/<script type="module" src="src\/stats-app\.js">/.test(html));
});

test('stats.html: no inline event handlers or javascript: URLs', () => {
  assert.ok(!/\son(click|load|error|keydown|keyup|keypress|input|change|mouseover|focus|blur)\s*=/i.test(html));
  assert.ok(!/javascript:/i.test(html));
});

test('stats.html: no accesskey attributes', () => {
  assert.ok(!/accesskey\s*=/i.test(html));
});

test('stats.html: one h1 and every panel labelled by a heading', () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.ok((html.match(/<h2\b/g) || []).length >= 6);
});

test('stats.html: no eyebrow, kicker, tagline or subtitle classes', () => {
  assert.equal(/class="[^"]*(eyebrow|kicker|tagline|subtitle)[^"]*"/i.test(html), false);
});

test('stats.html: no smooth scroll rule anywhere it ships', () => {
  assert.equal(/scroll-behavior:\s*smooth/.test(html), false);
});

test('stats.html: no external asset references', () => {
  const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const r of refs) {
    assert.ok(!/^https?:\/\//.test(r) || r === 'http://www.w3.org/2000/svg', `external ref ${r}`);
  }
});

test('stats.html: every element id the controller queries exists', () => {
  const ids = [...app.matchAll(/\$\('(#[-\w]+)'\)/g)].map((m) => m[1]);
  assert.ok(ids.length > 20, `expected many ids, found ${ids.length}`);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id.slice(1)}"`), `${id} missing from stats.html`);
  }
});

test('stats.html: the rigor link control discloses exact scores, regenerated labels and the cap', () => {
  const button = /<button[^>]*id="st-link"[^>]*>/.exec(html)[0];
  const title = /title="([^"]+)"/.exec(button)[1];
  assert.match(title, /exact scores/i);
  assert.match(title, /item labels are regenerated/i);
  assert.match(title, /cap/i);
});

test('stats entry point registers the service worker', () => {
  assert.match(app, /serviceWorker[\s\S]{0,160}register\('\.\/sw\.js'\)/);
});

test('service worker caches stats.html and every src module', () => {
  assert.ok(sw.includes("'./stats.html'"), 'sw must cache stats.html');
  const srcFiles = readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.js'));
  for (const f of srcFiles) assert.ok(sw.includes(`'./src/${f}'`), `sw missing ${f}`);
});

test('service worker cache version was bumped for the new files', () => {
  assert.match(sw, /benchzero-v(\d+)/);
  const v = Number(/benchzero-v(\d+)/.exec(sw)[1]);
  assert.ok(v >= 7, `cache v${v}`);
});

test('service worker runtime caching is limited to shipped assets and canonical keys', () => {
  assert.equal(sw.includes('ignoreSearch'), false, 'query strings must not alias one asset to another');
  assert.equal(/cache\.put\(req\b/.test(sw), false, 'runtime cache writes must not use arbitrary request keys');
});

test('index.html: links to the rigor page from the header', () => {
  assert.ok(/href="stats\.html"/.test(index));
});

test('stats-app: imported modules exist on disk', () => {
  for (const m of app.matchAll(/from '(\.\/[-\w]+\.js)'/g)) {
    const f = m[1].slice(2);
    assert.ok(readdirSync(new URL('../src/', import.meta.url)).includes(f), `${f} missing`);
  }
});

test('stats.html: skip link targets a real id', () => {
  const target = /<a class="skip" href="#([-\w]+)"/.exec(html)[1];
  assert.ok(html.includes(`id="${target}"`), `#${target} missing`);
});

test('stats.html: live region and toast exist for announcements', () => {
  assert.ok(/id="live"[^>]*aria-live="polite"/.test(html));
  assert.ok(/id="toast"/.test(html));
});

test('styles.css: rigor page grid spans are defined', () => {
  for (const cls of ['st-input', 'st-results', 'st-powerp', 'st-contamp', 'st-exportp', 'st-selfp']) {
    assert.ok(css.includes(`.${cls}`), `.${cls} missing`);
  }
});

test('styles.css: rigor panels collapse to full width on narrow screens', () => {
  assert.ok(/@media \(max-width: 1180px\)[\s\S]*\.st-input, \.st-results/.test(css));
});
